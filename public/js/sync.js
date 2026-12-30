// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
// Works on this device first and tells the server afterwards.
//
//   what you see = last state from the server + changes it has not confirmed yet
//
// Every change carries an id, so sending it twice is harmless. Without a server the changes go
// straight into the stored state and nothing here ever touches the network.
import { applyOp } from './core.js';

const RETRY = [5, 10, 20, 40, 60]; // seconds
const MAX_BATCH = 100;
const MAX_BYTES = 300_000;
const UNREACHABLE = ['err.network', 'err.server'];

/** crypto.randomUUID is missing on plain HTTP, as on a home network. */
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * @param {object} o
 * @param {{ load(): object|null, save(data: object): void }} o.storage
 * @param {(body: object) => Promise<object>} o.send   posts to /api/sync; throws errors with a `code`
 * @param {() => boolean} o.hasServer
 * @param {() => void} o.onChange                      something arrived, or the connection changed
 * @param {(rejected: object[]) => void} o.onReject    changes the server refused
 */
export function createSync({ storage, send, hasServer, onChange, onReject }) {
  let data = { state: null, rev: null, queue: [], syncedAt: null };
  let view = null;
  let running = null;
  let again = false;
  let timer = null;
  let failures = 0;
  let generation = 0; // answers to requests made before a reset are ignored

  const self = {
    /** null while unknown, false when the server cannot be reached. */
    online: null,
    /** Why the server refuses to talk to us, such as 'err.password'. */
    problem: null,
    get state() { return view; },
    get pending() { return data.queue.length; },
    get syncedAt() { return data.syncedAt; },
    open, apply, sync, reset, markOffline,
  };

  function recompute() {
    view = data.state;
    for (const op of data.queue) {
      try { view = applyOp(view, op); } catch { /* no longer applies; the server will say so */ }
    }
  }

  /** Read what this device has. Also called when another tab writes it. */
  function open() {
    data = { ...data, queue: [], ...storage.load() };
    if (!data.state) return;
    recompute();
    if (!hasServer() && data.queue.length) data = { ...data, state: view, queue: [] }; // the server is gone, the changes are not
  }

  /** Start over with another state, for a new server, a new session or none. */
  function reset(state, { rev = null, queue = [] } = {}) {
    generation++;
    clearTimeout(timer);
    timer = null;
    running = null;
    failures = 0;
    self.online = rev ? true : null;
    self.problem = null;
    data = { state, rev, queue, syncedAt: rev ? Date.now() : null };
    view = null;
    if (state) recompute();
    storage.save(state ? data : null);
  }

  /** Make a change here and now. Throws a ValidationError when it makes no sense. */
  function apply(change) {
    const op = { id: newId(), ...change };
    const next = applyOp(view, op);
    if (hasServer()) data.queue = [...data.queue, op];
    else data.state = next;
    view = next;
    storage.save(data);
    if (hasServer()) sync();
  }

  function batch() {
    const out = [];
    let size = 0;
    for (const op of data.queue) {
      size += JSON.stringify(op).length;
      if (out.length && (size > MAX_BYTES || out.length >= MAX_BATCH)) break;
      out.push(op);
    }
    return out;
  }

  /** Send what is waiting and fetch what is new. Never throws. */
  function sync() {
    if (!hasServer()) return Promise.resolve();
    again = true;
    clearTimeout(timer);
    timer = null;
    if (!running) running = run(generation).finally(() => { running = null; });
    return running;
  }

  async function run(mine) {
    while (again) {
      again = false;
      const ops = batch();
      let answer;
      try {
        answer = await send({ rev: data.rev, ops });
      } catch (err) {
        if (mine !== generation) return;
        self.online = !UNREACHABLE.includes(err.code);
        self.problem = self.online ? err.code : null;
        again = false;
        if (!self.online) retryLater(); // a refusal needs the user, not another try
        onChange();
        return;
      }
      if (mine !== generation) return;
      failures = 0;
      self.online = true;
      self.problem = null;
      const sent = new Set(ops.map((op) => op.id));
      data = { state: answer.state ?? data.state, rev: answer.rev, queue: data.queue.filter((op) => !sent.has(op.id)), syncedAt: Date.now() };
      recompute();
      storage.save(data);
      if (data.queue.length) again = true;
      onChange();
      if (answer.rejected?.length) onReject(answer.rejected);
    }
  }

  function retryLater() {
    timer = setTimeout(sync, RETRY[Math.min(failures++, RETRY.length - 1)] * 1000);
  }

  function markOffline() {
    if (!hasServer()) return;
    self.online = false;
    if (!timer && !running) retryLater();
    onChange();
  }

  return self;
}
