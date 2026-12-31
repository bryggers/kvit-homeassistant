import { changedArchive, savedToken, upgrading } from './pairing.mjs';
import { setupMode, setupServer, title, waiting } from './setup.mjs';
import { internalUrl, statusFile, webPortFile } from './supervisor.mjs';
import { setTimeout as sleep } from 'node:timers/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { generateVAPIDKeys } from 'web-push';

function stop(message) {
    console.error('Kvit:', message);
    process.exit(1);
}

function address(value) {
    let url;
    try {
        url = new URL(value);
    } catch {
        return null;
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.port === '0' || url.search || url.hash || /\s/.test(value)) return null;
    return url;
}

const tokenFile = '/data/connection/paperless.json';

function configure(options) {
    if (options.origin) {
        const url = address(options.origin);
        if (!url || url.pathname !== '/') {
            stop('Gib unter „Feste Adresse“ nur die Adresse mit http:// oder https:// und bei Bedarf den Port an.');
        }
        process.env.ORIGIN = url.origin;
        if (url.protocol === 'https:') process.env.ADDRESS_HEADER = 'x-forwarded-for';
    } else {
        // Ohne feste Adresse darf der Browser den Port wählen, aber kein
        // fremder Header das Protokoll. Der Adapter nimmt sonst HTTPS an.
        process.env.PROTOCOL_HEADER = 'x-app-scheme';
    }
    const paperless = address(options.paperless_url || internalUrl);
    const token = options.paperless_token?.trim();
    if (!paperless || (token && !/^[\x21-\x7e]{1,1000}$/.test(token))) {
        stop('Trag in der Konfiguration die Adresse von Paperless und den API-Token aus „Mein Profil“ ein.');
    }
    process.env.PAPERLESS_URL = paperless.href.replace(/\/+$/, '').replace(/\/dashboard$/, '');
    if (process.env.PAPERLESS_URL === internalUrl) process.env.PAPERLESS_INTERN = internalUrl;
    const configured = token || (process.env.KVIT_SETUP && options.read_only !== false && savedToken(process.env.PAPERLESS_URL, tokenFile));
    if (configured) process.env.PAPERLESS_TOKEN = configured;
    process.env.PAPERLESS_NUR_LESEN = options.read_only === false ? 'aus' : 'an';
}

function pushKeys() {
    const file = (process.env.PUSH_DIR || '/data/push') + '/vapid.json';
    if (!existsSync(file)) {
        writeFileSync(file + '.new', JSON.stringify(generateVAPIDKeys()), { mode: 0o600 });
        renameSync(file + '.new', file);
    }
    const { publicKey, privateKey } = JSON.parse(readFileSync(file, 'utf8'));
    if (!publicKey || !privateKey) stop('Die Schlüssel für Mitteilungen fehlen. Stelle die letzte Sicherung wieder her.');
    process.env.VAPID_PUBLIC_KEY = publicKey;
    process.env.VAPID_PRIVATE_KEY = privateKey;
    process.env.VAPID_SUBJECT = 'https://github.com/bryggers/kvit';
}

function webPort() {
    try {
        const port = Number(readFileSync(webPortFile, 'utf8'));
        return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
    } catch {
        return null;
    }
}

function status() {
    try {
        if (Date.now() - statSync(statusFile).mtimeMs < 75000) return JSON.parse(readFileSync(statusFile, 'utf8'));
    } catch { /* Der Dienst startet noch. */ }
    return { state: process.uptime() < 5 ? 'checking' : 'error' };
}

function updatePort(origin) {
    const { port } = status();
    if (!origin && port) process.env.PAPERLESS_LOKALER_PORT = String(port);
    else delete process.env.PAPERLESS_LOKALER_PORT;
}

async function connection(options) {
    const configured = process.env.PAPERLESS_TOKEN ? 'ready' : 'token';
    if (options.paperless_url) return configured;
    const { state } = status();
    if (state !== 'started') return state;
    try {
        // Der Supervisor meldet schon „started“, während die Datenbank noch startet.
        const r = await fetch(internalUrl + '/api/ui_settings/', {
            redirect: 'manual', signal: AbortSignal.timeout(3500)
        });
        await r.body?.cancel();
        if (r.status >= 500) return 'starting';
        if (![200, 401, 403].includes(r.status)) return 'address';
    } catch {
        return 'starting';
    }
    return configured;
}

async function start() {
    const options = JSON.parse(readFileSync(0, 'utf8'));
    configure(options);
    const mode = setupMode(process.env.PAPERLESS_URL, !!options.paperless_url,
        !!process.env.KVIT_SETUP && !process.env.PAPERLESS_TOKEN && changedArchive(process.env.PAPERLESS_URL, tokenFile),
        options.read_only !== false);
    let state = 'checking';
    let handler;
    const activation = new AbortController();
    let closing = false;
    function handle(req, res) {
        if (!handler) return waiting(req, res, state);
        req.headers['x-app-scheme'] = 'http';
        return handler(req, res, () => res.writeHead(404).end());
    }
    const origin = process.env.ORIGIN && new URL(process.env.ORIGIN);
    const internal = process.env.EIGENE_ADRESSE && new URL(process.env.EIGENE_ADRESSE);
    const server = createServer((req, res) => {
        // Die Apps sprechen intern direkt mit der API, auch bei fester Browser-Adresse.
        if (internal && req.headers.host === internal.host && !req.headers.cookie && !req.headers.origin &&
            /^\/api\/v1\/[a-zA-Z0-9_/-]+(?:\?|$)/.test(req.url)) return handle(req, res);
        // Auch lokale Lesezeichen führen bei fester Adresse zum eingetragenen Proxy.
        if (origin && req.url !== '/gesundheit' &&
            (req.headers.host !== origin.host ||
             (origin.protocol === 'https:' && req.headers['x-forwarded-proto'] !== 'https'))) {
            if (req.method === 'GET' || req.method === 'HEAD') {
                res.writeHead(302, { location: origin.href, 'cache-control': 'no-store' }).end();
            } else {
                res.writeHead(403).end('Bitte die in Home Assistant eingetragene Adresse verwenden.');
            }
            return;
        }
        return handle(req, res);
    });
    server.listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0');
    await once(server, 'listening');
    const setup = process.env.KVIT_SETUP && await setupServer({
        url: process.env.PAPERLESS_URL, file: tokenFile, origin: origin?.origin,
        upgrade: upgrading(process.env.PAPERLESS_URL, tokenFile), port: webPort,
        state() {
            if (handler) return 'ready';
            if (state !== 'token') return state;
            if (!options.paperless_url && status().state !== 'started') return 'checking';
            return mode;
        },
        connected() {
            const token = savedToken(process.env.PAPERLESS_URL, tokenFile);
            if (!token) throw new Error();
            process.env.PAPERLESS_TOKEN = token;
            state = 'activating';
            activation.abort();
        }
    });
    for (const signal of ['SIGINT', 'SIGTERM']) {
        process.once(signal, () => {
            closing = true;
            if (!handler) {
                if (!setup) process.exit(0);
                // Einen laufenden Auftrag zur Kontoanlage fertig speichern.
                setup.close(() => process.exit(0));
                return;
            }
            if (setup) setup.close();
            server.close(() => process.emit('sveltekit:shutdown', signal));
            setTimeout(() => server.closeAllConnections(), 10000).unref();
        });
    }
    for (;;) {
        const next = await connection(options);
        if (closing) return;
        if (next === 'ready') break;
        if (next !== state) console.log('Kvit:', title(next));
        state = next;
        if (next === 'token') {
            await sleep(60000, null, { signal: activation.signal }).catch(e => {
                if (e.name !== 'AbortError') throw e;
            });
        } else await sleep(3500);
    }
    if (!options.paperless_url) {
        updatePort(origin);
        setInterval(() => updatePort(origin), 5000).unref();
    }
    pushKeys();
    await import('./src/lib/server/db/migrate.ts');
    ({ handler } = await import('./build/handler.js'));
    console.log('Kvit ist bereit.');
}

// Parse- und Laufzeitfehler können Eingaben, URL oder Schlüssel enthalten.
start().catch(() => stop('Start fehlgeschlagen. Prüfe Konfiguration, Datenbank und freien Speicher im Protokoll der App.'));
