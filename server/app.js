// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
import http from 'node:http';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BACKUP_FORMAT, ValidationError, applyOp } from '../public/js/core.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const MAX_BODY = 512 * 1024;
const MAX_OPS = 200;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

export function createApp({ store, auth, devices }) {
  const save = async (op) => ({ state: await store.update((s) => applyOp(s, op)) });

  const routes = {
    'GET /api/state': () => ({ state: store.get() }),
    'PUT /api/days-off': (body) => save({ type: 'days', unplug: body.add, plug: body.remove }),
    'PUT /api/settings': (settings) => save({ type: 'settings', settings }),
    'PUT /api/calendar': (calendar) => save({ type: 'calendar', calendar }),
    'DELETE /api/calendar': ({ year }) => save({ type: 'deleteCalendar', year }),
    'PUT /api/override': ({ id, value }) => save({ type: 'override', period: id, value }),
    'GET /api/backup': () => ({ format: BACKUP_FORMAT, ...store.get() }),
    'PUT /api/backup': (backup) => save({ type: 'restore', backup }),
    'POST /api/sync': sync,
    'GET /api/devices': () => ({ devices: devices.list() }),
    'DELETE /api/devices': async ({ id }) => {
      if (!(await devices.remove(id))) throw new HttpError(404, 'err.notFound');
      return { devices: devices.list() };
    },
  };

  /**
   * What the app uses: send the changes made on a device, maybe while offline, and get back the
   * state when it differs from revision `rev`. Changes already received are skipped by their id.
   */
  async function sync({ rev, ops = [] }) {
    if (!Array.isArray(ops) || ops.length > MAX_OPS || !ops.every((op) => typeof op?.id === 'string' && /^[\w-]{8,64}$/.test(op.id))) throw new HttpError(422, 'err.change');
    const rejected = [];
    const ids = [];
    if (ops.length) {
      await store.update((state) => {
        for (const op of ops) {
          if (store.seen(op.id) || ids.includes(op.id)) continue;
          ids.push(op.id);
          try {
            state = applyOp(state, op);
          } catch (err) {
            if (!(err instanceof ValidationError)) throw err;
            rejected.push({ id: op.id, error: err.code, params: err.params });
          }
        }
        return ids.length ? state : null;
      }, ids);
    }
    const current = store.rev();
    return { rev: current, rejected, ...(rev === current ? {} : { state: store.get() }) };
  }

  async function api(req, res, pathname) {
    const secure = req.headers['x-forwarded-proto'] === 'https';
    if (req.method !== 'GET') {
      // Together with SameSite=Strict cookies this shuts out cross-site requests.
      const site = req.headers['sec-fetch-site'];
      if (site && site !== 'same-origin') throw new HttpError(403, 'err.forbidden');
      if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'err.json');
    }
    if (req.method === 'POST' && pathname === '/api/login') {
      const address = req.socket.remoteAddress;
      if (auth.isBlocked(address)) throw new HttpError(429, 'err.tooMany');
      // `device` comes from the Android app; `link` means that a person has just typed the password
      const { password, device, link } = await readJson(req);
      if (!auth.check(address, password)) throw new HttpError(401, 'err.password');
      if (!device) return send(res, 200, { ok: true }, { 'Set-Cookie': auth.login(secure) });
      if (typeof device.id !== 'string' || !/^[\w-]{16,64}$/.test(device.id)) throw new HttpError(422, 'err.change');
      if (devices.isRemoved(device.id) && link !== true) throw new HttpError(401, 'err.removed');
      await devices.touch(device.id, String(device.name ?? '').trim().slice(0, 60));
      return send(res, 200, { ok: true }, { 'Set-Cookie': auth.login(secure, device.id) });
    }
    const session = auth.session(req.headers.cookie);
    if (req.method === 'POST' && pathname === '/api/logout') {
      if (session?.device) await devices.remove(session.device, false);
      return send(res, 200, { ok: true }, { 'Set-Cookie': auth.logout(secure) });
    }
    if (!session) throw new HttpError(401, 'err.session');
    if (session.device && devices.isRemoved(session.device)) throw new HttpError(401, 'err.removed');
    const route = routes[`${req.method} ${pathname}`];
    if (!route) throw new HttpError(404, 'err.notFound');
    const answer = await route(req.method === 'GET' ? {} : await readJson(req));
    if (session.device && route === sync) await devices.touch(session.device);
    return send(res, 200, answer);
  }

  return http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname === '/healthz') return send(res, 200, { ok: true });
      if (pathname.startsWith('/api/')) return await api(req, res, pathname);
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'err.notFound');
      return await sendFile(req, res, pathname);
    } catch (err) {
      if (res.headersSent) return res.destroy();
      if (err instanceof ValidationError) return send(res, err.code === 'err.period' ? 404 : 422, { error: err.code, params: err.params });
      if (err instanceof HttpError) return send(res, err.status, { error: err.code });
      console.error(err);
      return send(res, 500, { error: 'err.server' });
    }
  });
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'err.tooBig');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body !== null && typeof body === 'object') return body;
  } catch { /* handled below */ }
  throw new HttpError(400, 'err.json');
}

function send(res, status, body, extra = {}) {
  res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(body));
}

async function sendFile(req, res, pathname) {
  let file;
  try { file = path.join(PUBLIC, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)); } catch { throw new HttpError(400, 'err.notFound'); }
  const type = TYPES[path.extname(file)];
  if (!file.startsWith(PUBLIC) || !type) throw new HttpError(404, 'err.notFound');
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) throw new HttpError(404, 'err.notFound');
  const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
  const headers = { ...HEADERS, 'Content-Type': type, 'Cache-Control': 'no-cache', ETag: etag };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
  const data = await readFile(file);
  res.writeHead(200, { ...headers, 'Content-Length': data.length });
  res.end(req.method === 'HEAD' ? undefined : data);
}
