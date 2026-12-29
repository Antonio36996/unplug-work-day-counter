// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
// Draws the patch panels. Everything is plain SVG built from the calendar.
import { addDays, daysInMonth, iso, weekday } from './core.js';
import { longDate, monthShort, t, weekLetters } from './i18n.js';

/** One colour per month: icy blues in winter, greens in spring, fire in summer, dusk in autumn. */
export const MONTH_COLORS = [
  '#4b7bec', '#38a9e8', '#27c3b4', '#4fc963', '#a4d63a', '#f7d72e',
  '#ffa21f', '#ff5a2b', '#ee3d55', '#d8479b', '#a457d1', '#6f63e0',
];
/** The names are colours of styles.css, which change with the look. The rest are the same in all of them. */
const C = { panel: 'var(--panel)', cut: '#f2694c', rest: 'var(--rest)', dim: '#b4bcb9', paper: 'var(--paper)', tab: 'var(--tab)', tabInk: 'var(--tab-ink)', ink: '#161616', hole: '#08090a', led: '#3ddc78' };

const X0 = 8; // the drawing uses the 390-wide phone frame; rails take 8 px per side
const COL = (i) => 86 + i * 36.4;
const ROW = 69;
const DEVICE = 84;
const MAX_ROWS = 6; // weeks a month can touch

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const text = (x, y, size, content, fill = C.ink, extra = 'text-anchor="middle"') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${esc(content)}</text>`;
const defs = '<defs><linearGradient id="panel" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--unit-edge)"/><stop offset=".05" stop-color="var(--unit-top)"/><stop offset="1" stop-color="var(--unit)"/></linearGradient></defs>';
const unit = (y, h) => rect(X0, y, 374, h - 3, 'url(#panel)', 'rx="2"');
const screw = (x, y) => `<circle cx="${x}" cy="${y}" r="4" fill="#9ba19f"/><path d="M${x - 2.5} ${y - 2.5}l5 5m0-5l-5 5" stroke="#3a4042" stroke-width="1.4"/>`;
const svg = (h, body, attrs = '') => `<svg viewBox="${X0} 0 374 ${h}" ${attrs}>${defs}${body}</svg>`;

/**
 * Months own the colours, so days differ by the shape of their label: solid for work, just an
 * outline for time off, striped for public holidays and faded for rest days.
 */
export const labelKind = (cal, date, covered) =>
  cal.holiday(date) ? 'holiday' : cal.isOff(date) || covered.has(date) ? 'off' : cal.isRestWeekday(date) ? 'rest' : 'on';

function label(x, y, day, kind) {
  if (kind === 'off') return rect(x - 13, y + 1, 26, 13, C.panel, `rx="1" stroke="${C.paper}" stroke-width="2"`) + text(x, y + 12.3, 13, day, C.paper);
  let s = rect(x - 14, y, 28, 15, kind === 'rest' ? C.rest : kind === 'holiday' ? C.paper : C.tab, 'rx="1"');
  if (kind === 'holiday') {
    for (const dx of [-13.4, -10.4, 7.4, 10.4]) s += `<path d="M${x + dx} ${y + 15}l1.4 -15h1.6l-1.4 15z" fill="${C.ink}"/>`;
  }
  return s + text(x, y + 12.3, kind === 'holiday' ? 12 : 13, day, kind === 'rest' ? 'var(--rest-ink)' : kind === 'holiday' ? C.ink : C.tabInk);
}

function jack(x, y, { lit, bright, faded, today }) {
  let s = rect(x - 15, y, 30, 28, bright ? '#dfe3e1' : faded ? 'var(--port-rest)' : 'var(--port)', 'rx="1"');
  s += `<path d="M${x - 11.5} ${y + 25}v-16h6v-5h11v5h6v16z" fill="${C.hole}"/>`;
  for (let i = 0; i < 6; i++) s += `<path d="M${x - 7.5 + i * 3} ${y + 25}v-7" stroke="#d9b13b" stroke-width="1.2"/>`;
  const leds = (color) => [x - 11, x + 11].map((cx) => `<circle cx="${cx}" cy="${y + 4}" r="2" fill="${color}"/>`).join('');
  if (today) return s + leds('#4c5453') + `<g class="today">${leds(C.led)}</g>`; // both link lights blink, as on a port with traffic
  return s + leds(lit ? C.led : '#4c5453');
}

const plug = (x, y, color) =>
  rect(x - 9, y + 6, 18, 20, color, 'rx="2.5"') + rect(x - 4.5, y + 6, 9, 7, '#fff', 'opacity=".45"')
  + rect(x - 6, y + 17, 12, 1.6, '#000', 'opacity=".3"') + rect(x - 6, y + 21, 12, 1.6, '#000', 'opacity=".3"');

const wire = (d, color, width = 3.7) =>
  `<g fill="none"><path d="${d}" stroke="#07090a" stroke-width="${width + 1.5}"/><path d="${d}" stroke="${color}" stroke-width="${width}"/><path d="${d}" stroke="#fff" stroke-width="${width / 4}" opacity=".45" transform="translate(-.6 -.7)"/></g>`;

function loosePlug(x, y, color) {
  let s = rect(x - 5.5, y - 6, 11, 9, '#e7ecea');
  for (let i = 0; i < 4; i++) s += `<path d="M${x - 3.6 + i * 2.4} ${y - 6}v5" stroke="#d9a92b" stroke-width="1.2"/>`;
  return `<g class="loose">${wire(`M${x - 7} ${y + 22}C${x - 14} ${y + 38} ${x - 24} ${y + 18} ${x - 32} ${y + 34}`, color)}`
    + `<g transform="rotate(24 ${x} ${y + 8})">${s}${plug(x, y - 4, color)}</g></g>`;
}

const strap = (side, y, count, pitch) => {
  if (count < 2) return '';
  const w = count * pitch + 4;
  const x = side === 'left' ? 8.5 : 381.5 - w;
  return rect(x, y, w, 9, 'var(--strap)', 'rx="1.5"') + rect(side === 'left' ? x + w - 7 : x, y + 1.5, 7, 6, 'var(--strap-lock)', 'rx="1"');
};

/** How a day looks: plugged in, unplugged, holiday or rest day. */
export function dayKind(cal, date) {
  if (cal.isPlugged(date)) return 'on';
  if (cal.isOff(date)) return 'off';
  return cal.holiday(date) ? 'holiday' : 'rest';
}

/**
 * @param {object} o
 * @param {object} o.cal       calendar with pending changes applied
 * @param {Set<string>} o.loose dates being unplugged right now (plug drawn hanging)
 * @param {Set<string>} o.covered rest days swallowed by a period of time off
 */
export function monthSvg({ year, month, cal, today, loose, covered }) {
  const color = MONTH_COLORS[month - 1];
  const first = iso(year, month, 1);
  const offset = weekday(first) - 1;
  const total = daysInMonth(year, month);
  const rows = Math.ceil((offset + total) / 7);
  const bottom = 15 + MAX_ROWS * ROW; // the same height every month, so nothing below moves
  const at = (row, col) => {
    const n = row * 7 + col - offset;
    return n >= 0 && n < total ? addDays(first, n) : null;
  };

  // Split every row's cables between both sides, outermost first, so that no two ever cross.
  const lanes = [];
  const count = { left: 0, right: 0 };
  for (let r = 0; r < rows; r++) {
    const cols = [0, 1, 2, 3, 4, 5, 6].filter((c) => at(r, c) && cal.isPlugged(at(r, c)));
    let split = r % 2 ? 2 : 3;
    while (cols.filter((c) => c >= split).length > 4) split++; // no more than four turns fit under a row
    const goesLeft = (c) => c < split;
    const row = [];
    cols.filter(goesLeft).forEach((c, i) => row.push({ c, i, side: 'left', lane: count.left++ }));
    cols.filter((c) => !goesLeft(c)).reverse().forEach((c, i) => row.push({ c, i, side: 'right', lane: count.right++ }));
    lanes.push({ row, count: { ...count } });
  }
  const pitch = Math.min(4.35, 58 / Math.max(count.left, count.right, 1));
  const width = pitch * 0.85;

  let panels = '';
  let wires = '';
  let plugs = '';
  let straps = '';
  weekLetters().forEach((letter, i) => { panels += text(COL(i), 11, 13, letter, 'var(--on-rack)'); });

  for (let r = 0; r < rows; r++) {
    const y = 15 + r * ROW;
    panels += unit(y, ROW);
    for (const { c, i, side, lane } of lanes[r].row) {
      const x = COL(c);
      const turn = y + 55 + i * pitch;
      const edge = side === 'left' ? 12.3 + lane * pitch : 377.7 - lane * pitch;
      const dir = side === 'left' ? 1 : -1;
      wires += wire(`M${x} ${y + 44}V${turn - 5}Q${x} ${turn} ${x - dir * 5} ${turn}H${edge + dir * 6}Q${edge} ${turn} ${edge} ${turn + 6}V${bottom + 8}`, color, width);
    }
    const strapY = r < rows - 1 ? y + ROW + 28 : bottom - 13;
    straps += strap('left', strapY, lanes[r].count.left, pitch) + strap('right', strapY, lanes[r].count.right, pitch);

    for (let c = 0; c < 7; c++) {
      const date = at(r, c);
      if (!date) continue;
      const x = COL(c);
      const kind = dayKind(cal, date);
      const holiday = cal.holiday(date);
      const spoken = [longDate(date), date === today && t('today'), t(`state.${kind}`), holiday?.name].filter(Boolean).join(', ');
      const tab = label(x, y + 4, Number(date.slice(8)), labelKind(cal, date, covered));
      let port = rect(x - 18, y + 1, 36, ROW - 5, 'transparent');
      port += holiday ? `<g data-holiday="${date}">${rect(x - 18, y + 1, 36, 20, 'transparent')}${tab}</g>` : tab;
      port += jack(x, y + 22, { lit: kind === 'on', bright: kind === 'off', faded: kind === 'rest', today: date === today });
      if (kind === 'off' || covered.has(date)) port += rect(x - 16.5, y + 1.5, 33, 51, 'none', 'rx="3" stroke="#fff" stroke-width="2"');
      panels += `<g data-date="${date}" role="button" tabindex="0" aria-pressed="${kind === 'off'}" aria-label="${esc(spoken)}">${holiday ? `<title>${esc(holiday.name)}</title>` : ''}${port}</g>`;
      if (kind === 'on') plugs += plug(x, y + 22, color);
      if (loose.has(date)) plugs += loosePlug(x, y + 46, color);
    }
  }
  // Shorter months leave a gap that only the cables cross; keep them tied there too.
  for (let r = rows; r < MAX_ROWS; r++) {
    const y = 15 + r * ROW - 14;
    straps += strap('left', y, count.left, pitch) + strap('right', y, count.right, pitch);
  }
  return svg(bottom, panels + `<g pointer-events="none">${wires}${plugs}${straps}</g>`);
}

/** The rack unit every cable ends in, with a LED bar showing the share of days that are plugged in. */
export function workSvg({ ratio, label, scope, restDays, month }) {
  const y = 0;
  const color = MONTH_COLORS[month - 1];
  const LEDS = 36;
  const lit = Math.round(ratio * LEDS);
  let s = unit(y, DEVICE) + rect(12, y + 5, 366, 8, '#090b0c');
  for (let i = 0; i < 122; i++) s += `<path d="M${13 + i * 3} ${y + 4}l${((i % 3) - 1) * 0.7} 11" stroke="#454d50" stroke-width="1.3"/>`;
  s += screw(18, y + 27) + screw(372, y + 27) + screw(18, y + 70) + screw(372, y + 70);
  s += text(34, y + 35, 14, t('work'), '#dfe4e2', 'letter-spacing="2"');
  s += text(356, y + 35, 14, `${Math.round(ratio * 100)}%`, '#dfe4e2', 'text-anchor="end"');
  s += rect(32, y + 41, 326, 19, C.hole, 'rx="2" stroke="#4c5558" stroke-width="1"');
  for (let i = 0; i < LEDS; i++) {
    const c = scope === 'year' ? MONTH_COLORS[Math.floor(i / 3)] : color;
    s += rect(35.5 + i * 8.9, y + 44.5, 6.6, 12, c, `rx="1" opacity="${i < lit ? 1 : 0.17}"`);
  }
  s += text(195, y + 74, 12, label, '#aeb7b4');
  return svg(DEVICE, `<g id="work" role="button" tabindex="0" aria-label="${esc(`${t('work')}: ${Math.round(ratio * 100)}%, ${label}. ${t('workToggle')}`)}">${s}</g>
    <g id="work-rest" role="switch" tabindex="0" aria-checked="${restDays}" aria-label="${esc(t('workRestToggle'))}">${rect(180, y + 13, 122, 26, 'transparent')}
      ${text(258, y + 34, 11, t('workRest'), restDays ? '#dfe4e2' : '#aeb7b4', 'text-anchor="end"')}
      ${rect(265, y + 23, 30, 14, C.hole, 'rx="2" stroke="#7c8785" stroke-width="1"')}
      ${rect(restDays ? 280.5 : 267.5, y + 25, 12, 10, restDays ? color : '#7c8785', 'rx="1"')}</g>`);
}

const METER = 97;
/** Title, note and LED slot. `drop` makes room for a line of text above the LEDs. */
const meterFrame = (title, note, noteColor, drop = 0) => unit(0, METER + drop) + screw(18, 12) + screw(372, 12)
  + screw(18, METER + drop - 15) + screw(372, METER + drop - 15)
  + text(34, 24, 14, title, '#dfe4e2', 'letter-spacing="2"') + text(356, 24, 11.5, note, noteColor, 'text-anchor="end"')
  + rect(24, 32 + drop, 342, 28, C.hole, 'rx="2" stroke="#4c5558" stroke-width="1"');
const counter = (x, label, n, fill, anchor, drop = 0) => `<text x="${x}" y="${84 + drop}" fill="${n < 0 ? '#ff8d72' : fill}" text-anchor="${anchor}"><tspan font-size="15">${esc(label)}</tspan><tspan font-size="27" dx="7">${n}</tspan></text>`;
/** A whole phrase such as "9 working left", with its number set large. */
const phrase = (x, key, n, fill, anchor) => `<text x="${x}" y="84" font-size="13" fill="${n < 0 ? '#ff8d72' : fill}" text-anchor="${anchor}">${esc(t(key, { n })).replace(String(n), `<tspan font-size="27">${n}</tspan>`)}</text>`;

const MAX_LEDS = 60; // longer allowances share one LED between several days

/** For the widgets, one letter per LED: working day left, natural one left, over (working but not natural) or spent. */
export function ledsOf(max, left) {
  const leds = Math.min(max, MAX_LEDS);
  return Array.from({ length: leds }, (_, i) => {
    const day = (i + 1) * max / leds;
    return day <= Math.min(left.working, left.natural) ? 'w' : day <= left.natural ? 'n' : day <= left.working ? 'o' : '.';
  }).join('');
}

/**
 * The unit that shows what is left to unplug, one numbered LED per calendar day of the allowance.
 * Bright LEDs are working days left, dim ones go on up to the calendar days left.
 * @param {object} o
 * @param {number} o.max     calendar days in the whole allowance
 * @param {object} o.left    { natural, working } with pending changes applied
 * @param {number} o.before  calendar days left without them; the difference is highlighted
 */
export function allowanceSvg({ max, left, before, title, note, accent }) {
  const x0 = 27;
  const leds = Math.min(max, MAX_LEDS);
  const days = max / leds; // per LED
  const pitch = 336 / leds;
  const width = pitch - Math.min(1.4, pitch * 0.2);
  let s = meterFrame(title, note, accent ? '#ff8d72' : '#aeb7b4');
  for (let i = 0; i < leds; i++) {
    const day = (i + 1) * days;
    const x = x0 + i * pitch;
    const changed = day > Math.min(before, left.natural) && day <= Math.max(before, left.natural);
    const [fill, opacity, ink] = changed ? [before > left.natural ? C.cut : C.led, 1, C.ink]
      : day <= Math.min(left.working, left.natural) ? [C.paper, 1, C.ink]
      : day <= left.natural ? [C.paper, 0.38, '#fff']
      : [C.paper, 0.07, '#6d7674'];
    s += rect(x, 35, width, 22, fill, `rx="1" opacity="${opacity}"`);
    if (day > left.natural && day <= left.working) s += rect(x + 0.6, 35.6, width - 1.2, 20.8, 'none', `rx="1" stroke="${C.paper}" stroke-width="1.2"`);
    if (pitch > 9.5) s += text(x + width / 2, 49, 7.8, i + 1, ink, 'text-anchor="middle" letter-spacing="-.3"');
  }
  s += phrase(34, 'meter.working', left.working, C.paper, 'start') + phrase(356, 'meter.natural', left.natural, C.dim, 'end');
  return svg(METER, s, 'aria-hidden="true"');
}

/** The year's own unit: one LED per month, filled from below like a level, as far as that month is plugged in. */
export function yearMeterSvg({ title, note, months }) {
  const drop = 14;
  let s = meterFrame(title, note, '#aeb7b4', drop);
  const sum = (key) => months.reduce((n, m) => n + m[key], 0);
  months.forEach(({ plugged, total }, i) => {
    const x = 27 + i * 28;
    const level = 22 * plugged / total;
    s += text(x + 13.3, 28 + drop, 12, monthShort(i + 1)[0], '#dfe4e2');
    s += rect(x, 35 + drop, 26.6, 22, MONTH_COLORS[i], 'rx="1" opacity=".28"') + rect(x, 57 + drop - level, 26.6, level, MONTH_COLORS[i], 'rx="1"');
    s += text(x + 13.3, 50.6 + drop, 12.5, plugged, '#fff', 'text-anchor="middle" stroke="#08090a" stroke-width="3" stroke-linejoin="round" paint-order="stroke"');
  });
  s += counter(34, t('plugged'), sum('plugged'), C.paper, 'start', drop) + counter(356, t('unplugged'), sum('total') - sum('plugged'), C.dim, 'end', drop);
  return svg(METER + drop, s, 'aria-hidden="true"');
}

/** Outline of a box, to be joined with many others in one path: a year has thousands and must slide smoothly. */
const box = (x, y, w, h) => `M${+x.toFixed(2)} ${+y.toFixed(2)}h${w}v${h}h${-w}z`;
const roundBox = (x, y, w, h) => `M${+(x + 1).toFixed(2)} ${+y.toFixed(2)}h${w - 2}a1 1 0 0 1 1 1v${h - 2}a1 1 0 0 1 -1 1h${2 - w}a1 1 0 0 1 -1 -1v${2 - h}a1 1 0 0 1 1 -1z`;

export function yearSvg({ year, cal, today, covered }) {
  const H = 47;
  let s = '';
  for (let m = 1; m <= 12; m++) {
    const y = (m - 1) * H;
    const color = MONTH_COLORS[m - 1];
    const layers = new Map(); // attributes -> outlines, painted in the order they are first used
    const draw = (attrs, d) => layers.set(attrs, (layers.get(attrs) ?? '') + d);
    const fill = (c) => `fill="${c}"`;
    for (const c of [C.paper, C.tab, C.rest, 'var(--port-rest-small)', 'var(--port-small)', C.hole, color]) draw(fill(c), ''); // back to front
    let now = '';
    let teeth = '';
    for (let i = 0; i < 60; i++) teeth += box(15 + i * 6.1, y + 31, 2, 5.5);
    for (let d = 1; d <= daysInMonth(year, m); d++) {
      const date = iso(year, m, d);
      const kind = dayKind(cal, date);
      const x = 59 + (d - 1) * 10.35;
      const tab = labelKind(cal, date, covered);
      if (tab === 'off') draw(`fill="none" stroke="${C.paper}" stroke-width="1.2"`, box(x - 3.5, y + 3.5, 7, 4.5));
      else if (tab === 'holiday') for (const dx of [-4, -1, 2]) draw(fill(C.paper), box(x + dx, y + 2.9, 2, 5.7));
      else draw(fill(tab === 'rest' ? C.rest : C.tab), box(x - 4, y + 2.9, 8, 5.7));
      draw(fill(kind === 'off' ? C.paper : kind === 'rest' ? 'var(--port-rest-small)' : 'var(--port-small)'), box(x - 4.2, y + 10, 8.4, 9));
      draw(fill(C.hole), box(x - 3, y + 11.5, 6, 6.5));
      if (kind === 'on') {
        draw(fill(color), roundBox(x - 2.8, y + 12, 5.6, 7) + box(x - 1.7, y + 18, 3.4, 15));
        draw('fill="#fff" opacity=".4"', box(x - 1.7, y + 18, 1, 15));
      }
      if (date === today) now = rect(x - 4.6, y + 2.2, 9.2, 7.2, '#0d1311') + `<g class="today">${rect(x - 3.8, y + 3, 3.4, 5.6, C.led)}${rect(x + 0.4, y + 3, 3.4, 5.6, C.led)}</g>`;
    }
    const g = unit(y, H) + rect(12, y + 7, 38, 18, C.tab, 'rx="1.5"') + text(31, y + 20.3, 12, monthShort(m), C.tabInk)
      + rect(12, y + 31, 366, 10, 'var(--comb)', 'rx="1.5"') + `<path fill="var(--comb-gap)" d="${teeth}"/>`
      + [...layers].filter(([, d]) => d).map(([attrs, d]) => `<path ${attrs} d="${d}"/>`).join('') + now;
    s += `<g data-month="${m}" role="button" tabindex="0" aria-label="${esc(monthShort(m))}">${g}</g>`;
  }
  return svg(H * 12, s);
}
