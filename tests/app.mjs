// node --test tests/app.mjs mit dem gebauten Server in ../../kvit/app.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, chmodSync, copyFileSync, existsSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { userInfo } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

const root = resolve(import.meta.dirname, '..');
const source = process.env.APP_DIR || resolve(root, '../kvit/app');
const database = root + '/kvit/rootfs/usr/local/bin/database';

function copyServer(dir) {
    for (const file of ['server.mjs', 'supervisor.mjs', 'setup.mjs', 'pairing.mjs', 'options.mjs']) copyFileSync(root + '/kvit/' + file, dir + '/' + file);
}

function vorbereiten(dir) {
    // Ohne Root laufen alle Schritte mit der eigenen Gruppe. Vor PostgreSQL anhalten.
    const run = readFileSync(root + '/kvit/rootfs/etc/s6-overlay/s6-rc.d/postgres/run', 'utf8')
        .replace(/\/data\b/g, dir + '/data').replaceAll('/run/postgresql', dir + '/socket')
        .replace(/^[ \t]*chown .*$/gm, '').replace(/^chgrp \S+/gm, 'chgrp ' + process.getgid())
        .split('exec su-exec')[0];
    execFileSync('sh', ['-eu'], { input: run });
}

test('Dienste dürfen den Datenordner durchqueren, private Dateien bleiben geschützt', t => {
    const dir = mkdtempSync('/tmp/kvit-start-');
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(dir + '/data', { mode: 0o700 });
    writeFileSync(dir + '/data/options.json', '{}', { mode: 0o644 });
    writeFileSync(dir + '/data/privat', '', { mode: 0o600 });
    vorbereiten(dir);
    const mode = path => statSync(dir + '/data' + path).mode & 0o777;
    assert.equal(mode(''), 0o710);
    for (const path of ['/options.json', '/privat']) assert.equal(mode(path), 0o600);
    for (const path of ['/database', '/push', '/connection']) assert.equal(mode(path), 0o700);
});

test('Nach dem HAOS-Import sind Datenbankdateien und Schlüssel wieder privat', t => {
    const dir = mkdtempSync('/tmp/kvit-restore-');
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const data = dir + '/data';
    mkdirSync(data + '/database/pg/base', { recursive: true });
    mkdirSync(data + '/push');
    mkdirSync(data + '/connection');
    const paths = ['/database/pg/base/123', '/database/backup.dump', '/push/vapid.json', '/connection/paperless.json'];
    writeFileSync(data + '/options.json', '{}');
    for (const path of paths) writeFileSync(data + path, 'Test', { mode: 0o644 });
    vorbereiten(dir);
    for (const path of paths) {
        assert.equal(statSync(data + path).mode & 0o777, 0o600, path);
        assert.equal(readFileSync(data + path, 'utf8'), 'Test');
    }
    assert.equal(statSync(data + '/database/pg/base').mode & 0o777, 0o700);
});

test('Ein unzugänglicher Datenordner gilt nicht als Sicherung im Stillstand', { skip: process.getuid() === 0 }, t => {
    const dir = mkdtempSync('/tmp/kvit-restore-');
    mkdirSync(dir + '/pg', { mode: 0o600 });
    t.after(() => {
        chmodSync(dir + '/pg', 0o700);
        rmSync(dir, { recursive: true, force: true });
    });
    const result = spawnSync(database, ['start'], {
        env: { PATH: process.env.PATH, PGHOST: dir, DATA_DIR: dir }, timeout: 5000
    });
    assert.equal(existsSync(dir + '/cold'), false);
    assert.equal(result.status, 1);
    assert.match(String(result.stderr), /Zugriffsrechte/);
});

test('Webdienst nennt den internen Hostnamen und Port des Supervisors', t => {
    const dir = mkdtempSync('/tmp/kvit-web-');
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const run = readFileSync(root + '/kvit/rootfs/etc/s6-overlay/s6-rc.d/web/run', 'utf8')
        .replace('cd /app', 'cd ' + dir).replace('/data/options.json', '/dev/null');
    writeFileSync(dir + '/hostname', '#!/bin/sh\necho local-kvit\n', { mode: 0o700 });
    writeFileSync(dir + '/su-exec', '#!/bin/sh\nshift\nexec "$@"\n', { mode: 0o700 });
    writeFileSync(dir + '/node', '#!/bin/sh\necho "$EIGENE_ADRESSE"\n', { mode: 0o700 });
    const output = execFileSync('sh', ['-eu'], {
        input: run.replace('/usr/local/bin/database prepare', 'true'), env: { PATH: dir + ':/usr/bin:/bin' }
    });
    assert.equal(output.toString().trim(), 'http://local-kvit:3000');
});

test('Ohne Token bleibt die Einrichtung schreibgeschützt und die App lässt sich sofort neu starten', { timeout: 8000 }, async t => {
    const dir = mkdtempSync('/tmp/kvit-warten-');
    symlinkSync(source + '/node_modules', dir + '/node_modules');
    copyServer(dir);
    const socket = createServer().listen(0, '127.0.0.1');
    await once(socket, 'listening');
    const port = socket.address().port;
    socket.close();
    const web = spawn(process.execPath, ['server.mjs'], {
        cwd: dir, env: { HOST: '127.0.0.1', PORT: String(port), PUSH_DIR: dir }
    });
    t.after(async () => {
        await stop(web, 'SIGKILL');
        rmSync(dir, { recursive: true, force: true });
    });
    web.stdin.end(JSON.stringify({ paperless_url: 'http://privat.test', paperless_token: '' }));
    await Promise.race([once(web.stdout, 'data'), once(web, 'exit').then(() => assert.fail('Start fehlgeschlagen'))]);
    const url = 'http://127.0.0.1:' + port;
    const r = await fetch(url);
    assert.equal(r.headers.get('x-kvit-status'), 'token');
    assert.ok(!(await r.text()).includes('privat.test'));
    assert.equal((await fetch(url + '/api/v1/info')).status, 503);
    assert.equal((await fetch(url + '/einrichten', { method: 'POST' })).status, 503);
    assert.equal((await fetch(url + '/gesundheit')).status, 200);
    await stop(web, 'SIGTERM');
});

test('Feste Adresse lässt interne API-Aufrufe zu und leitet Browser weiter', { timeout: 10000 }, async t => {
    const dir = mkdtempSync('/tmp/kvit-proxy-');
    let web;
    t.after(async () => {
        await stop(web, 'SIGKILL');
        rmSync(dir, { recursive: true, force: true });
    });
    symlinkSync(source + '/node_modules', dir + '/node_modules');
    copyServer(dir);
    mkdirSync(dir + '/src/lib/server/db', { recursive: true });
    writeFileSync(dir + '/src/lib/server/db/migrate.ts', '');
    mkdirSync(dir + '/build');
    writeFileSync(dir + '/build/handler.js', `
        export function handler(req, res) {
            if (req.url === '/einrichten') return res.writeHead(303, { location: '/anmelden' }).end();
            res.writeHead(200).end();
        }
    `);
    const host = 'local-kvit:3000';
    const socket = createServer().listen(0, '127.0.0.1');
    await once(socket, 'listening');
    const port = socket.address().port;
    socket.close();
    web = spawn(process.execPath, ['server.mjs'], {
        cwd: dir, env: { HOST: '127.0.0.1', PORT: String(port), PUSH_DIR: dir, EIGENE_ADRESSE: 'http://' + host }
    });
    web.stdin.end(JSON.stringify({ origin: 'https://kvit.example.org', paperless_url: 'http://paperless.test', paperless_token: 'test' }));
    await Promise.race([once(web.stdout, 'data'), once(web, 'exit').then(() => assert.fail('Start fehlgeschlagen'))]);
    const status = (path, headers = { host }) => new Promise((resolve, reject) => {
        request({ hostname: '127.0.0.1', port, path, headers }, res => {
            res.resume();
            resolve(res.statusCode);
        }).on('error', reject).end();
    });
    assert.equal(await status('/api/v1/anklopfen?von=test'), 200);
    assert.equal(await status('/api/v1/info', { host: 'fremd:3000' }), 302);
    assert.equal(await status('/api/v1/info', { host, cookie: 'probe=1' }), 302);
    assert.equal(await status('/api/v1/info', { host, origin: 'https://example.org' }), 302);
    assert.equal(await status('/api/v1/../anmelden'), 302);
    assert.equal(await status('/anmelden'), 302);
});

async function stop(child, signal) {
    if (!child || child.exitCode !== null || child.signalCode) return;
    const finished = once(child, 'exit');
    child.kill(signal);
    await finished;
}

test('Home Assistant mit PostgreSQL 18', { timeout: 90000 }, async t => {
    const dir = mkdtempSync('/tmp/kvit-ha-');
    const env = { PATH: process.env.PATH, PGHOST: dir, DATA_DIR: dir + '/database' };
    const db = action => execFileSync(database, [action], { env, timeout: 30000, stdio: 'pipe' });
    const sql = query => execFileSync('psql', ['-XAt', '-d', 'kvit', '-c', query], { env }).toString().trim();
    const secret = 'Nur-im-Test-' + crypto.randomUUID();
    const log = [];
    let pg, web;
    t.after(async () => {
        await stop(web, 'SIGTERM');
        await stop(pg, 'SIGINT');
        rmSync(dir, { recursive: true, force: true });
        assert.ok(!log.join('').includes(secret), 'Zugangsdaten im Protokoll');
    });

    mkdirSync(env.DATA_DIR);
    const pgdata = env.DATA_DIR + '/pg';
    function startDatabase() {
        pg = spawn(database, ['start'], { env, stdio: 'inherit' });
        db('prepare');
    }
    startDatabase();
    // Der Test läuft als ein einzelner lokaler Benutzer statt als zwei Containerkonten.
    writeFileSync(pgdata + '/pg_hba.conf', 'local kvit kvit peer map=app\n' + readFileSync(pgdata + '/pg_hba.conf'));
    appendFileSync(pgdata + '/pg_ident.conf', 'app ' + userInfo().username + ' kvit\n');
    sql('SELECT pg_reload_conf()');
    for (const path of ['build', 'node_modules', 'src', 'drizzle', 'package.json']) symlinkSync(source + '/' + path, dir + '/' + path);
    copyServer(dir);
    const socket = createServer().listen(0, '127.0.0.1');
    await once(socket, 'listening');
    const port = socket.address().port;
    socket.close();
    const origin = 'http://127.0.0.1:' + port;
    const config = {
        cwd: dir,
        env: {
            PATH: process.env.PATH, HOST: '127.0.0.1', PORT: String(port), PUSH_DIR: dir,
            DATABASE_URL: 'postgres://kvit@localhost/kvit?host=' + dir, NODE_ENV: 'production'
        }
    };
    let tokenSeen = false;
    const paperless = createServer((req, res) => {
        if (!tokenSeen && req.headers.authorization === 'Token ' + secret && req.url.startsWith('/archiv/api/')) {
            tokenSeen = true;
            // Die erste Antwort kommt erst, wenn der Neustart schon läuft.
            setTimeout(() => res.writeHead(401).end('{}'), 400);
            return;
        }
        const basic = 'Basic ' + Buffer.from('Probe:' + secret).toString('base64');
        res.setHeader('content-type', 'application/json');
        if (req.url === '/archiv/api/ui_settings/' && req.headers.authorization === basic) {
            res.end(JSON.stringify({ user: { id: 1, username: 'Probe' }, permissions: ['view_document'] }));
        } else {
            res.writeHead(401).end('{}');
        }
    }).listen(0, '127.0.0.1');
    await once(paperless, 'listening');
    t.after(() => paperless.close());
    const options = {
        paperless_url: 'http://127.0.0.1:' + paperless.address().port + '/archiv/dashboard/',
        paperless_token: secret
    };

    const get = path => fetch(origin + path, { redirect: 'manual' });
    async function start(options) {
        web = spawn(process.execPath, ['server.mjs'], config);
        web.stdin.end(JSON.stringify(options));
        for (const stream of [web.stdout, web.stderr]) stream.on('data', data => log.push(String(data)));
        for (let i = 0; i < 200 && web.exitCode === null; i++) {
            await sleep(50);
            if ((await get('/gesundheit').catch(() => null))?.ok) return;
        }
        assert.fail('Weboberfläche nicht erreichbar. ' + log.join('').replaceAll(secret, '…'));
    }

    await t.test('Unvollständige Einrichtung öffnet keinen Zugang und protokolliert kein Geheimnis', () => {
        const result = spawnSync(process.execPath, ['server.mjs'], {
            ...config, timeout: 15000, input: JSON.stringify({ paperless_url: 'https://name:' + secret + '@invalid.test', paperless_token: secret })
        });
        assert.equal(result.status, 1);
        assert.match(String(result.stderr), /Konfiguration/);
        assert.ok(!String(result.stderr + result.stdout).includes(secret));
    });

    await start(options);
    const keys = readFileSync(dir + '/vapid.json');
    await t.test('Anmelden über den Heimnetz-Port mit dem vorgesehenen Konto', async () => {
        const closed = await get('/einrichten');
        assert.equal(closed.headers.get('location'), '/anmelden');
        const result = await fetch(origin + '/anmelden', {
            method: 'POST', redirect: 'manual', headers: { origin, accept: 'text/html', 'x-app-scheme': 'https' },
            body: new URLSearchParams({ benutzername: 'Probe', passwort: secret })
        });
        assert.equal(result.status, 303);
        assert.match(result.headers.get('set-cookie'), /kvit_sitzung=/);
        assert.doesNotMatch(result.headers.get('set-cookie'), /Secure/i);
        assert.equal(sql('SELECT count(*) FROM sitzung'), '1');
    });
    await t.test('Kvit fragt das Archiv mit dem eingerichteten Token ab', async () => {
        for (let i = 0; i < 100 && !tokenSeen; i++) await sleep(50);
        assert.equal(tokenSeen, true);
    });
    await t.test('Neustart während des Abgleichs lässt keine Datenbankverbindung offen', async () => {
        const timeout = setTimeout(() => web.kill('SIGKILL'), 8000);
        await stop(web, 'SIGTERM');
        clearTimeout(timeout);
        assert.equal(web.exitCode, 0);
    });

    await t.test('Neustart behält das Konto und leitet den App-Knopf zur HTTPS-Adresse um', async () => {
        await start({ ...options, origin: 'https://kvit.example.org/', receipt_provider: 'Eigener Server', receipt_url: 'http://127.0.0.1:11434/v1' });
        assert.equal((await get('/')).headers.get('location'), 'https://kvit.example.org/');
        assert.equal(sql('SELECT count(*) FROM benutzer'), '1');
        assert.deepEqual(readFileSync(dir + '/vapid.json'), keys);
    });

    await t.test('Der gebaute Server liest nach dem Neustart nur Kassenbons beim eigenen Anbieter', () => {
        assert.match(log.join(''), /Kvit: Kassenbons liest kompatibel/);
    });

    await t.test('Hinter dem HTTPS-Proxy bleibt das Cookie auf HTTPS beschränkt', async () => {
        const response = await new Promise((resolve, reject) => {
            const req = request(origin + '/anmelden', {
                method: 'POST',
                headers: {
                    host: 'kvit.example.org', origin: 'https://kvit.example.org', accept: 'text/html',
                    'x-forwarded-proto': 'https', 'x-forwarded-for': '127.0.0.1',
                    'content-type': 'application/x-www-form-urlencoded'
                }
            }, resolve);
            req.on('error', reject);
            req.end(new URLSearchParams({ benutzername: 'Probe', passwort: secret }).toString());
        });
        response.resume();
        assert.equal(response.statusCode, 303);
        assert.match(response.headers['set-cookie'][0], /Secure/i);
    });
    await stop(web, 'SIGTERM');

    db('pre');
    const backup = dir + '/backup';
    cpSync(env.DATA_DIR, backup, { recursive: true, filter: path => path !== env.DATA_DIR + '/local' });
    sql("UPDATE benutzer SET anzeigename='Neuer'");
    await stop(pg, 'SIGINT');
    await t.test('Abgebrochene Sicherung setzt spätere Änderungen nicht zurück', () => {
        startDatabase();
        assert.equal(sql('SELECT anzeigename FROM benutzer'), 'Neuer');
        db('post');
    });
    await stop(pg, 'SIGINT');

    await t.test('Sicherung bei gestoppter App kommt ohne Dump aus', () => {
        rmSync(env.DATA_DIR + '/local');
        startDatabase();
        assert.equal(sql('SELECT anzeigename FROM benutzer'), 'Neuer');
        assert.equal(sql('SELECT count(*) FROM sitzung'), '0');
    });
    await stop(pg, 'SIGINT');

    env.DATA_DIR = backup;
    const dump = readFileSync(backup + '/backup.dump');
    await t.test('Beschädigter Dump stoppt die Einrichtung und lässt einen neuen Versuch zu', () => {
        writeFileSync(backup + '/backup.dump', 'unvollständig');
        assert.throws(startDatabase, /Sicherung/);
        writeFileSync(backup + '/backup.dump', dump);
    });
    await stop(pg, 'SIGINT');

    await t.test('Wiederherstellung nutzt den Dump und meldet alte Sitzungen ab', () => {
        startDatabase();
        assert.equal(sql('SELECT anzeigename FROM benutzer'), 'Probe');
        assert.equal(sql('SELECT count(*) FROM sitzung'), '0');
    });
});
