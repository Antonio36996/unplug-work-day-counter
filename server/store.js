import { mkdir, open, readFile, rename } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { defaultState, validState } from '../public/js/core.js';

const MAX_SEEN = 500; // changes remembered to recognise one that is sent twice

/**
 * One JSON file, written atomically, with changes applied one at a time. Next to the state it keeps
 * a revision that is new on every write, and the ids of the last changes received.
 */
export async function openStore(dir) {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'state.json');
  const saved = await readFile(file, 'utf8').then(JSON.parse, (err) => { if (err.code === 'ENOENT') return null; throw err; });
  let state = saved ? validState(saved) : defaultState();
  let sync = { rev: saved?.sync?.rev ?? randomUUID(), seen: saved?.sync?.seen ?? [] };
  let queue = Promise.resolve();

  async function write(next, ids) {
    const nextSync = { rev: randomUUID(), seen: [...sync.seen, ...ids].slice(-MAX_SEEN) };
    const tmp = `${file}.tmp`;
    const handle = await open(tmp, 'w', 0o600);
    try {
      await handle.writeFile(JSON.stringify({ ...next, sync: nextSync }, null, 2));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(tmp, file);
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
