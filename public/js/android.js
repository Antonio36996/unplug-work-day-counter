// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
// The bridge to the Android app, or null in a browser. The app makes the requests itself, so the
// password and the Access keys stay encrypted on its side and never reach this page.
const bridge = globalThis.UnplugAndroid;
const waiting = new Map();
let last = 0;

/** Answers arrive here: status 0 means that the request never got one, and `body` says why. */
globalThis.unplugReply = (id, status, body) => {
  const { resolve, reject } = waiting.get(id) ?? {};
  waiting.delete(id);
  if (!resolve) return;
  let data = null;
  try { data = JSON.parse(body); } catch { /* not ours */ }
  if (status === 200 && data) return resolve(data);
  const code = data?.error ?? (status === 0 ? body : [301, 302, 303, 307, 308, 401, 403].includes(status) ? 'err.access' : status >= 500 ? 'err.network' : 'err.notUnplug');
  reject(Object.assign(new Error(code), { code: code === 'err.notFound' ? 'err.notUnplug' : code, params: data?.params }));
};
const ask = (start) => new Promise((resolve, reject) => {
  waiting.set(++last, { resolve, reject });
  start(last);
});

export const android = bridge ? {
  load: () => JSON.parse(bridge.load() || 'null'),
  save: (data) => bridge.save(JSON.stringify(data)),
  widgets: (data) => bridge.widgets(JSON.stringify(data)),
  /** { url, clientId } of the saved server, or null. */
  server: () => JSON.parse(bridge.server() || 'null'),
  sync: (body) => ask((id) => bridge.sync(id, JSON.stringify(body))),
  /** Sign in and fetch the state with settings that are not saved yet. Empty secrets keep the saved ones. */
  tryServer: ({ url, password, clientId, clientSecret }) => ask((id) => bridge.tryServer(id, url, password, clientId, clientSecret)),
  keepServer: () => bridge.keepServer(),
  dropServer: () => bridge.dropServer(),
  forgetServer: () => bridge.forgetServer(),
  saveFile: (name, text) => ask((id) => bridge.saveFile(id, name, text)),
  copy: (text) => bridge.copy(text),
} : null;
