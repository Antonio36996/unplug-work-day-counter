import {
  BACKUP_FORMAT, CALENDAR_FORMAT, COUNTING_MODES, SCOPES, ValidationError,
  applyDaysOff, balance, createCalendar, diffDays, iso, isDate, parseCalendarFile, periods, workload, range, streak, yearOf, daysInMonth,
} from './core.js';
import { lcdDate, listDate, longDate, monthTitle, setLanguage, shortDate, t, weekLetters } from './i18n.js';
import { monthSvg, yearSvg } from './rack.js';

const $ = (selector, root = document) => root.querySelector(selector);
const app = $('#app');
const dialog = $('#dialog');
const CACHE = 'unplug-state';

let state = null;
let offline = false;
let view = { name: 'month', year: 0, month: 0 };
let edit = null; // { changes: Map<date, boolean off>, last: date }
let workRest = localStorage.getItem('unplug-work-rest') === '1';
let workScope = localStorage.getItem('unplug-work') === 'month' ? 'month' : 'year';
let draft = null; // calendar waiting to be confirmed in settings

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const localToday = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); };

/* ---------- server ---------- */

class ApiError extends Error {
  constructor(code, params) { super(code); this.code = code; this.params = params; }
}

async function api(method, url, body) {
  let res;
  try {
    res = await fetch(url, { method, redirect: 'manual', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  } catch {
    throw new ApiError('err.network');
  }
  if (res.type === 'opaqueredirect') { // an access proxy wants a fresh login: only a real navigation can do that
    location.reload();
    return new Promise(() => {});
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    const code = data?.error ?? 'err.network';
    if (code === 'err.session') { forget(); renderLogin(); }
    throw new ApiError(code, data?.params);
  }
  return data;
}

function remember(next) {
  state = next;
  offline = false;
  localStorage.setItem(CACHE, JSON.stringify(state));
  setLanguage(state.settings.language);
}
function forget() {
  state = null;
  localStorage.removeItem(CACHE);
}

/** Send a change and redraw. Returns false (after telling the user) when it fails. */
async function change(method, url, body, message = t('saved')) {
  try {
    remember((await api(method, url, body)).state);
    if (message) toast(message);
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

let toastTimer;
function toast(message, bad = false) {
  const el = $('#toast');
  el.textContent = message;
  el.className = bad ? 'show bad' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, bad ? 5000 : 1800);
}
function describe(err) {
  if (err instanceof ApiError || err instanceof ValidationError) return t(err.code, err.params ?? {});
  console.error(err);
  return t('err.server');
}
const report = (err) => toast(describe(err), true);

/* ---------- routes: #/2027-08, #/year/2027, #/settings/2027 ---------- */

const monthHash = (year, month) => `#/${iso(year, month, 1).slice(0, 7)}`;
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

function route() {
  if (!state) return;
  const today = localToday();
  const [, a = '', b = ''] = location.hash.split('/');
  const named = ['year', 'settings'].includes(a);
  const moved = view.name !== a;
  if (named) {
    edit = null;
    const year = /^\d{4}$/.test(b) ? +b : view.year || yearOf(today);
    if (view.name !== a || view.year !== year) draft = null;
    view = { name: a, year, month: view.year === year && view.month ? view.month : (year === yearOf(today) ? +today.slice(5, 7) : 1) };
  } else {
    const valid = isDate(`${a}-01`);
    view = { name: 'month', year: valid ? +a.slice(0, 4) : yearOf(today), month: valid ? +a.slice(5, 7) : +today.slice(5, 7) };
  }
  render();
  if (named && moved) scrollTo(0, 0); // changing the year keeps your place
}

function render() {
  ({ month: renderMonth, year: renderYear, settings: renderSettings })[view.name]();
}

/* ---------- shared pieces ---------- */

const gear = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="M10 2h4l.6 2.9 1.700.7L18.800 4l2.800 2.800-1.600 2.500.7 1.700 2.900.6v4l-2.900.6-.7 1.700 1.600 2.500-2.800 2.800-2.500-1.600-1.700.7L14 25h-4l-.6-2.900-1.700-.7-2.500 1.600-2.800-2.800L4 17.700l-.7-1.700L.4 15.400v-4l2.900-.6L4 9.100 2.400 6.600l2.800-2.800 2.500 1.600 1.700-.7zM12 9.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" transform="translate(0 -1.500)"/></svg>';
const cross = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="3.5"/></svg>';
/** A calendar sheet with today's number on it, as calendar apps do: back to the current month. */
function todayButton() {
  const today = localToday();
  return `<button class="tag" data-go="${monthHash(yearOf(today), +today.slice(5, 7))}" aria-label="${t('goToday')}" title="${t('goToday')}"><svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 1v4M17 1v4M2.5 4h19v18h-19z" fill="none" stroke="currentColor" stroke-width="2"/><text x="12" y="18" font-size="11.5" text-anchor="middle">${+today.slice(8)}</text></svg></button>`;
}
const arrow = (d) => `<svg viewBox="0 0 14 16" aria-hidden="true"><path d="${d < 0 ? 'M13 1v14L1 8z' : 'M1 1v14l12-7z'}"/></svg>`;
const nav = (title, attrs = '', extra = '') => `<div class="nav ${extra && 'top'}">
  <button class="tag" data-step="-1" aria-label="${t('prev')}">${arrow(-1)}</button>
  ${attrs ? `<button class="tag" ${attrs}>${esc(title)}</button>` : `<h1 class="tag">${esc(title)}</h1>`}
  <button class="tag" data-step="1" aria-label="${t('following')}">${arrow(1)}</button>${extra}</div>`;
const corner = (year) => `${todayButton()}<button class="tag" data-go="#/settings/${year}" aria-label="${t('settings')}" title="${t('settings')}" ${edit ? 'disabled' : ''}>${gear}</button>`;
const lcd = (title, a, b, cls = '') => `<div class="unit"><div class="lcd ${cls}" aria-live="polite"><p>${esc(title)}</p>
  ${a ? `<dl>${[a, b].map(([value, label]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>` : ''}</div></div>`;
const offlineTag = () => (offline ? `<div class="tags"><p class="tag warn">${t('offline')}</p></div>` : '');
const dock = (html) => `<div class="dock"><div class="unit">${html}</div></div>`;
const coveredDays = (list) => new Set(list.flatMap((p) => p.naturalDates));

/* ---------- month ---------- */

function pending() {
  const add = [];
  const remove = [];
  for (const [date, off] of edit?.changes ?? []) (off ? add : remove).push(date);
  return { add, remove };
}

function renderMonth() {
  const { year, month } = view;
  const today = localToday();
  const { add, remove } = pending();
  const shown = edit ? applyDaysOff(state, add, remove) : state;
  const cal = createCalendar(shown);
  const list = periods(shown, cal);
  const first = iso(year, month, 1);
  const last = iso(year, month, daysInMonth(year, month));
  const work = workScope === 'year' ? workload(cal, `${year}-01-01`, `${year}-12-31`, workRest) : workload(cal, first, last, workRest);
  work.scope = workScope;
  work.restDays = workRest;
  work.label = t(workScope === 'year' ? 'workYear' : 'workMonth', { ...work, year });
  const focused = document.activeElement?.closest?.('[data-date]')?.dataset.date;
  const focusedWork = ['work', 'work-rest'].find((id) => document.activeElement?.id === id);

  app.innerHTML = `${nav(monthTitle(year, month), `data-go="#/year/${year}"`, corner(year))}
    ${edit ? editLcd(shown, add, remove) : balanceLcd(state, year)}
    ${offlineTag()}
    <div id="rack" class="${edit ? 'editing' : ''}">${monthSvg({ year, month, cal, today, loose: new Set(add), covered: coveredDays(list), work })}</div>
    ${edit ? editTags(shown, cal, add, remove) : monthTags(list, cal, today, first, last)}
    ${edit ? editDock(add, remove) : ''}`;
  if (focused) $(`[data-date="${focused}"]`)?.focus({ preventScroll: true });
  if (focusedWork) $(`#${focusedWork}`).focus({ preventScroll: true });
}

function balanceLcd(source, year) {
  const { left } = balance(source, year);
  return lcd(t('left', { year }), [left.natural, t('natural', left.natural)], [left.working, t('working', left.working)]);
}

/** What the pending changes cost, over every year they touch. */
function editLcd(next, add, remove) {
  if (!add.length && !remove.length) return balanceLcd(state, view.year);
  const total = (source) => {
    const sum = { natural: 0, working: 0 };
    const years = new Set([...source.daysOff, ...add, ...remove].map(yearOf));
    years.forEach((y) => { const { used } = balance(source, y); sum.natural += used.natural; sum.working += used.working; });
    return sum;
  };
  const [before, after] = [total(state), total(next)];
  let natural = after.natural - before.natural;
  let working = after.working - before.working;
  const back = natural <= 0 && working <= 0;
  if (back) { natural = -natural; working = -working; }
  const only = add.length + remove.length === 1 ? ` · ${lcdDate([...add, ...remove][0])}` : '';
  return lcd(t(back ? 'recovers' : 'spends') + only, [natural, t('natural', natural)], [working, t('working', working)]);
}

function editTags(next, cal, add, remove) {
  if (!add.length && !remove.length) return `<p class="hint">${t('hint')}</p>`;
  const run = edit.last && streak(cal, edit.last);
  const { left } = balance(next, edit.last ? yearOf(edit.last) : view.year);
  const over = left.natural < 0 || left.working < 0;
  return `<div class="tags">
    ${run ? `<p class="tag off">${t('streak', { length: run.length, from: shortDate(run.start), to: shortDate(run.end) })}</p>` : ''}
    <p class="tag ${over ? 'warn' : ''}">${t(over ? 'over' : 'after', left)}</p></div>
    <p class="hint">${t('hint')}</p>`;
}

function editDock(add, remove) {
  const n = add.length + remove.length;
  const label = !n ? t('saveChanges') : !remove.length ? t('unplugN', add.length) : !add.length ? t('plugN', remove.length) : t('saveChanges');
  return dock(`<button class="secondary" id="cancel">${t('cancel')}</button><button class="primary" id="confirm" ${n ? '' : 'disabled'}>${label}</button>`);
}

function monthTags(list, cal, today, first, last) {
  const here = list.filter((p) => p.start <= last && p.end >= first);
  const next = list.find((p) => p.days.at(-1) >= today);
  let status = t('noNext');
  if (cal.isOff(today)) status = t('offToday');
  else if (next) status = t('next', diffDays(today, next.days.find((d) => d >= today)));
  return `<div class="tags">
    ${here.map((p) => `<button class="tag off" data-period="${p.id}">${p.days.length === 1 && p.start === p.end ? shortDate(p.start) : `${shortDate(p.start)} – ${shortDate(p.end)}`}: ${t('cost', p)}${p.override ? ` (${t('period.corrected')})` : ''}</button>`).join('')}
    ${state.years[view.year] ? '' : `<button class="tag warn" data-go="#/settings/${view.year}">${t('noCalendar', { year: view.year })}</button>`}
    <p class="tag">${status}</p></div>
    <ul class="legend"><li>${t('legend.off')}</li><li class="holiday">${t('legend.holiday')}</li><li class="rest">${t('legend.rest')}</li></ul>
    ${next || offline ? '' : `<p class="hint">${t('hint')}</p>`}`;
}

function setDays(dates, off) {
  edit ??= { changes: new Map(), last: null };
  const saved = new Set(state.daysOff);
  const cal = createCalendar(state);
  for (const date of dates) {
    if (!cal.isWorkday(date)) continue;
    if (saved.has(date) === off) edit.changes.delete(date);
    else edit.changes.set(date, off);
    edit.last = date;
  }
}
const isOffNow = (date) => edit?.changes.get(date) ?? state.daysOff.includes(date);

/* Tap a port to flip it; slide over several to give them all the same state. The first change
   opens the confirmation bar, and undoing every change closes it again. */
let drag = null; // { from, to, off, base, active }
let settledAt = 0;
const dateAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#rack [data-date]')?.dataset.date;

function dragTo(date) {
  drag.active = true;
  drag.to = date;
  edit = { changes: new Map(drag.base), last: null };
  setDays(date < drag.from ? range(date, drag.from).reverse() : range(drag.from, date), drag.off);
  renderMonth();
}
function settle() {
  if (edit?.changes.size) return;
  edit = null;
  settledAt = performance.now();
  renderMonth();
}

app.addEventListener('pointerdown', (e) => {
  if (offline || !e.isPrimary || e.button !== 0) return;
  const date = dateAt(e);
  if (!date || !createCalendar(state).isWorkday(date)) return;
  drag = { from: date, to: date, off: !isOffNow(date), base: new Map(edit?.changes), active: false };
  if (edit) dragTo(date); // otherwise wait: this may be the start of a scroll
});
addEventListener('pointermove', (e) => {
  if (!drag) return;
  const date = dateAt(e);
  if (date && date !== drag.to) dragTo(date);
});
for (const type of ['pointerup', 'pointercancel']) {
  addEventListener(type, () => {
    if (drag?.active) settle();
    drag = null;
  });
}

function togglePort(date) {
  if (offline || !createCalendar(state).isWorkday(date)) return;
  setDays([date], !isOffNow(date));
  if (edit.changes.size) renderMonth();
  else settle();
}
function toggleWork() {
  workScope = workScope === 'year' ? 'month' : 'year';
  localStorage.setItem('unplug-work', workScope);
  renderMonth();
}

function toggleWorkRest() {
  workRest = !workRest;
  localStorage.setItem('unplug-work-rest', workRest ? '1' : '0');
  renderMonth();
}

async function confirmEdit() {
  const button = $('#confirm');
  button.disabled = true;
  if (await change('PUT', '/api/days-off', pending())) {
    edit = null;
    renderMonth();
  } else button.disabled = false;
}

function openPeriod(id) {
  const p = periods(state).find((x) => x.id === id);
  if (!p) return;
  dialog.innerHTML = `<form method="dialog" id="period"><h2>${t('period.title')}</h2>
    <p>${longDate(p.days[0])}${p.days.length > 1 ? ` – ${longDate(p.days.at(-1))}` : ''}</p><p>${t('period.help', p.computed)}</p>
    <div class="two"><label>${t('period.natural')}<input name="natural" type="number" inputmode="numeric" min="0" max="366" required value="${p.natural}"></label>
    <label>${t('period.working')}<input name="working" type="number" inputmode="numeric" min="0" max="366" required value="${p.working}"></label></div>
    <button class="btn amber" value="save">${t('save')}</button>
    ${p.override ? `<button class="btn plain" value="reset" formnovalidate>${t('period.reset')}</button>` : ''}
    <button class="btn plain" value="cancel" formnovalidate>${t('cancel')}</button></form>`;
  dialog.returnValue = '';
  dialog.showModal();
  dialog.onclose = async () => {
    const form = $('#period');
    if (!['save', 'reset'].includes(dialog.returnValue)) return;
    const typed = { natural: +form.natural.value, working: +form.working.value };
    const same = typed.natural === p.computed.natural && typed.working === p.computed.working;
    const value = dialog.returnValue === 'reset' || same ? null : typed;
    if (await change('PUT', '/api/override', { id, value })) render();
  };
}

/* ---------- year ---------- */

function renderYear() {
  const { year } = view;
  const cal = createCalendar(state);
  const p = workload(cal, `${year}-01-01`, `${year}-12-31`, true);
  app.innerHTML = `${nav(String(year), '', corner(year))}${lcd(t('yearTitle', { year }), [p.plugged, t('plugged')], [p.total - p.plugged, t('unplugged')], 'wide')}
    ${offlineTag()}
    <div>${yearSvg({ year, cal, today: localToday(), covered: coveredDays(periods(state, cal)) })}</div>`;
}

/* ---------- settings ---------- */

const option = (value, label, selected) => `<option value="${value}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`;
const number = (name, label, value, extra = '') => `<label>${label}<input name="${name}" type="number" inputmode="numeric" min="0" max="366" value="${value ?? ''}" ${extra}></label>`;
const holidayRow = (h, action = '') => `<li><span>${listDate(h.date)}</span><span>${esc(h.name || t('legend.holiday'))}<small>${t(`scope.${h.scope}`)}</small></span>${action}</li>`;

function renderSettings() {
  const { year } = view;
  const s = state.settings;
  const calendar = state.years[year] ?? { name: '', allowance: null, holidays: [] };
  const place = $('#place')?.value ?? calendar.name;
  const pasted = $('#source')?.value ?? '';
  app.innerHTML = `<div class="nav top settings"><h1 class="tag">${t('settings')}</h1>${todayButton()}<button class="tag" data-go="${monthHash(year, view.month)}" aria-label="${t('backMonth')}" title="${t('backMonth')}">${cross}</button></div>${offlineTag()}<fieldset ${offline ? 'disabled' : ''}>
  <section class="card"><h2>${t('set.language')}</h2>
    <label><span class="visually-hidden">${t('set.language')}</span><select id="language">${option('', t('set.auto'), s.language ?? '')}${option('en', 'English', s.language)}${option('es', 'Español', s.language)}</select></label></section>

  <form class="card" id="counting"><h2>${t('set.counting')}</h2><p>${t('set.countingHelp')}</p>
    <fieldset>${COUNTING_MODES.toSorted((a, b) => (b === 'fullWeeks') - (a === 'fullWeeks')).map((m) => `<label class="radio"><input type="radio" name="counting" value="${m}" ${m === s.counting ? 'checked' : ''}><span>${t(`count.${m}`)}<small>${t(`count.${m}.help`)}</small></span></label>`).join('')}</fieldset>
    <h3>${t('set.allowance')}</h3><div class="two">${number('natural', t('period.natural'), s.allowance.natural, 'required')}${number('working', t('period.working'), s.allowance.working, 'required')}</div>
    <h3 id="ww">${t('set.workWeek')}</h3><fieldset class="week" aria-labelledby="ww">${weekLetters().map((l, i) => `<label>${l}<input type="checkbox" name="workWeek" value="${i + 1}" ${s.workWeek.includes(i + 1) ? 'checked' : ''}></label>`).join('')}</fieldset>
    <button class="btn">${t('save')}</button></form>

  <h2 class="divider">${t('set.byYear')}</h2>${nav(String(year))}
  <section class="card" id="import"><h2>${t('set.import')}</h2><p>${t('set.importHelp')}</p>
    <label>${t('set.place')}<input id="place" maxlength="80" value="${esc(place)}"></label><button class="btn" id="prompt">${t('set.copyPrompt')}</button>
    <label>${t('set.paste')}<textarea id="source" spellcheck="false" autocapitalize="off">${esc(pasted)}</textarea></label>
    <div class="two"><button class="btn plain" id="file">${t('set.file')}</button><button class="btn" id="check">${t('set.check')}</button></div>
    ${draft?.error ? `<p class="error" role="alert">${esc(draft.error)}</p>` : ''}
    ${draft?.calendar ? `<p role="status">${t('set.preview', { count: t('set.holidays', draft.calendar.holidays.length), year: draft.calendar.year })}</p>
      <ul class="holidays preview">${draft.calendar.holidays.map((h) => holidayRow(h)).join('')}</ul><button class="btn amber" id="accept">${t('set.confirmImport', { year: draft.calendar.year })}</button>` : ''}</section>

  <section class="card"><h2>${t('set.holidaysOf', { year })}</h2>
    ${calendar.holidays.length ? `<p>${esc([calendar.name, t('set.holidays', calendar.holidays.length)].filter(Boolean).join(': '))}</p>
    <ul class="holidays">${calendar.holidays.map((h) => holidayRow(h, `<button data-remove="${h.date}" aria-label="${esc(t('remove', { name: h.name || h.date }))}">×</button>`)).join('')}</ul>` : `<p>${t('set.noHolidays', { year })}</p>`}
    <details><summary>${t('set.addByHand')}</summary><form id="holiday"><fieldset><label>${t('set.holidayName')}<input name="name" maxlength="80" required></label>
      <div class="two"><label>${t('set.date')}<input name="date" type="date" required min="${year}-01-01" max="${year}-12-31" value="${year}-01-01"></label>
      <label>${t('set.scope')}<select name="scope">${SCOPES.map((x) => option(x, t(`scope.${x}`), 'local')).join('')}</select></label></div>
      <button class="btn">${t('set.addHoliday')}</button></fieldset></form></details>
    ${calendar.holidays.length ? `<button class="btn plain" id="export">${t('set.exportCalendar')}</button>` : ''}</section>

  <section class="card"><h2>${t('set.yearAllowance', { year })}</h2><p>${t('set.yearAllowanceHelp', { ...s.allowance, year })}</p>
    <details ${calendar.allowance ? 'open' : ''}><summary>${t('set.yearAllowanceOpen', { year })}</summary><form id="calendar"><fieldset>
      <div class="two">${number('natural', t('period.natural'), calendar.allowance?.natural, `placeholder="${s.allowance.natural}"`)}${number('working', t('period.working'), calendar.allowance?.working, `placeholder="${s.allowance.working}"`)}</div>
      <small>${t('set.yearAllowanceEmpty')}</small><button class="btn">${t('save')}</button></fieldset></form></details></section>

  <section class="card"><h2>${t('set.backup')}</h2><p>${t('set.backupHelp')}</p>
    <div class="two"><button class="btn" id="backup">${t('set.download')}</button><button class="btn plain" id="restore">${t('set.restore')}</button></div></section>
  <section class="card"><button class="btn plain" id="logout">${t('logout')}</button></section></fieldset>`;
}

const currentCalendar = () => ({ year: view.year, name: '', allowance: null, holidays: [], ...state.years[view.year] });

const forms = {
  async counting(form) {
    const data = new FormData(form);
    const settings = {
      ...state.settings, counting: data.get('counting'), workWeek: data.getAll('workWeek').map(Number),
      allowance: { natural: Number(data.get('natural')), working: Number(data.get('working')) },
    };
    return change('PUT', '/api/settings', settings);
  },
  async calendar(form) {
    const [natural, working] = [form.elements.natural.value, form.elements.working.value];
    if ((natural === '') !== (working === '')) { toast(t('err.allowance'), true); return false; }
    const allowance = natural === '' ? null : { natural: +natural, working: +working };
    return change('PUT', '/api/calendar', { ...currentCalendar(), allowance });
  },
  async holiday(form) {
    const { date, name, scope } = Object.fromEntries(new FormData(form));
    const calendar = currentCalendar();
    return change('PUT', '/api/calendar', { ...calendar, holidays: [...calendar.holidays.filter((h) => h.date !== date), { date, name, scope }] });
  },
};

function check(source) {
  try { draft = { calendar: parseCalendarFile(source) }; } catch (err) { draft = { error: describe(err) }; }
  renderSettings();
  $('#import .error, #import [role=status]')?.scrollIntoView({ block: 'center' });
}

function pickFile(accept, use) {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept });
  input.onchange = async () => { if (input.files[0]) use(await input.files[0].text()); };
  input.click();
}
function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function copy(content) {
  try {
    await navigator.clipboard.writeText(content);
  } catch { // plain HTTP on the LAN has no clipboard API
    const area = Object.assign(document.createElement('textarea'), { value: content, className: 'visually-hidden' });
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  toast(t('copied'));
}

const buttons = {
  cancel() { edit = null; renderMonth(); },
  confirm: confirmEdit,
  work: toggleWork,
  'work-rest': toggleWorkRest,
  prompt: () => copy(t('prompt', { place: $('#place').value.trim() || '…', year: view.year })),
  file: () => pickFile('.json,.csv,.txt,application/json,text/csv', (content) => { $('#source').value = content; check(content); }),
  check: () => check($('#source').value),
  async accept() {
    const { year } = draft.calendar;
    const calendar = { ...draft.calendar, allowance: draft.calendar.allowance ?? state.years[year]?.allowance ?? null };
    if (!(await change('PUT', '/api/calendar', calendar))) return;
    draft = null;
    $('#source').value = '';
    if (year === view.year) renderSettings(); else go(`#/settings/${year}`);
  },
  export() {
    const { name, allowance, holidays } = currentCalendar();
    download(`calendar-${view.year}.json`, { format: CALENDAR_FORMAT, year: view.year, name, ...(allowance ? { allowance } : {}), holidays });
  },
  async backup() { try { download(`unplug-backup-${localToday()}.json`, await api('GET', '/api/backup')); } catch (err) { report(err); } },
  restore: () => pickFile('.json,application/json', async (content) => {
    let data;
    try { data = JSON.parse(content); } catch { return toast(t('err.backup'), true); }
    if (data?.format !== BACKUP_FORMAT) return toast(t('err.backup'), true);
    if (confirm(t('set.restoreConfirm')) && await change('PUT', '/api/backup', data)) renderSettings();
  }),
  async logout() { try { await api('POST', '/api/logout', {}); forget(); renderLogin(); } catch (err) { report(err); } },
};

/* ---------- login ---------- */

function renderLogin(error = '') {
  edit = null;
  app.innerHTML = `<form class="login" id="login"><div class="unit"><div class="lcd"><p>${t('login.title')}</p></div></div>
    <div class="unit"><label>${t('login.password')}<input name="password" type="password" autocomplete="current-password" required></label>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}<button class="primary">${t('login.enter')}</button></div></form>`;
  $('input', app).focus();
}

/* ---------- events ---------- */

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-date], [data-month], [data-go], [data-step], [data-period], [data-remove], [id]');
  if (!el || el.disabled) return;
  const d = el.dataset;
  if (d.date) { // while editing, pointer events handle ports; ignore the click that follows them
    if (!edit && performance.now() - settledAt > 400) togglePort(d.date);
  } else if (d.month) go(monthHash(view.year, +d.month));
  else if (d.go) go(d.go);
  else if (d.period) openPeriod(d.period);
  else if (d.remove) {
    const calendar = currentCalendar();
    change('PUT', '/api/calendar', { ...calendar, holidays: calendar.holidays.filter((h) => h.date !== d.remove) }).then((ok) => ok && renderSettings());
  } else if (d.step) {
    if (view.name === 'month') {
      const m = view.year * 12 + view.month - 1 + +d.step;
      go(monthHash(Math.floor(m / 12), (m % 12) + 1));
    } else go(`#/${view.name}/${view.year + +d.step}`);
  } else if (Object.hasOwn(buttons, el.id)) { e.preventDefault(); buttons[el.id](); }
});

app.addEventListener('keydown', (e) => {
  const el = e.target.closest?.('svg [role=button], svg [role=switch]');
  if (!el || (e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault();
  if (el.dataset.date) togglePort(el.dataset.date);
  else if (el.dataset.month) go(monthHash(view.year, +el.dataset.month));
  else if (el.id === 'work') toggleWork();
  else if (el.id === 'work-rest') toggleWorkRest();
});

app.addEventListener('change', async (e) => {
  if (e.target.id !== 'language') return;
  if (await change('PUT', '/api/settings', { ...state.settings, language: e.target.value || null })) renderSettings();
});

app.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  if (form.id === 'login') {
    try {
      await api('POST', '/api/login', { password: form.password.value });
      await load();
    } catch (err) { renderLogin(describe(err)); }
  } else if (await forms[form.id]?.(form)) renderSettings();
});

addEventListener('hashchange', route);

/** Pick up changes made on another device, and move the "today" marker, when coming back to the app. */
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !state || edit || view.name === 'settings' || dialog.open) return;
  try { remember((await api('GET', '/api/state')).state); } catch (err) { offline ||= err.code === 'err.network'; }
  if (state && !edit) render();
});

async function load() {
  try {
    remember((await api('GET', '/api/state')).state);
  } catch (err) {
    if (err.code === 'err.session') return;
    const cached = localStorage.getItem(CACHE);
    if (!cached) return renderLogin(describe(err));
    state = JSON.parse(cached);
    offline = true;
    setLanguage(state.settings.language);
  }
  route();
}

setLanguage(null);
load();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
