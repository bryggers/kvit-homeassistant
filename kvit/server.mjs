import { installUrl, internalUrl, statusFile } from './supervisor.mjs';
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
    if (token) process.env.PAPERLESS_TOKEN = token;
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

const help = {
    checking: ['Kvit sucht Paperless', 'Die Seite öffnet sich von selbst, sobald Paperless bereit ist.'],
    missing: ['Paperless einrichten', `<a href="${installUrl}" target="_blank" rel="noreferrer">Paperless-ngx in Home Assistant installieren</a> und starten. Öffne dann die App und lege dein erstes Konto an.</p><p>Läuft Paperless auf einem anderen Gerät? Öffne in Home Assistant „Einstellungen › Apps › Kvit › Konfiguration“. Blende die optionalen Felder ein und trage Adresse und API-Token ein.`],
    stopped: ['Paperless starten', 'Öffne in Home Assistant „Einstellungen › Apps › Paperless-ngx“ und tippe auf „Starten“. Kvit wartet hier.'],
    starting: ['Paperless startet', 'Kvit verbindet sich von selbst. Das kann einige Minuten dauern.'],
    token: ['Paperless verbinden', 'Öffne in Paperless „Mein Profil“ mit dem Konto für Kvit. Kopiere den API-Authentifizierungstoken. Ist das Feld leer, tippe auf den runden Pfeil daneben.</p><p>Füge ihn in Home Assistant unter „Einstellungen › Apps › Kvit › Konfiguration“ ein. Speichere und starte Kvit neu.'],
    error: ['Kvit kann Paperless nicht erkennen', 'Prüfe in Home Assistant, ob Paperless-ngx läuft. Kvit versucht es weiter. Du kannst die Adresse auch unter „Apps › Kvit › Konfiguration“ eintragen.'],
    address: ['Paperless-Adresse prüfen', 'Trage unter „Apps › Kvit › Konfiguration“ die erreichbare Adresse von Paperless ein. Verwendest du HTTPS, nimm den Namen aus dem Zertifikat.']
};

function waiting(req, res, state) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/gesundheit') return res.writeHead(state === 'checking' ? 503 : 200).end();
    if (!['GET', 'HEAD'].includes(req.method) || req.url.startsWith('/api/')) return res.writeHead(503).end();
    const [title, text] = help[state];
    res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8', 'x-kvit-status': state,
        'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"
    }).end(`<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Kvit</title><style>:root{color-scheme:light dark;font:112.5%/1.55 system-ui}main{overflow-wrap:anywhere;max-width:31em;margin:12vh auto;padding:0 1em}h1{font-size:1.55em;line-height:1.2}</style>
<main><h1>${title}</h1><p>${text}</p></main>
<script>setInterval(async () => {
    try {
        const response = await fetch('/', { method: 'HEAD', cache: 'no-store' });
        if (response.ok && response.headers.get('x-kvit-status') !== '${state}') location.reload();
    } catch { /* Beim App-Neustart ist Kvit kurz nicht erreichbar. */ }
}, 4000)</script></html>`);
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
    let state = 'checking';
    let handler;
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
        // „Weboberfläche öffnen“ zeigt auf den lokalen Port, auch mit HTTPS.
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
    for (const signal of ['SIGINT', 'SIGTERM']) {
        process.once(signal, () => {
            if (!handler) process.exit(0);
            server.close(() => process.emit('sveltekit:shutdown', signal));
            setTimeout(() => server.closeAllConnections(), 10000).unref();
        });
    }
    for (;;) {
        const next = await connection(options);
        if (next === 'ready') break;
        if (next !== state) console.log('Kvit:', help[next][0]);
        state = next;
        await sleep(next === 'token' ? 60000 : 3500);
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
