import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import test from 'node:test';
import { discover } from '../kvit/supervisor.mjs';

test('Nur die bekannte App darf die interne Adresse und einen Port freischalten', async t => {
    const dir = mkdtempSync('/tmp/kvit-socket-');
    const socket = dir + '/supervisor.sock';
    const app = { slug: 'ca5234a0_paperless-ngx', hostname: 'ca5234a0-paperless-ngx', state: 'started' };
    let code = 200, body;
    const server = createServer((req, res) => {
        assert.equal(req.url, '/addons/ca5234a0_paperless-ngx/info');
        assert.equal(req.headers.authorization, undefined);
        res.writeHead(code).end(JSON.stringify(body));
    });
    server.listen(socket);
    t.after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });
    await once(server, 'listening');
    const read = () => discover({ SUPERVISOR_SOCKET: socket, SUPERVISOR_TOKEN: 'unused' });
    body = { data: { ...app, network: { '80/tcp': 8000 }, options: { password: 'private' } } };
    assert.deepEqual(await read(), { state: 'started', port: 8000 });
    for (const port of [null, 65536, -1, 'fremd', undefined]) {
        body.data.network['80/tcp'] = port;
        assert.deepEqual(await read(), { state: 'started', port: null });
    }
    for (const change of [{ hostname: 'other' }, { slug: 'other' }, { state: 'unknown' }]) {
        body = { data: { ...app, ...change } };
        assert.deepEqual(await read(), { state: 'error' });
    }
    body = { data: { ...app, state: 'stopped' } };
    assert.deepEqual(await read(), { state: 'stopped' });
    body = { data: { slug: app.slug, hostname: null, installed: false, state: 'unknown' } };
    assert.deepEqual(await read(), { state: 'missing' });
    code = 403;
    assert.deepEqual(await read(), { state: 'error' });
    code = 404;
    assert.deepEqual(await read(), { state: 'missing' });
    code = 400;
    body = { message: 'App is not installed' };
    assert.deepEqual(await read(), { state: 'missing' });
});
