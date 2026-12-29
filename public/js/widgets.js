// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
// Everything the Android widgets show, worked out here for the year ahead, so that the counting rules
// live in one place: the widgets only draw it, even on days when the app is not opened.
import { addDays, balance, createCalendar, diffDays, periods, weekday, yearOf } from './core.js';
import { backDate, t, weekLetters } from './i18n.js';
import { MONTH_COLORS, dayKind, labelKind, ledsOf } from './rack.js';

const DAYS = 54 * 7;
const CODES = { on: '1', off: '0', holiday: 'h', rest: 'r' };

/** How long until the next day off; nothing while you are already off or have none planned. */
export function countdown(state, today, cal = createCalendar(state)) {
  const next = cal.isOff(today) ? null : state.daysOff.find((d) => d > today && cal.isOff(d));
  return next ? t('next', diffDays(today, next)) : '';
}

/** While you are off, the day you go back to work. */
function comeback(today, cal) {
  for (let n = 1; n <= DAYS; n++) {
    const date = addDays(today, n);
    if (cal.isPlugged(date)) return t('widget.back', { days: n, date: backDate(date, n) });
  }
  return '';
}

export function widgetData(state, today) {
  const cal = createCalendar(state);
  const covered = new Set(periods(state, cal).flatMap((p) => p.naturalDates));
  const from = addDays(today, 1 - weekday(today)); // a Monday
  const dates = Array.from({ length: DAYS }, (_, i) => addDays(from, i));
  const framed = (d) => cal.isOff(d) || (covered.has(d) && !cal.isPlugged(d));
  const years = {};
  for (let year = yearOf(from); year <= yearOf(dates.at(-1)); year++) {
    const { left, allowance } = balance(state, year, cal);
    const words = (key) => t(`meter.${key}`, { n: left[key] }).split(String(left[key])).map((s) => s.trim()); // before and after the number
    years[year] = { ...left, title: t('meterYear', { year }), leds: ledsOf(allowance.natural, left), workingWords: words('working'), naturalWords: words('natural') };
  }
  return {
    from, years, months: MONTH_COLORS, week: weekLetters().join(''),
    port: dates.map((d) => CODES[dayKind(cal, d)]).join(''),
    label: dates.map((d) => CODES[labelKind(cal, d, covered)]).join(''),
    framed: dates.map((d) => (framed(d) ? '1' : '0')).join(''),
    notes: dates.map((d) => (framed(d) ? comeback(d, cal) : countdown(state, d, cal))),
  };
}

/** The colours of every look, read from styles.css. */
const NAMES = ['unit-edge', 'unit-top', 'unit', 'panel', 'paper', 'tab', 'tab-ink', 'rest', 'rest-ink', 'port', 'port-rest'];
export const lookColors = () => Object.fromEntries(['light', 'dark', 'oled'].map((look) => {
  const probe = document.body.appendChild(Object.assign(document.createElement('i'), { hidden: true }));
  probe.dataset.look = look;
  const css = getComputedStyle(probe);
  const colors = Object.fromEntries(NAMES.map((name) => [name, css.getPropertyValue(`--${name}`).trim()]));
  probe.remove();
  return [look, colors];
}));
