// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { createAuth } from '../server/auth.js';
import { loadSecret, openDevices, openStore } from '../server/store.js';

async function start(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'unplug-'));
  const auth = createAuth({ password: 'correct horse', secret: await loadSecret(dir) });
  const server = createApp({ store: await openStore(dir), auth, devices: await openDevices(dir) });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.close(); server.closeAllConnections(); await rm(dir, { recursive: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, {
      method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body && JSON.stringify(body),
    });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
  };
  return { call, dir, login: () => call('POST', '/api/login', { password: 'correct horse' }) };
}

test('everything under /api needs a session', async (t) => {
  const { call, login } = await start(t);
  for (const [m, u] of [['GET', '/api/state'], ['GET', '/api/backup']]) assert.equal((await call(m, u)).status, 401);
  assert.equal((await call('PUT', '/api/days-off', { add: ['2027-08-02'] })).status, 401);
  assert.equal((await call('GET', '/api/state', null, { cookie: 'unplug_session=99999999999.forged' })).status, 401);
  assert.equal((await call('POST', '/api/login', { password: 'nope' })).status, 401);
  assert.equal((await login()).status, 200);
  assert.equal((await call('GET', '/api/state')).status, 200);
});

test('locks out after repeated failures', async (t) => {
  const { call, login } = await start(t);
  for (let i = 0; i < 10; i++) await call('POST', '/api/login', { password: 'nope' });
  assert.equal((await login()).status, 429);
});

test('rejects cross-site writes and marks cookies secure behind HTTPS', async (t) => {
  const { call } = await start(t);
  const cross = await call('POST', '/api/login', { password: 'correct horse' }, { 'sec-fetch-site': 'cross-site' });
  assert.equal(cross.status, 403);
  const ok = await call('POST', '/api/login', { password: 'correct horse' }, { 'x-forwarded-proto': 'https' });
  assert.match(ok.headers.get('set-cookie'), /HttpOnly; SameSite=Strict.*Secure/);
});

test('saves days, calendar and corrections to disk, and restores a backup', async (t) => {
  const { call, dir, login } = await start(t);
  await login();
  await call('PUT', '/api/calendar', { year: 2027, name: 'X', holidays: [{ date: '2027-01-01', name: 'NY' }] });
  await call('PUT', '/api/days-off', { add: ['2027-08-02', '2027-08-03'] });
  const fixed = await call('PUT', '/api/override', { id: '2027-08-02_2027-08-03', value: { natural: 3, working: 2 } });
  assert.equal(fixed.status, 200);
  assert.equal((await call('PUT', '/api/override', { id: 'nope', value: null })).status, 404);
  const saved = JSON.parse(await readFile(path.join(dir, 'state.json'), 'utf8'));
  assert.deepEqual(saved.daysOff, ['2027-08-02', '2027-08-03']);
  const backup = (await call('GET', '/api/backup')).body;
  await call('PUT', '/api/days-off', { remove: ['2027-08-02', '2027-08-03'] });
  const restored = (await call('PUT', '/api/backup', backup)).body.state;
  assert.deepEqual(restored.daysOff, saved.daysOff);
  assert.deepEqual(restored.overrides, saved.overrides);
});

test('validates input and never serves files outside public/', async (t) => {
  const { call, login } = await start(t);
  await login();
  const bad = await call('PUT', '/api/days-off', { add: ['2027-02-30'] });
  assert.deepEqual([bad.status, bad.body.error], [422, 'err.date']);
  assert.equal((await call('GET', '/..%2fserver%2findex.js')).status, 404);
  assert.equal((await call('GET', '/%2e%2e/package.json')).status, 404);
});

test('worked weekends are stored and survive a backup', async (t) => {
  const { call, login } = await start(t);
  await login();
  assert.deepEqual((await call('PUT', '/api/days-off', { remove: ['2027-08-07'] })).body.state.daysOn, ['2027-08-07']);
  const { body } = await call('GET', '/api/backup');
  await call('PUT', '/api/days-off', { add: ['2027-08-07'] });
  assert.deepEqual((await call('PUT', '/api/backup', body)).body.state.daysOn, ['2027-08-07']);
});

test('sync applies each change once, reports refusals and skips the state when nothing is new', async (t) => {
  const { call, dir, login } = await start(t);
  assert.equal((await call('POST', '/api/sync', { ops: [] })).status, 401);
  await login();
  const first = (await call('POST', '/api/sync', {})).body;
  assert.deepEqual(first.state.daysOff, []);
  assert.equal((await call('POST', '/api/sync', { rev: first.rev })).body.state, undefined);

  const off = { id: 'change-0001', type: 'days', unplug: ['2027-08-02'] };
  const bad = { id: 'change-0002', type: 'days', unplug: ['2027-02-30'] };
  const next = (await call('POST', '/api/sync', { rev: first.rev, ops: [off, bad] })).body;
  assert.deepEqual(next.state.daysOff, ['2027-08-02']);
  assert.deepEqual(next.rejected, [{ id: 'change-0002', error: 'err.date', params: { value: '2027-02-30' } }]);

  // another device plugs the day back in; the answer to the first change got lost and it is sent again
  await call('PUT', '/api/days-off', { remove: ['2027-08-02'] });
  const repeated = (await call('POST', '/api/sync', { rev: next.rev, ops: [off] })).body;
  assert.deepEqual(repeated.state.daysOff, []);
  assert.ok((await openStore(dir)).seen('change-0001'), 'survives a restart');
  assert.equal((await openStore(dir)).rev(), repeated.rev);
  assert.equal((await call('GET', '/api/backup')).body.sync, undefined);
  for (const ops of ['x', [{ type: 'days' }], [null]]) assert.equal((await call('POST', '/api/sync', { ops })).status, 422);
});

test('lists the phones that sync, and a removed one needs the password typed again', async (t) => {
  const { call, dir } = await start(t);
  const id = 'phone-0123456789abcdef';
  const enter = (extra = {}) => call('POST', '/api/login', { password: 'correct horse', device: { id, name: 'Pixel' }, ...extra });
  const cookie = (res) => ({ cookie: res.headers.get('set-cookie').split(';')[0] });
  const phone = cookie(await enter());
  const browser = cookie(await call('POST', '/api/login', { password: 'correct horse' }));
  assert.equal((await call('POST', '/api/sync', {}, phone)).status, 200);
  await call('POST', '/api/sync', {}, browser);
  const { devices } = (await call('GET', '/api/devices', null, browser)).body;
  assert.deepEqual(devices.map((d) => [d.id, d.name]), [[id, 'Pixel']]);
  assert.ok(Date.now() - devices[0].syncedAt < 5000);

  assert.deepEqual((await call('DELETE', '/api/devices', { id }, browser)).body.devices, []);
  assert.equal((await call('DELETE', '/api/devices', { id }, browser)).status, 404);
  for (const res of [await call('POST', '/api/sync', {}, phone), await enter()]) assert.deepEqual([res.status, res.body.error], [401, 'err.removed']);
  assert.ok((await openDevices(dir)).isRemoved(id), 'survives a restart');
  assert.equal((await call('POST', '/api/sync', {}, browser)).status, 200);

  const again = cookie(await enter({ link: true }));
  assert.equal((await call('POST', '/api/sync', {}, again)).status, 200);
  await call('POST', '/api/logout', {}, again); // the phone says goodbye
  assert.deepEqual((await call('GET', '/api/devices', null, browser)).body.devices, []);
  assert.equal((await enter()).status, 200);

  const [expires, device, signature] = again.cookie.split('=')[1].split('.');
  for (const forged of [`${expires}.${signature}`, `${expires}.${device}x.${signature}`]) {
    assert.equal((await call('GET', '/api/state', null, { cookie: `unplug_session=${forged}` })).status, 401);
  }
});
