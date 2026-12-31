import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

const slug = 'ca5234a0_paperless-ngx';
const hostname = 'ca5234a0-paperless-ngx';
export const internalUrl = 'http://' + hostname;
export const webPortFile = '/run/kvit-web-port';
export const statusFile = '/run/kvit-paperless.json';
export const installUrl = 'https://my.home-assistant.io/redirect/supervisor_addon/?addon=' + slug +
    '&repository_url=https%3A%2F%2Fgithub.com%2FBenoitAnastay%2Fhome-assistant-addons-repository';

async function info(env, app) {
    const socketPath = env.SUPERVISOR_SOCKET || '/run/supervisor/api/supervisor.sock';
    const socket = existsSync(socketPath);
    if (!socket && !env.SUPERVISOR_TOKEN) throw new Error();
    const options = socket ? { socketPath } : { headers: { authorization: 'Bearer ' + env.SUPERVISOR_TOKEN } };
    const response = await new Promise((resolve, reject) => {
        request('http://supervisor/addons/' + app + '/info', {
            ...options, signal: AbortSignal.timeout(5000)
        }, resolve).on('error', reject).end();
    });
    response.setEncoding('utf8');
    let body = '';
    for await (const chunk of response) body += chunk;
    if (response.statusCode === 404) return { state: 'missing' };
    const { message, data } = JSON.parse(body);
    if (app === 'self') {
        if (response.statusCode !== 200 || !data?.network) throw new Error();
        return data.network['3000/tcp'] ?? 0;
    }
    if (response.statusCode === 400 && /not installed/i.test(message)) return { state: 'missing' };
    if (response.statusCode !== 200 || data?.slug !== slug) return { state: 'error' };
    if (data.installed === false) return { state: 'missing' };
    if (data.hostname !== hostname) return { state: 'error' };
    if (['stopped', 'error'].includes(data.state)) return { state: 'stopped' };
    if (data.state !== 'started') return { state: 'error' };
    const port = data.network?.['80/tcp'];
    return { state: 'started', port: Number.isInteger(port) && port > 0 && port <= 65535 ? port : null };
}

export async function discover(env) {
    try {
        return await info(env, slug);
    } catch {
        return { state: 'error' };
    }
}

// Nur dieser Dienst hat Zugriff auf den Supervisor. Die Web-App erfährt
// weder den Schlüssel noch die Konfiguration anderer Apps.
if (import.meta.main) {
    // „Benutzeroberfläche öffnen“ landet im Ingress. Von dort geht es zum freigegebenen Kvit-Port.
    const port = await info(process.env, 'self').catch(() => 3400);
    writeFileSync(webPortFile, String(port), { mode: 0o644 });
    if (JSON.parse(readFileSync('/data/options.json', 'utf8')).paperless_url) process.exit(0);
    for (;;) {
        const status = await discover(process.env);
        writeFileSync(statusFile + '.new', JSON.stringify(status), { mode: 0o644 });
        renameSync(statusFile + '.new', statusFile);
        await sleep(status.state === 'started' ? 60000 : 5000);
    }
}
