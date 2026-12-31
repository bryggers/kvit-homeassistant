import { randomBytes } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

const service = 'kvit-dienst';
const workflowName = 'Kvit liest neue Dokumente';
const sources = [1, 2, 3, 4]; // Ordner, API, E-Mail und Weboberfläche
const permissions = [
    'view_document', 'view_documenttype', 'view_tag', 'view_customfield',
    'view_correspondent', 'view_user', 'view_uisettings', 'view_paperlesstask'
];
const rights = { is_superuser: false, is_staff: false, groups: [], user_permissions: permissions };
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
    if (saved?.url === url && saved.access === 'read' && !saved.pending && valid(saved.token)) return saved.token;
}

export function upgrading(url, file) {
    const saved = read(file);
    return saved?.url === url && !saved.access && (valid(saved.token) || !!saved.pending);
}

export function changedArchive(url, file) {
    const saved = read(file);
    return saved !== null && saved.url !== url;
}

function save(file, value) {
    writeFileSync(file + '.new', JSON.stringify(value), { mode: 0o600, flush: true });
    renameSync(file + '.new', file);
}

async function request(url, path, authorization, body, method = body ? 'POST' : 'GET') {
    const r = await fetch(url + '/api/' + path + (path.includes('?') ? '' : '/'), {
        method,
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

// Der nächste Link kann einen anderen Host nennen. Die Seitenzahl bleibt lokal.
async function* pages(url, path, auth, params = '') {
    for (let page = 1; ; page++) {
        const { status, data } = await request(url, path + '/?page_size=100&page=' + page + params, auth);
        if (status !== 200 || !Array.isArray(data?.results) || !Number.isSafeInteger(data.count) ||
            (data.next && (!data.results.length || page >= data.count))) throw new Error('page');
        yield data;
        if (!data.next) return;
    }
}

async function workflowPlan(url, auth) {
    let existing;
    let order = 0;
    let onUpdate = false;
    for await (const { results } of pages(url, 'workflows', auth)) {
        for (const w of results) {
            if (w.name === workflowName) existing = w;
            if (w.enabled && w.triggers.some(t => t.type === 3)) onUpdate = true;
            order = Math.max(order, w.order ?? 0);
        }
    }
    return { existing, order: order + 1, onUpdate };
}

async function newDocuments(url, auth, id, plan) {
    if (plan.existing) return matches(plan.existing, id);
    // Erst den Workflow einrichten, damit auch Uploads während des Abgleichs ankommen.
    const expected = {
        name: workflowName, enabled: true,
        triggers: [{ type: 2, sources }], // Dokument hinzugefügt, nie bei einer späteren Änderung
        actions: [{ type: 1, assign_view_users: [id] }]
    };
    const result = await request(url, 'workflows', auth, { ...expected, order: plan.order });
    if (result.status !== 201) throw new Error('workflow');
    return matches(result.data, id);
}

function matches(workflow, id) {
    const trigger = workflow?.triggers?.[0];
    const action = workflow?.actions?.[0];
    return workflow?.enabled === true && workflow.triggers?.length === 1 && trigger?.type === 2 &&
        sources.every(n => trigger.sources?.some(x => Number(x) === n)) &&
        !Object.entries(trigger).some(([k, v]) => k.startsWith('filter_') && (Array.isArray(v) ? v.length : v)) &&
        !trigger.match && workflow.actions?.length === 1 && action?.type === 1 &&
        action.assign_view_users?.length === 1 && action.assign_view_users[0] === id &&
        !action.assign_change_users?.length && !action.assign_change_groups?.length;
}

async function existingDocuments(url, auth, id, serviceAuth) {
    const query = '&fields=id&ordering=id';
    const documents = new Set();
    for await (const { results } of pages(url, 'documents', auth, '&full_perms=true&fields=id,permissions&ordering=id')) {
        const ids = [];
        for (const row of results) {
            const n = row.id;
            if (!Number.isSafeInteger(n) || n <= 0 || documents.has(n)) throw new Error('id');
            documents.add(n);
            // Beim Fortsetzen keine weiteren Änderungsereignisse für schon freigegebene Dokumente auslösen.
            if (!row.permissions?.view?.users?.includes(id)) ids.push(n);
        }
        if (!ids.length) continue;
        // Ohne merge würde Paperless den Eigentümer und vorhandene Freigaben ersetzen.
        const edit = await request(url, 'documents/bulk_edit', auth, {
            documents: ids, method: 'set_permissions',
            parameters: { merge: true, set_permissions: { view: { users: [id] } } }
        });
        if (edit.status !== 200 || edit.data?.result !== 'OK') throw new Error('bulk');
    }
    // Ein erfolgreicher Auftrag allein belegt noch nicht, dass die Freigabe greift.
    for await (const { results } of pages(url, 'documents', serviceAuth, query))
        for (const row of results) documents.delete(row.id);
    return documents.size === 0;
}

async function provision(url, file, saved, auth, confirmWorkflows) {
    const plan = await workflowPlan(url, auth);
    if (plan.onUpdate && !confirmWorkflows) {
        return {
            status: 409, confirmWorkflows: true,
            message: 'In Paperless sind Workflows für Änderungen aktiv. Sie können bei jeder Freigabe laufen, etwa E-Mails versenden. Prüfe sie in Paperless unter „Workflows“ und pausiere sie bei Bedarf vor dem Verbinden.'
        };
    }
    if (!saved) {
        const password = randomBytes(36).toString('base64url');
        const result = await request(url, 'users', auth, {
            username: service, password, is_active: true, ...rights
        });
        if (result.status === 400 && result.data?.username)
            return { status: 409, message: 'Paperless lehnt den Namen „kvit-dienst“ ab. Besteht das Konto schon, trage seinen API-Token in der Kvit-Konfiguration ein.' };
        if (result.status !== 201 || result.data?.username !== service || !Number.isSafeInteger(result.data.id) ||
            result.data.is_superuser !== false) return unavailable;
        saved = { url, pending: { id: result.data.id, password }, access: 'read' };
        save(file, saved);
    }
    let token = saved.token;
    if (!valid(token)) {
        const result = await request(url, 'token', null, { username: service, password: saved.pending.password });
        if (result.status !== 200 || !valid(result.data?.token)) return unavailable;
        token = result.data.token;
    }
    const serviceAuth = 'Token ' + token;
    let check = await request(url, 'ui_settings', serviceAuth);
    const user = check.data?.user;
    if (check.status !== 200 || !Number.isSafeInteger(user?.id) || user.username !== service ||
        (saved.pending && user.id !== saved.pending.id)) return unavailable;
    // Ein früherer automatischer Zugang gehört nur dann zu Kvit, wenn sein eigener Token ihn bestätigt.
    if (!saved.access) {
        const update = await request(url, 'users/' + user.id, auth, rights, 'PATCH');
        if (update.status !== 200 || update.data?.id !== user.id) return unavailable;
        check = await request(url, 'ui_settings', serviceAuth);
    }
    const current = check.data?.user;
    const grants = check.data?.permissions;
    if (check.status !== 200 || current?.id !== user.id || current.username !== service ||
        current.is_superuser !== false || current.is_staff !== false || !Array.isArray(grants) ||
        grants.length !== permissions.length || !permissions.every(p => grants.includes(p)))
        return { status: 409, message: 'Die Rechte von „kvit-dienst“ stimmen nicht. Prüfe in Paperless das Konto und seine Gruppen. Kvit braucht nur Leserechte.' };
    // Bei einem Abbruch reicht jetzt der bestätigte Dienst-Token. Das Passwort kann weg.
    save(file, { url, pending: { id: user.id }, token, access: 'read' });
    if (!await newDocuments(url, auth, user.id, plan))
        return { status: 409, message: 'Prüfe in Paperless den Workflow „' + workflowName + '“. Er muss neue Dokumente für „kvit-dienst“ zum Lesen freigeben.' };
    if (!await existingDocuments(url, auth, user.id, serviceAuth))
        return { status: 502, message: 'Kvit sieht noch nicht alle Belege. Prüfe die Freigaben in Paperless und verbinde erneut.' };
    save(file, { url, token, access: 'read' });
    return { status: 200 };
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
            const saved = read(file);
            if (saved && (saved.url !== url || (!saved.pending && (saved.access || !valid(saved.token)))))
                return { status: 409, message: 'Es gibt schon eine Verbindung. Prüfe die Adresse in der Kvit-Konfiguration.' };
            const now = Date.now();
            attempts = attempts.filter(time => now - time < 60000);
            if (attempts.length >= 6) throw new Error('rate');
            attempts.push(now);
            const admin = await authorize(url, username, password, code);
            if (!admin.auth) return admin;
            return await provision(url, file, saved, admin.auth, input.confirmWorkflows === true);
        } catch (e) {
            if (e.message === 'rate') return { status: 429, message: 'Zu viele Versuche. Warte eine Minute und versuche es erneut.' };
            if (e.message === 'bulk' || e.message === 'workflow')
                return { status: 502, message: 'Paperless konnte die Freigaben nicht einrichten. Prüfe den Workflow „' + workflowName + '“ und verbinde erneut. Bestehende Freigaben bleiben erhalten.' };
            if (typeof e.code === 'string') return { status: 500, message: 'Kvit kann die Verbindung nicht speichern. Prüfe den freien Speicher und die App-Sicherung.' };
            return unavailable;
        } finally {
            busy = false;
        }
    };
}
