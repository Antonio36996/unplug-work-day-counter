import http from 'node:http';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  BACKUP_FORMAT, ValidationError, applyDaysOff, periods, pruneOverrides,
  validCalendar, validDates, validOverride, validSettings, validState, validYear,
} from '../public/js/core.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const MAX_BODY = 512 * 1024;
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

export function createApp({ store, auth }) {
  const save = async (change) => ({ state: await store.update(change) });

  const routes = {
    'GET /api/state': () => ({ state: store.get() }),
    'PUT /api/days-off': (body) => {
      const add = validDates(body.add ?? []);
      const remove = validDates(body.remove ?? []);
      return save((s) => applyDaysOff(s, add, remove));
    },
    'PUT /api/settings': (body) => {
      const settings = validSettings(body);
      return save((s) => pruneOverrides({ ...s, settings }));
    },
    'PUT /api/calendar': (body) => {
      const { year, ...calendar } = validCalendar(body);
      return save((s) => { s.years[year] = calendar; return pruneOverrides(s); });
    },
    'DELETE /api/calendar': (body) => {
      const year = validYear(body.year);
      return save((s) => { delete s.years[year]; return pruneOverrides(s); });
    },
    'PUT /api/override': (body) => {
      const value = validOverride(body.value);
      return save((s) => {
        if (!periods(s).some((p) => p.id === body.id)) throw new HttpError(404, 'err.period');
        if (value) s.overrides[body.id] = value;
        else delete s.overrides[body.id];
        return s;
      });
    },
    'GET /api/backup': () => ({ format: BACKUP_FORMAT, ...store.get() }),
    'PUT /api/backup': (body) => {
      if (body.format !== BACKUP_FORMAT) throw new ValidationError('err.backup');
      const next = validState(body);
      return save(() => next);
    },
  };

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
      const { password } = await readJson(req);
      if (!auth.check(address, password)) throw new HttpError(401, 'err.password');
      return send(res, 200, { ok: true }, { 'Set-Cookie': auth.login(secure) });
    }
    if (req.method === 'POST' && pathname === '/api/logout') {
      return send(res, 200, { ok: true }, { 'Set-Cookie': auth.logout(secure) });
    }
    if (!auth.isValid(req.headers.cookie)) throw new HttpError(401, 'err.session');
    const route = routes[`${req.method} ${pathname}`];
    if (!route) throw new HttpError(404, 'err.notFound');
    return send(res, 200, await route(req.method === 'GET' ? {} : await readJson(req)));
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
      if (err instanceof ValidationError) return send(res, 422, { error: err.code, params: err.params });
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
