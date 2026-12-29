// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { applyOp, defaultState } from '../public/js/core.js';
import { createSync } from '../public/js/sync.js';

globalThis.crypto ??= webcrypto; // Node 18

/** Timers that only move when told to; node:test has them, but not in every version we support. */
function fakeTimers(t) {
  const real = [globalThis.setTimeout, globalThis.clearTimeout];
  let now = 0;
  let last = 0;
  const waiting = new Map();
  globalThis.setTimeout = (run, ms) => { waiting.set(++last, { run, at: now + ms }); return last; };
  globalThis.clearTimeout = (id) => waiting.delete(id);
  t.after(() => { [globalThis.setTimeout, globalThis.clearTimeout] = real; });
  return { tick(ms) { now += ms; for (const [id, { run, at }] of waiting) if (at <= now) { waiting.delete(id); run(); } } };
}

/** A server in memory that can go offline or lose its answer. */
function setup({ server = true } = {}) {
  const remote = { state: defaultState(), rev: 1, seen: new Set(), mode: 'up', calls: 0 };
  let disk = null;
  const rejected = [];
  const device = () => createSync({
    storage: { load: () => structuredClone(disk), save: (d) => { disk = structuredClone(d); } },
    hasServer: () => server,
    onChange() {},
    onReject: (list) => rejected.push(...list),
    async send({ rev, ops }) {
      remote.calls++;
      if (remote.mode === 'down') throw Object.assign(new Error(), { code: 'err.network' });
      if (remote.mode === 'refuse') throw Object.assign(new Error(), { code: 'err.password' });
      const refused = [];
      for (const op of ops) {
        if (remote.seen.has(op.id)) continue;
        remote.seen.add(op.id);
        remote.rev++;
        try { remote.state = applyOp(remote.state, op); } catch (err) { refused.push({ id: op.id, error: err.code }); }
      }
      if (remote.mode === 'lost') throw Object.assign(new Error(), { code: 'err.network' });
      return { rev: remote.rev, rejected: refused, ...(rev === remote.rev ? {} : { state: structuredClone(remote.state) }) };
    },
  });
  return { remote, device, rejected, disk: () => disk };
}
const off = (...unplug) => ({ type: 'days', unplug });

test('works offline, survives a restart and catches up', async (t) => {
  const clock = fakeTimers(t);
  const { remote, device } = setup();
  let phone = device();
  phone.open();
  await phone.sync();
  remote.mode = 'down';
  phone.apply(off('2027-08-02'));
  phone.apply(off('2027-08-03'));
  await phone.sync();
  assert.deepEqual([phone.online, phone.pending, phone.state.daysOff], [false, 2, ['2027-08-02', '2027-08-03']]);

  phone = device(); // the app was closed
  phone.open();
  assert.deepEqual([phone.pending, phone.state.daysOff.length], [2, 2]);
  remote.state = applyOp(remote.state, off('2027-09-01')); // meanwhile, on another device
  remote.rev++;
  remote.mode = 'up';
  await phone.sync();
  assert.deepEqual([phone.online, phone.pending, phone.state.daysOff], [true, 0, ['2027-08-02', '2027-08-03', '2027-09-01']]);
  assert.deepEqual(remote.state, phone.state);
});

test('retries by itself, and a lost answer does not apply a change twice', async (t) => {
  const clock = fakeTimers(t);
  const { remote, device } = setup();
  const phone = device();
  phone.open();
  await phone.sync();
  remote.mode = 'lost';
  phone.apply(off('2027-08-02'));
  await phone.sync();
  assert.equal(phone.pending, 1);
  remote.state = applyOp(remote.state, { type: 'days', plug: ['2027-08-02'] });
  remote.rev++;
  remote.mode = 'up';
  clock.tick(5000);
  await phone.sync();
  assert.deepEqual([phone.pending, phone.state.daysOff], [0, []]);
});

test('a refused password stops the retries and keeps the changes', async (t) => {
  const clock = fakeTimers(t);
  const { remote, device } = setup();
  const phone = device();
  phone.open();
  await phone.sync();
  remote.mode = 'refuse';
  phone.apply(off('2027-08-02'));
  await phone.sync();
  const { calls } = remote;
  clock.tick(600_000);
  assert.deepEqual([phone.problem, phone.pending, remote.calls], ['err.password', 1, calls]);
});

test('drops a change the server refuses and says so', async () => {
  const { remote, device, rejected } = setup();
  const phone = device();
  phone.open();
  await phone.sync();
  remote.state = applyOp(remote.state, off('2027-08-02', '2027-08-03'));
  remote.rev++;
  await phone.sync();
  remote.state = applyOp(remote.state, { type: 'days', plug: ['2027-08-03'] });
  remote.rev++;
  phone.apply({ type: 'override', period: '2027-08-02_2027-08-03', value: { natural: 1, working: 1 } });
  await phone.sync();
  assert.deepEqual(rejected.map((r) => r.error), ['err.period']);
  assert.deepEqual([phone.pending, phone.state], [0, remote.state]);
});

test('without a server everything stays on the device', async () => {
  const { remote, device, disk } = setup({ server: false });
  const phone = device();
  phone.reset(defaultState());
  phone.apply(off('2027-08-02'));
  await phone.sync();
  phone.markOffline();
  assert.deepEqual([remote.calls, phone.pending, phone.online, disk().state.daysOff], [0, 0, null, ['2027-08-02']]);
  assert.throws(() => phone.apply(off('nope')), { code: 'err.date' });
});

test('an answer from before a reset is ignored', async () => {
  const { device } = setup();
  const phone = device();
  phone.open();
  const late = phone.sync();
  const fresh = { ...defaultState(), daysOff: ['2027-01-04'] };
  phone.reset(fresh);
  await late;
  assert.deepEqual(phone.state, fresh);
});
