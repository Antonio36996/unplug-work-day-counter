// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
import {
  BACKUP_FORMAT, CALENDAR_FORMAT, COUNTING_MODES, SCOPES,
  applyDays, balance, createCalendar, defaultState, iso, isDate, parseCalendarFile, periods, workload, range, streak, yearOf, daysInMonth,
} from './core.js';
import { listDate, longDate, monthTitle, setLanguage, shortDate, t, weekLetters } from './i18n.js';
import { android } from './android.js';
import { allowanceSvg, monthSvg, workSvg, yearMeterSvg, yearSvg } from './rack.js';
import { createSync } from './sync.js';
import { countdown, lookColors, widgetData } from './widgets.js';

const $ = (selector, root = document) => root.querySelector(selector);
const app = $('#app');
const dialog = $('#dialog');
const STORE = 'unplug-data';
const SOURCE = 'https://github.com/Antonio36996/unplug-work-day-counter'; // changed the code? Link yours too: see NOTICE.md
const { unplugLook } = globalThis; // theme.js

let state = null;
let view = { name: 'month', year: 0, month: 0 };
let edit = null; // { changes: Map<date, boolean off>, last: date }
let workRest = localStorage.getItem('unplug-work-rest') === '1';
let workScope = localStorage.getItem('unplug-work') === 'month' ? 'month' : 'year';
let draft = null; // calendar waiting to be confirmed in settings

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const localToday = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); };

/* ---------- data: this device first, then the server ---------- */

class ApiError extends Error {
  constructor(code, params) { super(code); this.code = code; this.params = params; }
}

async function api(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method, redirect: 'manual', signal: AbortSignal.timeout?.(15000),
      headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError('err.network');
  }
  if (res.type === 'opaqueredirect') { // an access proxy wants a fresh login: only a real navigation can do that
    location.reload();
    return new Promise(() => {});
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new ApiError(data?.error ?? 'err.network', data?.params);
  return data;
}

const browserStorage = {
  load: () => JSON.parse(localStorage.getItem(STORE)),
  save: (data) => { if (data) localStorage.setItem(STORE, JSON.stringify(data)); else localStorage.removeItem(STORE); },
};

const sync = createSync({
  storage: android ?? browserStorage,
  send: (body) => (android ? android.sync(body) : api('POST', '/api/sync', body)),
  hasServer: () => !android || Boolean(android.server()),
  onChange: refresh,
  onReject: ([first]) => toast(t(first.error, first.params ?? {}), true),
});

/** Make a change on this device; the server hears about it when it can. Returns false when it makes no sense. */
function change(op, message = t('saved')) {
  try {
    sync.apply(op);
  } catch (err) {
    report(err);
    return false;
  }
  show(sync.state);
  if (message) toast(message);
  return true;
}
let widgetTimer;
function show(next) {
  state = next;
  setLanguage(state.settings.language);
  if (!android) return;
  clearTimeout(widgetTimer);
  widgetTimer = setTimeout(() => android.widgets({ ...widgetData(state, localToday()), looks: lookColors() }), 300); // after drawing
}

/** Something arrived from the server, or the connection changed. */
let refreshing;
function refresh() {
  clearTimeout(refreshing);
  if ($('#login')) return;
  if (!android && sync.problem === 'err.session') {
    if (!sync.pending) sync.reset(null); // changes still waiting are sent after signing in
    state = null;
    return renderLogin();
  }
  if (!state) return;
  if (swipe || drag || landing || dialog.open) { refreshing = setTimeout(refresh, 250); return; }
  const changed = JSON.stringify(sync.state) !== JSON.stringify(state);
  show(sync.state);
  if (changed && view.name !== 'settings') render(); // never wipe a form that is being filled in
  if ($('#note')) $('#note').innerHTML = note();
  if ($('#server-status')) $('#server-status').textContent = serverStatus();
}

let toastTimer;
function toast(message, bad = false, ms = bad ? 5000 : 1800) {
  const el = $('#toast');
  el.textContent = message;
  el.className = bad ? 'show bad' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, ms);
}
function describe(err) {
  if (err.code?.startsWith?.('err.')) return t(err.code, err.params ?? {});
  console.error(err);
  return t('err.server');
}
const report = (err) => toast(describe(err), true);

/* ---------- routes: #/2027-08, #/year/2027, #/settings/2027 ---------- */

const monthHash = (year, month) => `#/${iso(year, month, 1).slice(0, 7)}`;
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

/** The month to go back to from a year: the one you came from, this one, or January. */
function monthIn(year) {
  const today = localToday();
  if (view.year === year && view.month) return view.month;
  return year === yearOf(today) ? +today.slice(5, 7) : 1;
}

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
    view = { name: a, year, month: monthIn(year) };
  } else {
    const valid = isDate(`${a}-01`);
    view = { name: 'month', year: valid ? +a.slice(0, 4) : yearOf(today), month: valid ? +a.slice(5, 7) : +today.slice(5, 7) };
  }
  render();
  if (named && moved) scrollTo(0, 0); // changing the year keeps your place
}

/** @param {Element} [ready] the month or year already drawn by a slide */
function render(ready) {
  ({ month: renderMonth, year: renderYear, settings: () => renderSettings() })[view.name](ready);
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
const legend = () => `<ul class="legend"><li class="off">${t('legend.off')}</li><li class="holiday">${t('legend.holiday')}</li><li class="rest">${t('legend.rest')}</li></ul>`;
/** Only speaks up when the server is out of reach, or refuses to talk to us. */
function note() {
  if (sync.problem) return `<button class="tag warn" ${android ? `data-go="#/settings/${view.year}"` : ''}>${esc(t(sync.problem))}</button>`;
  return sync.online === false ? `<p class="tag warn">${t('offline', sync.pending)}</p>` : '';
}
const noteBox = () => `<div class="tags" id="note" role="status">${note()}</div>`;
const dock = (html) => `<div class="dock-room"></div><div class="dock"><div class="unit">${html}</div></div>`;
const coveredDays = (list) => new Set(list.flatMap((p) => p.naturalDates));

/* ---------- month ---------- */

function pending() {
  const add = [];
  const remove = [];
  for (const [date, off] of edit?.changes ?? []) (off ? add : remove).push(date);
  return { add, remove };
}

/** The part that slides: one month's sockets and cables. */
function monthPane(year, month) {
  const { add, remove } = pending();
  const shown = edit ? applyDays(state, add, remove) : state;
  const cal = createCalendar(shown);
  return `<div class="rack ${edit ? 'editing' : ''}">${monthSvg({ year, month, cal, today: localToday(), loose: new Set(add), covered: coveredDays(periods(shown, cal)) })}</div>`;
}

/** What stays put under the sockets: the WORK unit and the notes about the month. */
function monthFoot(year, month) {
  const { add, remove } = pending();
  const shown = edit ? applyDays(state, add, remove) : state;
  const cal = createCalendar(shown);
  const first = iso(year, month, 1);
  const last = iso(year, month, daysInMonth(year, month));
  const work = workScope === 'year' ? workload(cal, `${year}-01-01`, `${year}-12-31`, workRest) : workload(cal, first, last, workRest);
  const label = t(workScope === 'year' ? 'workYear' : 'workMonth', { ...work, year });
  return `${workSvg({ ...work, label, scope: workScope, restDays: workRest, month })}
    ${edit ? editTags(shown, cal, add, remove) : monthTags(periods(shown, cal), first, last, year)}`;
}

function renderMonth(ready) {
  const { year, month } = view;
  const { add, remove } = pending();
  const focused = document.activeElement?.closest?.('[data-date]')?.dataset.date;
  const focusedWork = ['work', 'work-rest'].find((id) => document.activeElement?.id === id);

  app.innerHTML = `${nav(monthTitle(year, month), `data-go="#/year/${year}"`, corner(year))}
    ${meter(edit ? applyDays(state, add, remove) : state, add, remove)}
    ${noteBox()}
    <div id="stage"><div id="track"><div>${ready ? '' : monthPane(year, month)}</div></div></div>
    <div id="foot">${monthFoot(year, month)}</div>
    ${edit ? editDock(add, remove) : ''}`;
  if (ready) $('#track > div').append(...ready.childNodes);
  if (focused) $(`[data-date="${focused}"]`)?.focus({ preventScroll: true });
  if (focusedWork) $(`#${focusedWork}`).focus({ preventScroll: true });
  warm(edit ? [] : undefined);
}

/** Days left this year and, while editing, what the pending changes cost. */
function meter(next, add, remove) {
  const { year } = view;
  const { left, allowance } = balance(next, year);
  const before = balance(state, year).left.natural;
  const cost = add.length || remove.length ? pendingCost(next, add, remove) : null;
  const free = cost && !cost.natural && !cost.working;
  const note = free ? t('free') : cost ? t(cost.back ? 'recovers' : 'spends', cost) : countdown(state, localToday());
  return `<div class="meter" aria-live="polite"><p class="visually-hidden">${t('left', { ...left, year })}. ${note}</p>
    ${allowanceSvg({ max: allowance.natural, left, before, title: t(cost ? 'meter' : 'meterYear', { year }), note, accent: cost && !cost.back })}</div>`;
}

/** What the pending changes cost, over every year they touch. */
function pendingCost(next, add, remove) {
  const total = (source) => {
    const sum = { natural: 0, working: 0 };
    const years = new Set([...source.daysOff, ...add, ...remove].map(yearOf));
    years.forEach((y) => { const { used } = balance(source, y); sum.natural += used.natural; sum.working += used.working; });
    return sum;
  };
  const [before, after] = [total(state), total(next)];
  const natural = after.natural - before.natural;
  const working = after.working - before.working;
  const back = natural <= 0 && working <= 0;
  return back ? { back, natural: -natural, working: -working } : { back, natural, working };
}

function editTags(next, cal, add, remove) {
  if (!add.length && !remove.length) return `<p class="hint">${t('hintEdit')}</p>`;
  const run = edit.last && streak(cal, edit.last);
  const { left } = balance(next, edit.last ? yearOf(edit.last) : view.year);
  const over = left.natural < 0 || left.working < 0;
  return `<div class="tags">
    ${run ? `<p class="tag off">${t('streak', { length: run.length, from: shortDate(run.start), to: shortDate(run.end) })}</p>` : ''}
    ${over ? `<p class="tag warn">${t('over', left)}</p>` : ''}</div>
    <p class="hint">${t('hintEdit')}</p>`;
}

function editDock(add, remove) {
  const n = add.length + remove.length;
  const label = !n ? t('saveChanges') : !remove.length ? t('unplugN', add.length) : !add.length ? t('plugN', remove.length) : t('saveChanges');
  return dock(`<button class="secondary" id="cancel">${t('cancel')}</button><button class="primary" id="confirm" ${n ? '' : 'disabled'}>${label}</button>`);
}

function monthTags(list, first, last, year) {
  const here = list.filter((p) => p.start <= last && p.end >= first);
  const tags = `${here.map((p) => `<button class="tag off" data-period="${p.id}">${p.days.length === 1 && p.start === p.end ? shortDate(p.start) : `${shortDate(p.start)} – ${shortDate(p.end)}`}: ${t('cost', p)}${p.override ? ` (${t('period.corrected')})` : ''}</button>`).join('')}
    ${state.years[year] ? '' : `<button class="tag warn" data-go="#/settings/${year}">${t('noCalendar', { year })}</button>`}`.trim();
  return `${tags && `<div class="tags">${tags}</div>`}
    ${legend()}
    ${list.length ? '' : `<p class="hint">${t('hint')}</p>`}`;
}

function setDays(dates, off) {
  if (!edit) edit = { changes: new Map(), last: null };
  const cal = createCalendar(state);
  for (const date of dates) {
    // a slide that starts on a working day leaves weekends and holidays alone, and the other way round
    if (cal.isWorkday(date) !== cal.isWorkday(dates[0])) continue;
    if (cal.isPlugged(date) !== off) edit.changes.delete(date);
    else edit.changes.set(date, off);
    edit.last = date;
  }
}
const isOffNow = (date) => edit?.changes.get(date) ?? !createCalendar(state).isPlugged(date);

/* ---------- gestures ---------- */

/* Nothing marked yet: sliding sideways moves the month, or the year, with the finger and the next one
   peeks in. Letting go past a third of the way, or with a flick, changes it; otherwise it springs back. */
const GAP = 10; // between two panes, in px
const SLIDE_MS = 260;
let swipe = null; // { id, x, y, dx, width, active, side, speed, at }
let landing = null; // finishes the slide in progress at once
let swallowClick = false; // the click a mouse sends after dragging
/** The view before (-1) or after (1) the current one, or the current one itself (0). */
function viewAt(side) {
  if (view.name === 'year') return { name: 'year', year: view.year + side, month: monthIn(view.year + side) };
  const m = view.year * 12 + view.month - 1 + side;
  return { name: 'month', year: Math.floor(m / 12), month: (m % 12) + 1 };
}
const hashOf = ({ name, year, month }) => (name === 'year' ? `#/year/${year}` : monthHash(year, month));
const paneOf = ({ name, year, month }) => (name === 'year' ? yearPane(year) : monthPane(year, month));
function showTitle({ name, year, month }) {
  const title = name === 'year' ? String(year) : monthTitle(year, month);
  const el = $('.nav > :nth-child(2)');
  if (el.textContent !== title) el.textContent = title;
}

/** Put the month or year before or after next to the current one, just out of sight. */
function peek(side) {
  const id = side < 0 ? 'peek-before' : 'peek-after';
  if ($(`#${id}`)) return;
  const pane = document.createElement('div');
  pane.id = id;
  pane.className = 'peek';
  pane.inert = true;
  pane.style.left = `calc(${side * 100}% + ${side * GAP}px)`;
  pane.innerHTML = paneOf(viewAt(side));
  $('#track').append(pane);
}
/** Drawing a pane takes a few frames, so have both neighbours ready before a finger asks for them. */
let warming;
function warm(sides = [-1, 1]) {
  clearTimeout(warming);
  if (!sides.length) return;
  warming = setTimeout(() => {
    if (edit || swipe?.active || landing || !$('#track')) return;
    peek(sides[0]);
    warm(sides.slice(1));
  }, 120);
}

function slideTo(side, ms = SLIDE_MS) {
  const track = $('#track');
  track.classList.add('sliding');
  const width = track.clientWidth + GAP;
  const target = viewAt(side);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
  showTitle(target);
  track.getBoundingClientRect(); // start the transition from where the finger left it
  track.style.transition = `transform ${ms}ms cubic-bezier(.2, .8, .3, 1)`;
  track.style.transform = `translateX(${-side * width}px)`;
  const timer = setTimeout(() => landing?.(), ms);
  landing = () => {
    clearTimeout(timer);
    landing = null;
    if (!track.isConnected) return; // something else was drawn meanwhile
    if (side) {
      history.pushState(null, '', hashOf(target));
      view = target;
      render($(side < 0 ? '#peek-before' : '#peek-after'));
    } else {
      track.removeAttribute('style');
      track.classList.remove('sliding');
      warm();
    }
  };
}

function moveSwipe(e) {
  let dx = e.clientX - swipe.x;
  if (!swipe.active) {
    if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(e.clientY - swipe.y)) return;
    swipe.active = true;
    $('#track').classList.add('sliding');
    swipe.x += Math.sign(dx) * 8; // no jump when it starts to move
    swipe.width = $('#track').clientWidth + GAP;
    dx = e.clientX - swipe.x;
  }
  const now = performance.now();
  if (now > swipe.at) swipe.speed = (dx - swipe.dx) / (now - swipe.at) * 0.7 + swipe.speed * 0.3;
  swipe.at = now;
  swipe.dx = Math.max(-swipe.width, Math.min(swipe.width, dx));
  const side = dx < 0 ? 1 : -1;
  if (dx && side !== swipe.side) peek(swipe.side = side);
  $('#track').style.transform = `translateX(${swipe.dx}px)`;
  showTitle(viewAt(Math.abs(swipe.dx) > swipe.width / 2 ? side : 0));
}

function endSwipe(cancelled) {
  const { active, dx, width, side, speed, at } = swipe;
  swipe = null;
  if (!active || !$('#track')) return;
  swallowClick = true;
  const flick = performance.now() - at < 80 ? speed : 0; // px per ms; a finger that stopped is no flick
  const turn = !cancelled && (Math.abs(flick) > 0.35 ? Math.sign(flick) === Math.sign(dx) : Math.abs(dx) > width / 3);
  slideTo(turn ? side : 0);
}

/* Tap a port to flip it. Once one is marked, slide over others to give them all the same state.
   The first change opens the confirmation bar, and undoing every change closes it again. */
let drag = null; // { from, to, off, base }
let settledAt = 0;
const dateAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#stage [data-date]')?.dataset.date;

function dragTo(date) {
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
  if (!e.isPrimary || e.button !== 0) return;
  swallowClick = false;
  landing?.();
  if (!e.target.closest('#stage, #foot')) return;
  if (!edit) {
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, active: false, side: 0, speed: 0, at: performance.now() };
    return;
  }
  const date = dateAt(e);
  if (!date || e.target.closest('[data-holiday]')) return; // that label tells its name
  drag = { from: date, to: date, off: !isOffNow(date), base: new Map(edit.changes) };
  dragTo(date);
});
addEventListener('pointermove', (e) => {
  if (swipe?.id === e.pointerId) moveSwipe(e);
  if (!drag) return;
  const date = dateAt(e);
  if (date && date !== drag.to) dragTo(date);
});
for (const type of ['pointerup', 'pointercancel']) {
  addEventListener(type, (e) => {
    if (swipe?.id === e.pointerId) endSwipe(type === 'pointercancel');
    if (drag) settle();
    drag = null;
  });
}
app.addEventListener('click', (e) => {
  if (swallowClick) e.stopImmediatePropagation();
  swallowClick = false;
}, true);

function togglePort(date) {
  setDays([date], !isOffNow(date));
  if (edit.changes.size) renderMonth();
  else settle();
}
/** Say which public holiday it is. */
function nameHoliday(date) {
  const h = createCalendar(state).holiday(date);
  document.activeElement?.blur(); // a focus ring here would look like one more kind of day
  toast(`${shortDate(date)}: ${h.name || t('legend.holiday')} (${t(`scope.${h.scope}`).toLowerCase()})`, false, 3200);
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

function confirmEdit() {
  const { add, remove } = pending();
  if (!change({ type: 'days', unplug: add, plug: remove })) return;
  edit = null;
  renderMonth();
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
  dialog.onclose = () => {
    const form = $('#period');
    if (!['save', 'reset'].includes(dialog.returnValue)) return;
    const typed = { natural: +form.natural.value, working: +form.working.value };
    const same = typed.natural === p.computed.natural && typed.working === p.computed.working;
    const value = dialog.returnValue === 'reset' || same ? null : typed;
    if (change({ type: 'override', period: id, value })) render();
  };
}

/* ---------- year ---------- */

/** The part that slides: the twelve panels. */
function yearPane(year) {
  const cal = createCalendar(state);
  return yearSvg({ year, cal, today: localToday(), covered: coveredDays(periods(state, cal)) });
}

function renderYear(ready) {
  const { year } = view;
  const cal = createCalendar(state);
  const months = Array.from({ length: 12 }, (_, i) => workload(cal, iso(year, i + 1, 1), iso(year, i + 1, daysInMonth(year, i + 1)), true));
  const plugged = months.reduce((n, m) => n + m.plugged, 0);
  app.innerHTML = `${nav(String(year), '', corner(year))}
    <div class="meter"><p class="visually-hidden">${year}. ${t('plugged')}: ${plugged}</p>${yearMeterSvg({ title: t('yearTitle', { year }), note: t('yearNote'), months })}</div>
    ${noteBox()}
    <div id="stage"><div id="track"><div>${ready ? '' : yearPane(year)}</div></div></div>
    <div id="foot">${legend()}</div>`;
  if (ready) $('#track > div').append(...ready.childNodes);
  warm();
}

/* ---------- settings ---------- */

const option = (value, label, selected) => `<option value="${value}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`;
const number = (name, label, value, extra = '') => `<label>${label}<input name="${name}" type="number" inputmode="numeric" min="0" max="366" value="${value ?? ''}" ${extra}></label>`;
const holidayRow = (h, action = '') => `<li><span>${listDate(h.date)}</span><span>${esc(h.name || t('legend.holiday'))}<small>${t(`scope.${h.scope}`)}</small></span>${action}</li>`;

/** What was typed in the settings and not saved. The forms of one year mean nothing in another. */
const formYear = { calendar: true, holiday: true };
let drawnYear;
function typed(saved) {
  const isTyped = (el) => (el.matches('[type=radio], [type=checkbox]') ? el.checked !== el.defaultChecked
    : el.tagName === 'SELECT' ? !el.selectedOptions[0]?.defaultSelected : el.value !== el.defaultValue);
  return [...app.querySelectorAll('form[id]')]
    .filter((form) => form !== saved && !(formYear[form.id] && drawnYear !== view.year))
    .flatMap((form) => [...form.elements].filter((el) => el.name && isTyped(el))
      .map(({ name, type, value, checked }) => ({ form: form.id, name, type, value, checked })));
}
function retype(fields) {
  for (const f of fields) {
    const box = f.type === 'radio' || f.type === 'checkbox';
    const el = [...($(`form#${f.form}`)?.elements ?? [])].find((x) => x.name === f.name && (!box || x.value === f.value));
    if (!el) continue;
    if (box) el.checked = f.checked; else el.value = f.value;
    const details = el.closest('details');
    if (details) details.open = true;
  }
}

/** `saved` is the form that has just been stored: only that one goes back to what is saved. */
function renderSettings(saved) {
  const { year } = view;
  const kept = typed(saved);
  drawnYear = year;
  const s = state.settings;
  const calendar = state.years[year] ?? { name: '', allowance: null, holidays: [] };
  const place = $('#place')?.value ?? calendar.name;
  const pasted = $('#source')?.value ?? '';
  app.innerHTML = `<div class="nav top settings"><h1 class="tag">${t('settings')}</h1>${todayButton()}<button class="tag" data-go="${monthHash(year, view.month)}" aria-label="${t('backMonth')}" title="${t('backMonth')}">${cross}</button></div>${noteBox()}<fieldset>
  <section class="card"><h2>${t('set.language')}</h2>
    <label><span class="visually-hidden">${t('set.language')}</span><select id="language">${option('', t('set.auto'), s.language ?? '')}${option('en', 'English', s.language)}${option('es', 'Español', s.language)}</select></label></section>

  <section class="card"><h2 id="look">${t('look')}</h2><p>${t('look.help')}</p>
    <fieldset class="look" aria-labelledby="look">${unplugLook.all.map((l) => `<label><input type="radio" name="look" value="${l}" ${l === unplugLook.choice ? 'checked' : ''}><span>${t(`look.${l}`)}</span></label>`).join('')}</fieldset></section>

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
  ${android ? serverCard() : `<section class="card" id="devices">${devicesCard()}</section>
  <section class="card"><button class="btn plain" id="logout">${t('logout')}</button></section>`}
  <p class="about">${t('about', { author: 'Antonio36996' })}<br><a href="${SOURCE}" target="_blank" rel="noopener">${t('about.source')}</a></p></fieldset>`;
  retype(kept);
  if (!android) loadDevices().catch(() => {}); // an ended session is noticed by the sync
}

const moment = (ms) => new Date(ms).toLocaleString(t('locale'), { dateStyle: 'short', timeStyle: 'short' });

/* Web only: the phones that sync with this server. */
let devices = null; // null while unknown
function devicesCard() {
  const { host } = location;
  const text = devices ? t(devices.length ? 'devices.help' : 'devices.none', { host }) : sync.online === false ? t('devices.offline') : '';
  return `<h2>${t('devices')}</h2><p>${esc(text)}</p>${devices?.length ? `<ul class="holidays devices">${devices.map((d) => `<li>
    <span>${esc(d.name)}<small>${t('server.synced', { time: moment(d.syncedAt) })}</small></span>
    <button data-device="${esc(d.id)}" aria-label="${esc(t('remove', { name: d.name }))}">×</button></li>`).join('')}</ul>` : ''}`;
}
async function loadDevices(request = api('GET', '/api/devices')) {
  try {
    ({ devices } = await request);
  } catch (err) {
    devices = null;
    if (err.code !== 'err.network') throw err;
  } finally {
    if ($('#devices')) $('#devices').innerHTML = devicesCard();
  }
}
function removeDevice(id) {
  const device = devices.find((d) => d.id === id);
  if (!device || !confirm(t('devices.removeConfirm', device))) return;
  loadDevices(api('DELETE', '/api/devices', { id })).then(() => devices && toast(t('devices.removed')), report);
}

/* Android only: the same data as a server of yours, if you have one. The secrets never reach this page. */
function serverStatus() {
  return [sync.syncedAt ? t('server.synced', { time: moment(sync.syncedAt) }) : t('server.never'), sync.pending && t('server.pending', sync.pending)].filter(Boolean).join(' ');
}
function serverCard() {
  const saved = android.server();
  const secret = (name, kept) => `<label>${t(`server.${name}`)}<input name="${name}" type="password" autocomplete="off" ${kept ? `placeholder="${t('server.kept')}"` : name === 'password' ? 'required' : ''}></label>`;
  return `<section class="card" id="server"><h2>${t('server')}</h2>
    ${saved ? `<p><b>${esc(t('server.to', { host: saved.url.replace(/^https?:\/\//, '') }))}</b><br><span id="server-status">${serverStatus()}</span></p>` : `<p>${t('server.help')}</p>`}
    <details ${sync.problem ? 'open' : ''}><summary>${t(saved ? 'server.change' : 'server.open')}</summary><form id="connect"><fieldset>
      <label>${t('server.url')}<input name="url" type="text" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" required placeholder="https://unplug.example.com" value="${esc(saved?.url ?? '')}"></label>
      ${secret('password', saved)}
      <h3>${t('server.access')}</h3><p>${t('server.accessHelp')}</p>
      <label>${t('server.clientId')}<input name="clientId" autocapitalize="off" autocomplete="off" spellcheck="false" value="${esc(saved?.clientId ?? '')}"></label>
      ${secret('clientSecret', saved?.clientId)}
      <p class="error" role="alert" hidden></p><button class="btn amber">${t('server.test')}</button></fieldset></form></details>
    ${saved ? `<button class="btn plain" id="forget">${t('server.forget')}</button>` : ''}</section>`;
}

const isEmpty = (s) => !s.daysOff.length && !s.daysOn.length && !Object.keys(s.years).length;

/** Nothing is stored until the server has answered and we know whose data to keep. */
async function connect(form) {
  const button = $('button', form);
  const error = $('.error', form);
  button.disabled = true;
  button.textContent = t('server.testing');
  error.hidden = true;
  try {
    const remote = await android.tryServer(Object.fromEntries(new FormData(form)));
    const sameServer = android.server()?.url === remote.url;
    const local = sync.state;
    let keepLocal = false;
    if (!sameServer && !isEmpty(local) && JSON.stringify(local) !== JSON.stringify(remote.state)) {
      const choice = isEmpty(remote.state) ? 'phone' : await askWhichData(local, remote.state);
      if (!choice) {
        android.dropServer();
        return false;
      }
      keepLocal = choice === 'phone';
    }
    android.keepServer();
    if (sameServer) await sync.sync(); // new password or keys: what was waiting is still valid
    else {
      sync.reset(remote.state, { rev: remote.rev });
      if (keepLocal) sync.apply({ type: 'restore', backup: { format: BACKUP_FORMAT, ...local } });
    }
    show(sync.state);
    toast(t('server.connected'));
    return true;
  } catch (err) {
    error.textContent = describe(err);
    error.hidden = false;
    return false;
  } finally {
    button.disabled = false;
    button.textContent = t('server.test');
  }
}

function askWhichData(local, remote) {
  dialog.innerHTML = `<form method="dialog"><h2>${t('both.title')}</h2><p>${t('both.help')}</p>
    <p>${t('both.phone', local.daysOff.length)}<br>${t('both.server', remote.daysOff.length)}</p>
    <button class="btn" value="server">${t('both.useServer')}</button><button class="btn" value="phone">${t('both.usePhone')}</button>
    <button class="btn plain" value="">${t('cancel')}</button></form>`;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => { dialog.onclose = () => resolve(dialog.returnValue); });
}

const currentCalendar = () => ({ year: view.year, name: '', allowance: null, holidays: [], ...state.years[view.year] });

const forms = {
  connect,
  counting(form) {
    const data = new FormData(form);
    const settings = {
      ...state.settings, counting: data.get('counting'), workWeek: data.getAll('workWeek').map(Number),
      allowance: { natural: Number(data.get('natural')), working: Number(data.get('working')) },
    };
    return change({ type: 'settings', settings });
  },
  calendar(form) {
    const [natural, working] = [form.elements.natural.value, form.elements.working.value];
    if ((natural === '') !== (working === '')) { toast(t('err.allowance'), true); return false; }
    const allowance = natural === '' ? null : { natural: +natural, working: +working };
    return change({ type: 'calendar', calendar: { ...currentCalendar(), allowance } });
  },
  holiday(form) {
    const { date, name, scope } = Object.fromEntries(new FormData(form));
    const calendar = currentCalendar();
    return change({ type: 'calendar', calendar: { ...calendar, holidays: [...calendar.holidays.filter((h) => h.date !== date), { date, name, scope }] } });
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
  if (android) return android.saveFile(name, JSON.stringify(data, null, 2)).catch(report);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function copy(content) {
  try {
    if (android) android.copy(content);
    else await navigator.clipboard.writeText(content);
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
  accept() {
    const { year } = draft.calendar;
    const calendar = { ...draft.calendar, allowance: draft.calendar.allowance ?? state.years[year]?.allowance ?? null };
    if (!change({ type: 'calendar', calendar })) return;
    draft = null;
    $('#source').value = '';
    if (year === view.year) renderSettings(); else go(`#/settings/${year}`);
  },
  export() {
    const { name, allowance, holidays } = currentCalendar();
    download(`calendar-${view.year}.json`, { format: CALENDAR_FORMAT, year: view.year, name, ...(allowance ? { allowance } : {}), holidays });
  },
  backup: () => download(`unplug-backup-${localToday()}.json`, { format: BACKUP_FORMAT, ...state }),
  restore: () => pickFile('.json,application/json', (content) => {
    let data;
    try { data = JSON.parse(content); } catch { return toast(t('err.backup'), true); }
    if (data?.format !== BACKUP_FORMAT) return toast(t('err.backup'), true);
    if (confirm(t('set.restoreConfirm')) && change({ type: 'restore', backup: data })) { app.innerHTML = ''; renderSettings(); }
  }),
  async logout() {
    await sync.sync();
    if (sync.pending && !confirm(t('server.losePending', sync.pending))) return;
    try { await api('POST', '/api/logout', {}); } catch (err) { return report(err); }
    state = null;
    sync.reset(null);
    renderLogin();
  },
  forget() {
    if (!confirm(t(sync.pending ? 'server.losePending' : 'server.forgetConfirm', sync.pending))) return;
    const { state: kept } = sync;
    android.forgetServer();
    sync.reset(kept);
    renderSettings();
  },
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
  const named = e.target.closest('[data-holiday]');
  if (named) return nameHoliday(named.dataset.holiday);
  const el = e.target.closest('[data-date], [data-month], [data-go], [data-step], [data-period], [data-remove], [data-device], [id]');
  if (!el || el.disabled) return;
  const d = el.dataset;
  if (d.date) { // while editing, pointer events handle ports; ignore the click that follows them
    if (!edit && performance.now() - settledAt > 400) togglePort(d.date);
  } else if (d.month) go(monthHash(view.year, +d.month));
  else if (d.go) go(d.go);
  else if (d.period) openPeriod(d.period);
  else if (d.device) removeDevice(d.device);
  else if (d.remove) {
    const calendar = currentCalendar();
    if (change({ type: 'calendar', calendar: { ...calendar, holidays: calendar.holidays.filter((h) => h.date !== d.remove) } })) renderSettings();
  } else if (d.step) {
    if (view.name === 'settings') return go(`#/settings/${view.year + +d.step}`);
    if (edit) return go(hashOf(viewAt(+d.step)));
    peek(+d.step);
    slideTo(+d.step);
  } else if (Object.hasOwn(buttons, el.id)) { e.preventDefault(); buttons[el.id](); }
});

/* Focus rings are for keyboards. Android shows them after a tap too, because redrawing gives the focus back. */
addEventListener('keydown', (e) => { if (e.key === 'Tab' || (e.key.startsWith('Arrow') && !e.target.matches?.('input, textarea, select'))) document.documentElement.classList.add('keys'); }, true);
addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'), true);

app.addEventListener('keydown', (e) => {
  const el = e.target.closest?.('svg [role=button], svg [role=switch]');
  if (!el || (e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault();
  if (el.dataset.date) togglePort(el.dataset.date);
  else if (el.dataset.month) go(monthHash(view.year, +el.dataset.month));
  else if (el.id === 'work') toggleWork();
  else if (el.id === 'work-rest') toggleWorkRest();
});

app.addEventListener('change', (e) => {
  if (e.target.name === 'look') unplugLook.choice = e.target.value;
  if (e.target.id !== 'language') return;
  if (change({ type: 'settings', settings: { ...state.settings, language: e.target.value || null } })) renderSettings();
});

app.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  if (form.id === 'login') {
    try {
      await api('POST', '/api/login', { password: form.password.value });
      app.innerHTML = '';
      await start();
    } catch (err) { renderLogin(describe(err)); }
  } else if (await forms[form.id]?.(form)) renderSettings(form);
});

addEventListener('hashchange', route);

/** Pick up changes made on another device, and move the "today" marker, when coming back to the app. */
let shownDay = localToday();
function comeBack() {
  if (document.hidden || !state) return;
  if (shownDay !== localToday() && !edit && !dialog.open && view.name !== 'settings') { shownDay = localToday(); render(); }
  sync.sync();
}
document.addEventListener('visibilitychange', comeBack);
globalThis.unplugResume = comeBack; // called by the Android app
addEventListener('online', () => { if (state) sync.sync(); });
addEventListener('offline', () => sync.markOffline());
if (!android) addEventListener('storage', (e) => { if (e.key === STORE && e.newValue && state) { sync.open(); refresh(); } }); // another tab

/** Show what this device has at once, then ask the server. */
async function start() {
  sync.open();
  if (android && !sync.state) sync.reset(defaultState());
  if (sync.state) {
    show(sync.state);
    route();
  }
  await sync.sync();
  if (state || $('#login')) return;
  if (!sync.state) return renderLogin(t(sync.problem ?? 'err.network'));
  show(sync.state);
  route();
}

setLanguage(null);
localStorage.removeItem('unplug-state'); // the read-only copy of earlier versions
start();
if (!android && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
