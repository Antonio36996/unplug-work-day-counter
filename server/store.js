// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
import { mkdir, open, readFile, rename } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { defaultState, validState } from '../public/js/core.js';

const readJson = (file) => readFile(file, 'utf8').then(JSON.parse, (err) => { if (err.code === 'ENOENT') return null; throw err; });

async function writeJson(file, data) {
  const tmp = `${file}.tmp`;
  const handle = await open(tmp, 'w', 0o600);
  try {
    await handle.writeFile(JSON.stringify(data, null, 2));
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(tmp, file);
}

const MAX_SEEN = 500; // changes remembered to recognise one that is sent twice

/**
 * One JSON file, written atomically, with changes applied one at a time. Next to the state it keeps
 * a revision that is new on every write, and the ids of the last changes received.
 */
export async function openStore(dir) {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'state.json');
  const saved = await readJson(file);
  let state = saved ? validState(saved) : defaultState();
  let sync = { rev: saved?.sync?.rev ?? randomUUID(), seen: saved?.sync?.seen ?? [] };
  let queue = Promise.resolve();

  async function write(next, ids) {
    const nextSync = { rev: randomUUID(), seen: [...sync.seen, ...ids].slice(-MAX_SEEN) };
    await writeJson(file, { ...next, sync: nextSync });
    state = next;
    sync = nextSync;
    return next;
  }

  return {
    get: () => state,
    rev: () => sync.rev,
    seen: (id) => sync.seen.includes(id),
    /**
     * @param {(state: object) => object|null} change receives a copy and returns the next state, or null to leave it
     * @param {string[]} [ids] changes to remember; `change` may fill it
     */
    update(change, ids = []) {
      const run = queue.then(() => {
        const next = change(structuredClone(state));
        return next ? write(next, ids) : state;
      });
      queue = run.catch(() => {});
      return run;
    },
  };
}

const MAX_DEVICES = 50;

/**
 * The phones that sync with this server. A removed one is remembered, so that the password it still
 * has saved is no longer enough: somebody has to type it again.
 */
export async function openDevices(dir, now = Date.now) {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'devices.json');
  let { devices = [], removed = [] } = (await readJson(file)) ?? {};
  let queue = Promise.resolve();
  const save = () => {
    const run = queue.then(() => writeJson(file, { devices, removed }));
    queue = run.catch(() => {});
    return run;
  };
  const without = (id) => devices.filter((d) => d.id !== id);

  return {
    list: () => [...devices].sort((a, b) => b.syncedAt - a.syncedAt),
    isRemoved: (id) => removed.includes(id),
    /** Note that a device has signed in or synced. */
    touch(id, name) {
      const known = devices.find((d) => d.id === id);
      devices = [...without(id), { id, name: name || known?.name || 'Android', syncedAt: now() }].slice(-MAX_DEVICES);
      removed = removed.filter((r) => r !== id);
      return save();
    },
    /** @param {boolean} [block] false when the device itself says goodbye */
    remove(id, block = true) {
      if (!devices.some((d) => d.id === id)) return false;
      devices = without(id);
      if (block) removed = [...removed, id].slice(-MAX_DEVICES * 4);
      return save().then(() => true);
    },
  };
}

/** Random key used to sign session cookies; created on first start. */
export async function loadSecret(dir) {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'session.key');
  try {
    return await readFile(file);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const key = randomBytes(32);
  const handle = await open(file, 'wx', 0o600);
  await handle.writeFile(key);
  await handle.close();
  return key;
}
