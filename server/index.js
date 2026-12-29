// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
import { createApp } from './app.js';
import { createAuth } from './auth.js';
import { loadSecret, openDevices, openStore } from './store.js';

const { APP_PASSWORD = '', DATA_DIR = './data', PORT = '3000' } = process.env;

if (APP_PASSWORD.length < 8) {
  console.error('Set APP_PASSWORD to something with at least 8 characters (see .env.example).');
  process.exit(1);
}

const store = await openStore(DATA_DIR);
const auth = createAuth({ password: APP_PASSWORD, secret: await loadSecret(DATA_DIR) });
const server = createApp({ store, auth, devices: await openDevices(DATA_DIR) }).listen(Number(PORT), () => console.log(`Unplug listening on :${PORT}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { server.close(() => process.exit(0)); server.closeIdleConnections(); });
}
