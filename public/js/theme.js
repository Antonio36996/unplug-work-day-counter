// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
// Runs before anything is drawn, so that the page never flashes in the wrong colours. The choice belongs
// to this device and is not synced. The colours are in styles.css; data-look says which set to use.
(() => {
  const LOOKS = ['auto', 'light', 'dark', 'oled'];
  const app = globalThis.UnplugAndroid; // a WebView does not always know that the phone is in dark mode, so the app says it
  const system = matchMedia('(prefers-color-scheme: dark)');
  const saved = localStorage.getItem('unplug-look');
  let choice = LOOKS.includes(saved) ? saved : 'auto';
  let night = app ? app.night() : system.matches;

  function paint() {
    const root = document.documentElement;
    root.dataset.look = choice === 'auto' ? (night ? 'dark' : 'light') : choice;
    app?.look(choice); // it colours the system bars
    const bar = document.querySelector('meta[name=theme-color]');
    bar.content = getComputedStyle(root).getPropertyValue('--rack').trim() || bar.content;
  }
  globalThis.unplugLook = {
    all: LOOKS,
    get choice() { return choice; },
    set choice(look) { choice = look; localStorage.setItem('unplug-look', look); paint(); },
  };
  globalThis.unplugNight = (on) => { night = on; paint(); }; // called by the Android app
  if (!app) system.addEventListener('change', (e) => globalThis.unplugNight(e.matches));
  paint();
})();
