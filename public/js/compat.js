// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
// What browsers from 2020 lack. Phones that never update their WebView showed a blank page without it.
(() => {
  const add = (on, name, value) => { if (!on[name]) Object.defineProperty(on, name, { value, writable: true, configurable: true }); };
  add(Array.prototype, 'at', function at(i) { return this[i < 0 ? this.length + i : i]; });
  add(Array.prototype, 'toSorted', function toSorted(by) { return [...this].sort(by); });
  add(Object, 'hasOwn', (o, key) => Object.prototype.hasOwnProperty.call(o, key));
  add(globalThis, 'structuredClone', (o) => JSON.parse(JSON.stringify(o))); // only ever used on our own JSON state
})();
