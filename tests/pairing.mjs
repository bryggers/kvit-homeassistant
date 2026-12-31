import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import test from 'node:test';
import { admin as allowed, setupMode } from '../kvit/setup.mjs';
import { pairing, savedToken } from '../kvit/pairing.mjs';

const admin = { username: 'admin', password: 'Test-Zugang', consent: true };

async function fixture(t) {
    const dir = mkdtempSync('/tmp/kvit-pair-');
    const api = { users: [], calls: [], role: true, mfa: false };
    const server = createServer(async (req, res) => {
        let body = '';
        for await (const chunk of req) body += chunk;
        const data = body && JSON.parse(body);
        api.calls.push(req.url);
        const answer = (code, obj) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(obj));
        const auth = req.headers.authorization;
        const loggedIn = api.mfa ? auth === 'Token temporary-admin' :
            auth === 'Basic ' + Buffer.from(admin.username + ':' + admin.password).toString('base64');
        if (req.url === '/api/ui_settings/') {
            if (api.redirect) return res.writeHead(307, { location: '/elsewhere' }).end();
            if (auth === 'Token service-test') return answer(200, { user: { id: api.other ? 3 : 2, username: api.users[0].username, is_superuser: true } });
            if (loggedIn) return answer(200, { user: { id: 1, username: admin.username, is_superuser: api.role } });
            return answer(401, { detail: api.mfa ? 'MFA code is required' : 'Login failed' });
        }
        if (req.url === '/api/users/' && req.method === 'POST' && loggedIn) {
            if (api.users.length) return answer(400, { username: ['Already exists'] });
            api.users.push(data);
            return answer(201, { id: 2, username: data.username, is_superuser: data.is_superuser });
        }
        if (req.url === '/api/token/' && req.method === 'POST') {
            if (api.mfa && data.username === admin.username && data.password === admin.password && data.code === '123456')
                return answer(200, { token: 'temporary-admin' });
            if (api.users[0] && data.username === api.users[0].username && data.password === api.users[0].password)
                return api.offline ? answer(503, {}) : answer(200, { token: 'service-test' });
        }
        return answer(403, {});
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });
    const url = 'http://127.0.0.1:' + server.address().port;
    const file = dir + '/paperless.json';
    return { api, url, file, dir, connect: pairing(url, file) };
}

test('ohne Zustimmung, mit falschem Passwort oder als normales Konto entsteht kein Dienstkonto', async t => {
    const { api, connect, dir } = await fixture(t);
    assert.equal((await connect({ ...admin, consent: false })).status, 400);
    assert.equal(api.calls.length, 0);
    assert.equal((await connect({ ...admin, password: 'falsch' })).status, 401);
    api.role = false;
    assert.equal((await connect(admin)).status, 403);
    assert.deepEqual(api.users, []);
    assert.deepEqual(readdirSync(dir), []);
});

test('zwei offene Fenster erzeugen zusammen nur ein Konto und speichern nur dessen geprüften Token', async t => {
    const { api, connect, file, dir, url } = await fixture(t);
    const results = await Promise.all([connect(admin), connect(admin)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    assert.equal(api.users.length, 1);
    assert.equal(api.users[0].is_staff, false);
    assert.equal(api.users[0].is_superuser, true);
    assert.notEqual(api.users[0].password, admin.password);
    assert.deepEqual(readdirSync(dir), ['paperless.json']);
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { url, token: 'service-test' });
    assert.equal(savedToken(url, file), 'service-test');
    assert.equal(savedToken('https://anderes.test', file), undefined);
    assert.equal((await pairing(url, file)(admin)).status, 409);
});

test('zweiter Faktor wird abgefragt, der Admin-Token bleibt flüchtig', async t => {
    const { api, connect, file } = await fixture(t);
    api.mfa = true;
    assert.equal((await connect(admin)).mfa, true);
    assert.equal(api.users.length, 0);
    assert.equal((await connect({ ...admin, code: '123456' })).status, 200);
    assert.ok(!readFileSync(file, 'utf8').includes('temporary-admin'));
});

test('ein gleichnamiges fremdes Konto bleibt unangetastet', async t => {
    const { api, connect, dir } = await fixture(t);
    api.users.push({ username: 'kvit-dienst' });
    assert.equal((await connect(admin)).status, 409);
    assert.deepEqual(api.calls, ['/api/ui_settings/', '/api/users/']);
    assert.deepEqual(readdirSync(dir), []);
});

test('nach unterbrochener Token-Ausgabe geht es nach erneutem Start mit demselben Dienstkonto weiter', async t => {
    const { api, connect, file, url } = await fixture(t);
    api.offline = true;
    assert.equal((await connect(admin)).status, 502);
    assert.equal(savedToken(url, file), undefined);
    assert.ok(!readFileSync(file, 'utf8').includes(admin.password));
    api.offline = false;
    assert.equal((await pairing(url, file)(admin)).status, 200);
    assert.equal(api.calls.filter(c => c === '/api/users/').length, 1);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { url, token: 'service-test' });
});

test('die Anmeldung folgt keiner Weiterleitung', async t => {
    const { api, connect } = await fixture(t);
    api.redirect = true;
    assert.equal((await connect(admin)).status, 502);
    assert.deepEqual(api.calls, ['/api/ui_settings/']);
});

test('ein Token für ein anderes Konto schaltet Kvit nicht frei', async t => {
    const { api, connect, file, url } = await fixture(t);
    api.other = true;
    assert.equal((await connect(admin)).status, 502);
    assert.equal(savedToken(url, file), undefined);
});

test('eine abweichende Adresse bekommt keine Daten der eingerichteten Verbindung', async t => {
    const { api, connect, file } = await fixture(t);
    assert.equal((await connect(admin)).status, 200);
    const previous = readFileSync(file, 'utf8');
    assert.equal((await pairing('https://anderes.invalid', file)(admin)).status, 409);
    assert.equal(readFileSync(file, 'utf8'), previous);
    assert.equal(api.users.length, 1);
});

test('nur Home-Assistant-Administratoren über Ingress sehen das Formular', () => {
    const access = (remoteAddress, groups) => allowed({ socket: { remoteAddress }, headers: { 'x-remote-user-groups': groups } });
    assert.equal(access('172.30.32.2', 'system-users,system-admin'), true);
    assert.equal(access('172.30.32.2', 'system-users'), false);
    assert.equal(access('172.30.32.2', undefined), false);
    assert.equal(access('127.0.0.1', 'system-admin'), false);
});

test('eigene Adressen erlauben das Adminpasswort nur mit HTTPS', () => {
    assert.equal(setupMode('http://papier.test', true, false), 'manual');
    assert.equal(setupMode('https://papier.test', true, false), 'token');
    assert.equal(setupMode('https://papier.test', true, true), 'changed');
});
