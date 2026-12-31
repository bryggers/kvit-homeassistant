import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { pairing } from './pairing.mjs';
import { internalUrl, installUrl } from './supervisor.mjs';

const help = {
    checking: ['Kvit sucht Paperless', 'Die Seite öffnet sich von selbst, sobald Paperless bereit ist.'],
    missing: ['Paperless einrichten', `<a href="${installUrl}" target="_blank" rel="noreferrer">Paperless-ngx in Home Assistant installieren</a> und starten. Öffne dann die App und lege dein erstes Konto an.</p><p>Läuft Paperless auf einem anderen Gerät? Öffne in Home Assistant „Einstellungen › Apps › Kvit › Konfiguration“. Blende die optionalen Felder ein und trage die Adresse ein.`],
    stopped: ['Paperless starten', 'Öffne in Home Assistant „Einstellungen › Apps › Paperless-ngx“ und tippe auf „Starten“. Kvit wartet hier.'],
    starting: ['Paperless startet', 'Kvit verbindet sich von selbst. Das kann einige Minuten dauern.'],
    token: ['Paperless verbinden', 'Öffne in Home Assistant „Einstellungen › Apps › Kvit › Benutzeroberfläche öffnen“. Melde dich dort einmal mit deinem Paperless-Administratorkonto an.'],
    changed: ['Paperless-Adresse geändert', 'Kvit hat den Zugang für eine andere Adresse gespeichert. Stelle die bisherige Adresse wieder her oder trage den Token für dasselbe Archiv unter „Apps › Kvit › Konfiguration“ ein.'],
    write: ['Schreibzugriff einrichten', 'Das automatisch eingerichtete Konto darf nur lesen. Öffne in Home Assistant „Einstellungen › Apps › Kvit › Konfiguration“. Schalte „Nur lesen“ ein oder trage den Token eines eigenen Kontos mit Schreibrechten ein. Speichere und starte Kvit neu.'],
    manual: ['API-Token eintragen', 'Für eine externe Paperless-Adresse mit HTTP brauchst du den API-Token eines eigenen Kontos. Kopiere ihn in Paperless unter „Mein Profil“. Füge ihn in Home Assistant unter „Apps › Kvit › Konfiguration“ ein und starte Kvit neu. Mit einer HTTPS-Adresse kannst du das Konto hier automatisch einrichten.'],
    error: ['Kvit kann Paperless nicht erkennen', 'Prüfe in Home Assistant, ob Paperless-ngx läuft. Kvit versucht es weiter. Du kannst die Adresse auch unter „Apps › Kvit › Konfiguration“ eintragen.'],
    address: ['Paperless-Adresse prüfen', 'Trage unter „Apps › Kvit › Konfiguration“ die erreichbare Adresse von Paperless ein. Verwendest du HTTPS, nimm den Namen aus dem Zertifikat.'],
    activating: ['Kvit startet', 'Die Verbindung ist eingerichtet. Du kannst Kvit gleich öffnen.'],
    ready: ['Paperless ist verbunden', 'Öffne Kvit und melde dich mit deinem persönlichen Paperless-Konto an.']
};

const css = `
:root{color-scheme:light dark;font:106.25%/1.45 system-ui;--accent:#4a42b0}
@media(prefers-color-scheme:dark){:root{--accent:#5a52c4}}
*{box-sizing:border-box}main{overflow-wrap:anywhere;max-width:29em;margin:clamp(1rem,6vh,4rem) auto;padding:0 1rem 2rem}
h1{font-size:1.55em;line-height:1.2}label{display:block;font-weight:600;margin-top:1rem}
input,button,.open{font:inherit;min-height:44px;border-radius:.5rem}
input:not([type=checkbox]){width:100%;margin-top:.25rem;padding:.45rem .65rem;border:1px solid GrayText}
.consent{display:flex;gap:.55rem;font-weight:400}input[type=checkbox]{width:1.2rem;height:1.2rem;min-height:0;flex:none;accent-color:var(--accent)}
button,.open{display:block;width:100%;text-align:center;padding:.65rem 1rem;border:none;background:var(--accent);color:white;font-weight:600;text-decoration:none;cursor:pointer}
button:disabled{opacity:.7;cursor:wait}small{display:block;margin-top:1rem}details{margin-top:1.2rem}summary{cursor:pointer}
[hidden]{display:none}`;

const poll = `
setInterval(async () => {
    try {
        const response = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' });
        if (response.ok && response.headers.get('x-kvit-status') !== document.body.dataset.state) location.reload();
    } catch { /* Beim App-Neustart ist Kvit kurz nicht erreichbar. */ }
}, 4000);`;

const submit = `
const form = document.querySelector('form');
const message = document.querySelector('[role=alert]');
document.querySelector('[data-http]').hidden = location.protocol === 'https:';
form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = 'Kvit verbindet sich …';
    message.textContent = '';
    try {
        const r = await fetch(location.pathname, {
            method: 'POST', redirect: 'error',
            headers: { 'content-type': 'application/json', 'x-kvit-setup': form.dataset.key },
            body: JSON.stringify({ username: form.elements.username.value, password: form.elements.password.value,
                code: form.elements.code.value, consent: form.elements.consent.checked,
                confirmWorkflows: form.elements.workflows.checked })
        });
        if (r.ok) {
            form.reset();
            location.reload();
            return;
        }
        if (r.status === 403 && !r.headers.get('content-type')?.includes('application/json')) {
            form.reset();
            location.reload();
            return;
        }
        const data = await r.json();
        if (data.confirmWorkflows) {
            const checkbox = form.elements.workflows;
            checkbox.parentElement.hidden = false;
            checkbox.required = true;
            checkbox.focus();
            form.elements.code.value = '';
        }
        if (data.mfa) {
            form.elements.code.parentElement.hidden = false;
            form.elements.code.value = '';
            form.elements.code.focus();
        }
        message.textContent = data.message;
    } catch {
        message.textContent = 'Kvit ist gerade nicht erreichbar. Öffne die App erneut in Home Assistant.';
    } finally {
        button.disabled = false;
        button.textContent = 'Paperless verbinden';
    }
};`;

function form(url, key, upgrade) {
    const target = url === internalUrl ? 'auf diesem Gerät' : 'unter ' + new URL(url).origin;
    return `<p>Melde dich einmal als Administrator bei Paperless ${target} an. Kvit speichert dein Passwort nicht.</p>
<small data-http>Über HTTP geht dein Passwort unverschlüsselt durchs Netz. Verwende möglichst HTTPS und nur ein vertrautes Netz.</small>
<form data-key="${key}" method="post">
<label>Paperless-Benutzername<input name="username" autocomplete="username" required autocapitalize="none" spellcheck="false" maxlength="150"></label>
<label>Passwort<input type="password" name="password" autocomplete="current-password" maxlength="1024" required></label>
<label hidden>Bestätigungscode<input name="code" autocomplete="one-time-code" inputmode="numeric" maxlength="100"></label>
<label class="consent"><input type="checkbox" name="consent" required><span>Kvit darf ${upgrade ? 'das bisherige Konto „kvit-dienst“ auf Leserechte beschränken' : 'das Lesekonto „kvit-dienst“ einrichten'} und ihm alle Belege zum Lesen freigeben, auch persönliche. Für neue Belege darf Kvit einen Workflow anlegen.</span></label>
<p>Das Konto darf Belege weder ändern noch löschen. Paperless aktualisiert bei der Freigabe das Änderungsdatum. Bestehende Freigaben bleiben erhalten.</p>
<p role="alert"></p>
<label class="consent" hidden><input type="checkbox" name="workflows"><span>Ich habe die Workflows geprüft. Die aktiven dürfen bei der Freigabe laufen.</span></label>
<button>Paperless verbinden</button></form>
<details><summary>Vorhandenen API-Token verwenden</summary><p>Trage den Token unter „Einstellungen › Apps › Kvit › Konfiguration“ ein. Speichere und starte Kvit neu.</p></details>`;
}

function page(res, state, setup) {
    const [title, text] = help[state];
    const nonce = randomBytes(18).toString('base64');
    let body = '<p>' + text + '</p>';
    let script = poll;
    if (setup && state === 'token') {
        body = form(setup.url, setup.key, setup.upgrade);
        script = submit;
    } else if (setup && state === 'ready') {
        if (setup.receiptWarning) body += '<p>' + setup.receiptWarning + '</p>';
        const port = setup.port();
        if (setup.origin || port) {
            body += '<a class="open" target="_blank" rel="noreferrer">Kvit öffnen</a>';
            script = `const url = new URL(location.href);
                url.protocol = 'http:'; url.port = '${port || ''}';
                document.querySelector('.open').href = ${JSON.stringify(setup.origin || '')} || url.origin;`;
        } else {
            body += '<p>Aktiviere unter „Apps › Kvit › Konfiguration › Netzwerk“ den Port für die Weboberfläche.</p>';
        }
    }
    res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8', 'x-kvit-status': state,
        'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
        'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors ${setup ? "'self'" : "'none'"}`
    }).end(`<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Kvit</title><style nonce="${nonce}">${css}</style>
<body data-state="${state}"><main><h1>${title}</h1>${body}</main>
<script nonce="${nonce}">${script}</script></body></html>`);
}

export const title = state => help[state][0];

export function waiting(req, res, state) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/gesundheit') return res.writeHead(state === 'checking' ? 503 : 200).end();
    if (!['GET', 'HEAD'].includes(req.method) || req.url.startsWith('/api/')) return res.writeHead(503).end();
    return page(res, state);
}

export function setupMode(url, manual, changed, readOnly = true) {
    if (changed) return 'changed';
    if (!readOnly) return 'write';
    if (manual && !url.startsWith('https://')) return 'manual';
    return 'token';
}

export function admin(req) {
    return req.socket.remoteAddress === '172.30.32.2' &&
        req.headers['x-remote-user-groups']?.split(',').includes('system-admin') === true;
}

export async function setupServer(options) {
    const key = randomBytes(32).toString('hex');
    const connect = pairing(options.url, options.file);
    const server = createServer(async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        if (!admin(req)) return res.writeHead(403).end('Öffne Kvit als Administrator in Home Assistant.');
        if (req.url.split('?')[0] !== '/') return res.writeHead(404).end();
        const state = options.state();
        if (req.method === 'GET' || req.method === 'HEAD') return page(res, state, { ...options, key });
        if (req.method !== 'POST' || state !== 'token' || req.headers['x-kvit-setup'] !== key ||
            req.headers['content-type'] !== 'application/json') return res.writeHead(403).end();
        try {
            let body = '';
            req.setEncoding('utf8');
            for await (const part of req) {
                body += part;
                if (body.length > 8192) return res.writeHead(413).end();
            }
            if (options.state() !== 'token') return res.writeHead(409).end();
            const result = await connect(JSON.parse(body));
            if (result.status === 200) options.connected();
            res.writeHead(result.status, { 'content-type': 'application/json' }).end(JSON.stringify(result));
        } catch {
            res.writeHead(400).end();
        }
    });
    server.listen(8099, '0.0.0.0');
    await once(server, 'listening');
    return server;
}
