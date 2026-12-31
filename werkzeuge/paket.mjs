// Lokale HAOS-Tests mit dem gebauten Server, solange das neue Image noch nicht veröffentlicht ist.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const source = process.env.APP_DIR || resolve(root, '../kvit/app');
const [, , target, version] = process.argv;
if (!target || !/^\d+\.\d+\.\d+-dev\.[0-9.]+$/.test(version)) {
    throw new Error('Zielordner und Testversion angeben, z. B. node werkzeuge/paket.mjs /tmp/kvit-local 0.8.10-dev.1');
}

const dockerfile = readFileSync(root + '/kvit/Dockerfile', 'utf8');
const copy = 'COPY --from=upstream /app/ /app/';
if (!dockerfile.includes(copy)) throw new Error('Die Quelle für den Kvit-Server hat sich geändert.');
mkdirSync(target);
mkdirSync(target + '/kvit');
for (const name of ['LICENSE', 'README.md', 'repository.yaml', 'kvit/.gitattributes', 'kvit/CHANGELOG.md',
    'kvit/config.yaml', 'kvit/DOCS.md', 'kvit/icon.png', 'kvit/rootfs', 'kvit/server.mjs', 'kvit/supervisor.mjs', 'kvit/setup.mjs', 'kvit/pairing.mjs', 'kvit/options.mjs', 'kvit/translations']) {
    cpSync(root + '/' + name, target + '/' + name, { recursive: true });
}
const dir = target + '/kvit/';
for (const name of ['build', 'drizzle']) cpSync(source + '/' + name, dir + name, { recursive: true });
writeFileSync(dir + 'Dockerfile', dockerfile.replace(/^ARG BUILD_VERSION=.*$/m, 'ARG BUILD_VERSION=' + version)
    .replace(copy, `COPY --from=upstream /app/node_modules/ /app/node_modules/
COPY --from=upstream /app/package.json /app/package.json
COPY --from=upstream /app/src/lib/server/db/migrate.ts /app/src/lib/server/db/migrate.ts
COPY --chown=kvit:kvit build/ /app/build/
COPY --chown=kvit:kvit drizzle/ /app/drizzle/`));
writeFileSync(dir + 'config.yaml', readFileSync(dir + 'config.yaml', 'utf8').replace(/^version: .*$/m, `version: "${version}"`));
writeFileSync(dir + 'CHANGELOG.md', readFileSync(dir + 'CHANGELOG.md', 'utf8').replace(/^## .+/, '## Lokales Testpaket ' + version));
