import { randomBytes } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

const service = 'kvit-dienst';
const valid = token => typeof token === 'string' && /^[\x21-\x7e]{1,1000}$/.test(token);
const unavailable = { status: 502, message: 'Paperless antwortet nicht wie erwartet. Prüfe, ob die App läuft, und versuche es erneut.' };

function read(file) {
    try {
        return JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
        if (e.code === 'ENOENT') return null;
        throw e;
    }
}

export function savedToken(url, file) {
    const saved = read(file);
    if (saved?.url === url && valid(saved.token)) return saved.token;
}

export function changedArchive(url, file) {
    const saved = read(file);
    return saved !== null && saved.url !== url;
}

function save(file, value) {
    writeFileSync(file + '.new', JSON.stringify(value), { mode: 0o600, flush: true });
    renameSync(file + '.new', file);
}

async function request(url, path, authorization, body) {
    const r = await fetch(url + '/api/' + path + '/', {
        method: body ? 'POST' : 'GET',
        headers: {
            accept: 'application/json; version=10',
            ...(authorization && { authorization }),
            ...(body && { 'content-type': 'application/json' })
        },
        redirect: 'error', signal: AbortSignal.timeout(12000),
        body: body && JSON.stringify(body)
    });
    const data = await r.json().catch(() => null);
    if (r.status === 429) throw new Error('rate');
    return { status: r.status, data };
}

async function authorize(url, username, password, code) {
    let auth = 'Basic ' + Buffer.from(username + ':' + password).toString('base64');
    let result = await request(url, 'ui_settings', auth);
    if (result.status === 401 && /MFA/i.test(result.data?.detail)) {
        if (!code) return { status: 401, mfa: true, message: 'Gib den aktuellen Code aus deiner Authenticator-App ein.' };
        const second = await request(url, 'token', null, { username, password, code });
        if (second.status >= 500) return unavailable;
        if (second.status !== 200 || !valid(second.data?.token))
            return { status: 401, mfa: true, message: 'Prüfe den Code und versuche es erneut.' };
        auth = 'Token ' + second.data.token;
        result = await request(url, 'ui_settings', auth);
    }
    if (result.status === 401) return { status: 401, message: 'Prüfe Benutzername und Passwort deines Paperless-Kontos.' };
    if (result.status === 403 || (result.status === 200 && result.data?.user?.is_superuser === false))
        return { status: 403, message: 'Melde dich mit einem Paperless-Konto an, bei dem „Superuser“ eingeschaltet ist.' };
    if (result.status !== 200 || result.data?.user?.is_superuser !== true) return unavailable;
    return { auth };
}

// Die Zieladresse kommt ausschließlich aus der lokalen App-Konfiguration oder vom Supervisor.
export function pairing(url, file) {
    let busy = false;
    let attempts = [];
    return async input => {
        if (busy) return { status: 409, message: 'Die Einrichtung läuft schon. Warte einen Moment.' };
        if (input?.consent !== true) return { status: 400, message: 'Bestätige, dass Kvit ein eigenes Konto anlegen darf.' };
        const username = typeof input.username === 'string' && input.username.trim();
        const password = input.password;
        const code = typeof input.code === 'string' ? input.code.replace(/\s/g, '') : '';
        if (!username || username.length > 150 || /[:\p{Cc}]/u.test(username) ||
            typeof password !== 'string' || !password || password.length > 1024 || code.length > 100)
            return { status: 400, message: 'Gib deinen Paperless-Benutzernamen und dein Passwort ein.' };

        busy = true;
        try {
            let saved = read(file);
            if (saved && (saved.url !== url || saved.token || !saved.pending))
                return { status: 409, message: 'Es gibt schon eine Verbindung. Prüfe die Adresse in der Kvit-Konfiguration.' };
            const now = Date.now();
            attempts = attempts.filter(time => now - time < 60000);
            if (attempts.length >= 6) throw new Error('rate');
            attempts.push(now);
            const admin = await authorize(url, username, password, code);
            if (!admin.auth) return admin;
            if (!saved) {
                const generated = randomBytes(36).toString('base64url');
                const user = await request(url, 'users', admin.auth, {
                    username: service, password: generated, is_active: true, is_staff: false, is_superuser: true
                });
                if (user.status === 400 && user.data?.username)
                    return { status: 409, message: 'Paperless lehnt den Namen „kvit-dienst“ ab. Besteht das Konto schon, trage seinen API-Token in der Kvit-Konfiguration ein.' };
                if (user.status !== 201 || user.data?.username !== service || !Number.isSafeInteger(user.data.id) ||
                    user.data.is_superuser !== true) return unavailable;
                // Nur das zufällige Dienstpasswort hält einen Neustart zwischen Kontoanlage und Token-Ausgabe aus.
                saved = { url, pending: { id: user.data.id, password: generated } };
                save(file, saved);
            }
            const result = await request(url, 'token', null, { username: service, password: saved.pending.password });
            if (result.status !== 200 || !valid(result.data?.token)) return unavailable;
            const token = result.data.token;
            const check = await request(url, 'ui_settings', 'Token ' + token);
            const user = check.data?.user;
            if (check.status !== 200 || user?.id !== saved.pending.id || user.username !== service || user.is_superuser !== true)
                return unavailable;
            save(file, { url, token });
            return { status: 200 };
        } catch (e) {
            if (e.message === 'rate') return { status: 429, message: 'Zu viele Versuche. Warte eine Minute und versuche es erneut.' };
            if (e.code) return { status: 500, message: 'Kvit kann die Verbindung nicht speichern. Prüfe den freien Speicher und die App-Sicherung.' };
            return unavailable;
        } finally {
            busy = false;
        }
    };
}
