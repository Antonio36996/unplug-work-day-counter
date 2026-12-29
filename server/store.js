import { mkdir, open, readFile, rename } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { defaultState, validState } from '../public/js/core.js';

/** One JSON file, written atomically, with changes applied one at a time. */
export async function openStore(dir) {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'state.json');
  let state = await readFile(file, 'utf8').then(
    (raw) => validState(JSON.parse(raw)),
    (err) => { if (err.code === 'ENOENT') return defaultState(); throw err; },
  );
  let queue = Promise.resolve();

  async function write(next) {
    const tmp = `${file}.tmp`;
    const handle = await open(tmp, 'w', 0o600);
    try {
      await handle.writeFile(JSON.stringify(next, null, 2));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(tmp, file);
    state = next;
    return next;
  }

  return {
    get: () => state,
    /** @param {(state: object) => object} change receives a copy and returns the next state */
    update(change) {
      const run = queue.then(() => write(change(structuredClone(state))));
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
