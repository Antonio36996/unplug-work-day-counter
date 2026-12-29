// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
// Pure day-counting and validation logic, shared by the browser, the server and the tests.
// Dates are always 'YYYY-MM-DD' strings and all arithmetic is done in UTC to dodge DST.

export const COUNTING_MODES = ['workdays', 'fullWeeks', 'strict'];
export const SCOPES = ['national', 'regional', 'local', 'company'];
export const LANGUAGES = ['en', 'es'];
export const CALENDAR_FORMAT = 'unplug-calendar';
export const BACKUP_FORMAT = 'unplug-backup';

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');

export const iso = (year, month, day) => `${year}-${pad(month)}-${pad(day)}`;
export const parse = (date) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));
export const addDays = (date, n) => new Date(parse(date) + n * DAY).toISOString().slice(0, 10);
export const diffDays = (from, to) => Math.round((parse(to) - parse(from)) / DAY);
export const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
export const yearOf = (date) => +date.slice(0, 4);
/** ISO weekday: 1 = Monday … 7 = Sunday. */
export const weekday = (date) => ((new Date(parse(date)).getUTCDay() + 6) % 7) + 1;

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = parse(value);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === value;
}

export function range(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export const defaultState = () => ({
  version: 1,
  settings: {
    language: null, // null = follow the browser
    counting: 'fullWeeks',
    allowance: { natural: 30, working: 22 },
    workWeek: [1, 2, 3, 4, 5],
  },
  years: {}, // { 2027: { name, allowance|null, holidays: [{ date, name, scope }] } }
  daysOff: [], // working days unplugged, sorted unique dates
  daysOn: [], // rest days and public holidays worked anyway
  overrides: {}, // { 'start_end': { natural, working } }
});

/** Index the state once so per-day lookups are cheap. */
export function createCalendar(state) {
  const holidays = new Map();
  for (const year of Object.values(state.years)) for (const h of year.holidays) holidays.set(h.date, h);
  const workWeek = new Set(state.settings.workWeek);
  const off = new Set(state.daysOff);
  const on = new Set(state.daysOn);
  const isWorkday = (date) => workWeek.has(weekday(date)) && !holidays.has(date);
  const isExtra = (date) => on.has(date) && !isWorkday(date);
  return {
    holiday: (date) => holidays.get(date) ?? null,
    isRestWeekday: (date) => !workWeek.has(weekday(date)),
    isWorkday, // costs a day of your allowance when unplugged
    isExtra, // a rest day or public holiday you do work
    isOff: (date) => off.has(date) && isWorkday(date),
    isPlugged: (date) => isExtra(date) || (isWorkday(date) && !off.has(date)),
  };
}

export const allowanceFor = (state, year) => state.years[year]?.allowance ?? state.settings.allowance;

/**
 * Group days off into periods. Two days off belong to the same period when only
 * non-working days sit between them, so a period can span weekends and holidays
 * unless you work one of those.
 *
 * `natural` depends on the counting mode:
 *  - workdays:  only the days you actually unplugged.
 *  - fullWeeks: everything from the first to the last day, and the closing weekend
 *               too when no working day of that last week is left plugged in.
 *  - strict:    everything, plus any non-working days right after the last day.
 */
export function periods(state, cal = createCalendar(state)) {
  const groups = [];
  for (const date of [...state.daysOff].sort()) {
    if (!cal.isOff(date)) continue;
    const last = groups.at(-1);
    let joined = false;
    if (last) {
      let next = addDays(last.at(-1), 1);
      while (next < date && !cal.isWorkday(next) && !cal.isExtra(next)) next = addDays(next, 1);
      joined = next === date;
    }
    if (joined) last.push(date);
    else groups.push([date]);
  }
  return groups.map((days) => {
    const start = days[0];
    const natural = naturalDates(days, state.settings.counting, cal);
    const end = natural.at(-1);
    const id = `${start}_${days.at(-1)}`;
    const override = state.overrides[id] ?? null;
    return {
      id, start, end, days, naturalDates: natural,
      computed: { natural: natural.length, working: days.length },
      natural: override?.natural ?? natural.length,
      working: override?.working ?? days.length,
      override,
    };
  });
}

function naturalDates(days, mode, cal) {
  if (mode === 'workdays') return days;
  const start = days[0];
  let end = days.at(-1);
  const sunday = addDays(end, 7 - weekday(end));
  if (mode === 'strict') {
    const rests = (d) => !cal.isWorkday(d) && !cal.isExtra(d);
    while (rests(addDays(end, 1)) && diffDays(days.at(-1), end) < 14) end = addDays(end, 1);
  } else {
    const week = range(addDays(sunday, -6), sunday);
    if (week.every((d) => !cal.isPlugged(d))) end = sunday;
  }
  return range(start, end);
}

/** Used and remaining days for a year. Corrected periods are charged to the year they start in. */
export function balance(state, year, cal = createCalendar(state)) {
  const used = { natural: 0, working: 0 };
  for (const p of periods(state, cal)) {
    if (p.override) {
      if (yearOf(p.start) === year) {
        used.natural += p.natural;
        used.working += p.working;
      }
    } else {
      used.natural += p.naturalDates.filter((d) => yearOf(d) === year).length;
      used.working += p.days.filter((d) => yearOf(d) === year).length;
    }
  }
  const allowance = allowanceFor(state, year);
  return {
    allowance, used,
    left: { natural: allowance.natural - used.natural, working: allowance.working - used.working },
  };
}

/**
 * How many days between two dates are plugged in, past or future alike. Public holidays count as
 * unplugged unless you work them; rest days (weekends) enter the total when `restDays` is set or
 * when you work them.
 */
export function workload(cal, from, to, restDays = false) {
  let plugged = 0;
  let total = 0;
  for (const d of range(from, to)) {
    const on = cal.isPlugged(d);
    if (restDays || on || !cal.isRestWeekday(d)) total++;
    if (on) plugged++;
  }
  return { plugged, total, ratio: total ? plugged / total : 0 };
}

/** The unbroken run of cable-free days around `date`, or null if that day is plugged in. */
export function streak(cal, date) {
  if (cal.isPlugged(date)) return null;
  let start = date;
  let end = date;
  for (let i = 0; i < 366 && !cal.isPlugged(addDays(start, -1)); i++) start = addDays(start, -1);
  for (let i = 0; i < 366 && !cal.isPlugged(addDays(end, 1)); i++) end = addDays(end, 1);
  return { start, end, length: diffDays(start, end) + 1 };
}

/**
 * Unplug some days and plug in others, dropping corrections whose period no longer exists.
 * Working days are plugged in by default and the rest are not, so only the exceptions are stored.
 */
export function applyDays(state, unplug, plug) {
  const next = structuredClone(state);
  const { isWorkday } = createCalendar(state);
  const off = new Set(next.daysOff);
  const on = new Set(next.daysOn);
  for (const d of unplug) { on.delete(d); if (isWorkday(d)) off.add(d); }
  for (const d of plug) { off.delete(d); if (!isWorkday(d)) on.add(d); }
  next.daysOff = [...off].sort();
  next.daysOn = [...on].sort();
  return pruneOverrides(next);
}

/**
 * Every change the app can make, shared by the server and the devices that work offline.
 * Takes the state and returns the next one without touching the original.
 */
export function applyOp(state, op) {
  const next = structuredClone(state);
  switch (op.type) {
    case 'days': return applyDays(next, validDates(op.unplug ?? []), validDates(op.plug ?? []));
    case 'settings': next.settings = validSettings(op.settings); break;
    case 'calendar': {
      const { year, ...calendar } = validCalendar(op.calendar);
      next.years[year] = calendar;
      break;
    }
    case 'deleteCalendar': delete next.years[validYear(op.year)]; break;
    case 'override': {
      const value = validOverride(op.value);
      if (!periods(next).some((p) => p.id === op.period)) fail('err.period');
      if (value) next.overrides[op.period] = value;
      else delete next.overrides[op.period];
      break;
    }
    case 'restore':
      if (op.backup?.format !== BACKUP_FORMAT) fail('err.backup');
      return validState(op.backup);
    default: fail('err.change');
  }
  return pruneOverrides(next);
}

export function pruneOverrides(state) {
  const ids = new Set(periods(state).map((p) => p.id));
  for (const id of Object.keys(state.overrides)) if (!ids.has(id)) delete state.overrides[id];
  return state;
}

/* ---------- validation ---------- */

export class ValidationError extends Error {
  /** @param {string} code translation key, @param {object} [params] values for the message */
  constructor(code, params = {}) {
    super(`${code} ${JSON.stringify(params)}`);
    this.code = code;
    this.params = params;
  }
}
const fail = (code, params) => { throw new ValidationError(code, params); };
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function validYear(value) {
  const year = Number(value);
  return Number.isInteger(year) && year >= 1970 && year <= 2200 ? year : fail('err.year');
}

export function validAllowance(value) {
  if (!isObject(value)) fail('err.allowance');
  const pick = (n) => (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 366 ? n : fail('err.allowance'));
  return { natural: pick(value.natural), working: pick(value.working) };
}

export function validDates(list) {
  if (!Array.isArray(list) || list.length > 5000) fail('err.dates');
  for (const d of list) if (!isDate(d)) fail('err.date', { value: String(d).slice(0, 40) });
  return [...new Set(list)].sort();
}

export function validSettings(value) {
  if (!isObject(value)) fail('err.settings');
  const { language, counting, workWeek } = value;
  if (language !== null && !LANGUAGES.includes(language)) fail('err.settings');
  if (!COUNTING_MODES.includes(counting)) fail('err.settings');
  if (!Array.isArray(workWeek) || !workWeek.length || !workWeek.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) fail('err.workWeek');
  return { language, counting, allowance: validAllowance(value.allowance), workWeek: [...new Set(workWeek)].sort() };
}

export function validCalendar(value) {
  if (!isObject(value)) fail('err.calendar');
  if (value.format !== undefined && value.format !== CALENDAR_FORMAT) fail('err.calendar');
  const year = validYear(value.year);
  if (!Array.isArray(value.holidays) || value.holidays.length > 366) fail('err.holidays');
  const seen = new Map();
  for (const h of value.holidays) {
    if (!isObject(h) || !isDate(h.date)) fail('err.date', { value: String(h?.date ?? h).slice(0, 40) });
    if (yearOf(h.date) !== year) fail('err.otherYear', { value: h.date, year });
    seen.set(h.date, { date: h.date, name: text(h.name, 80), scope: SCOPES.includes(h.scope) ? h.scope : 'national' });
  }
  return {
    year,
    name: text(value.name, 80),
    allowance: value.allowance == null ? null : validAllowance(value.allowance),
    holidays: [...seen.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function validOverride(value) {
  return value === null ? null : validAllowance(value);
}

export function validState(value) {
  if (!isObject(value) || !isObject(value.years) || !isObject(value.overrides)) fail('err.backup');
  const state = defaultState();
  state.settings = validSettings(value.settings);
  for (const [y, data] of Object.entries(value.years)) {
    const { year, ...rest } = validCalendar({ ...data, format: undefined, year: +y });
    state.years[year] = rest;
  }
  state.daysOff = validDates(value.daysOff);
  state.daysOn = validDates(value.daysOn ?? []); // absent in older files
  for (const [id, o] of Object.entries(value.overrides)) {
    if (/^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(id)) state.overrides[id] = validAllowance(o);
  }
  return pruneOverrides(state);
}

/* ---------- calendar import ---------- */

/** Accepts JSON (even wrapped in a Markdown code fence, as chatbots love to do) or CSV. */
export function parseCalendarFile(source) {
  let body = String(source).replace(/^\uFEFF/, '').trim();
  const fence = body.match(/```[a-z]*\s*\n([\s\S]*?)```/i);
  if (fence) body = fence[1].trim();
  if (!body) fail('err.empty');
  if (/^[{[]/.test(body)) {
    let data;
    try { data = JSON.parse(body); } catch { fail('err.json'); }
    return validCalendar(data);
  }
  return parseCsv(body);
}

function parseCsv(body) {
  const lines = body.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  const separator = lines[0].includes(';') ? ';' : ',';
  const rows = lines.map((line) => splitCsvLine(line, separator));
  const header = rows[0].map((c) => c.toLowerCase());
  const hasHeader = header.includes('date');
  const col = (name, fallback) => (hasHeader ? header.indexOf(name) : fallback);
  const [d, n, s] = [col('date', 0), col('name', 1), col('scope', 2)];
  const holidays = (hasHeader ? rows.slice(1) : rows).map((r) => ({ date: r[d], name: r[n] ?? '', scope: (r[s] ?? '').toLowerCase() }));
  if (!holidays.length) fail('err.holidays');
  if (!isDate(holidays[0].date)) fail('err.date', { value: String(holidays[0].date).slice(0, 40) });
  return validCalendar({ year: yearOf(holidays[0].date), name: '', holidays });
}

function splitCsvLine(line, separator) {
  const cells = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted;
    } else if (c === separator && !quoted) { cells.push(cell.trim()); cell = ''; } else cell += c;
  }
  return [...cells, cell.trim()];
}
