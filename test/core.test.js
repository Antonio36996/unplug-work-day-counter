// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../public/js/core.js';

const make = (daysOff = [], extra = {}) => {
  const s = c.defaultState();
  s.years[2027] = { name: 'Test', allowance: null, holidays: [
    { date: '2027-10-12', name: 'Tue', scope: 'national' },
    { date: '2027-11-01', name: 'Mon', scope: 'national' },
  ] };
  s.daysOff = daysOff;
  Object.assign(s.settings, extra);
  return s;
};
const cost = (s) => c.periods(s).map((p) => [p.natural, p.working]);
const workdays = (s, a, b) => { const cal = c.createCalendar(s); return c.range(a, b).filter(cal.isWorkday); };

test('weekday is ISO', () => {
  assert.equal(c.weekday('2027-08-02'), 1);
  assert.equal(c.weekday('2027-08-01'), 7);
});

test('a loose day costs 1 / 1, even next to a holiday bridge', () => {
  assert.deepEqual(cost(make(['2027-10-11'])), [[1, 1]]);
  assert.deepEqual(cost(make(['2027-08-06'])), [[1, 1]]);
});

test('a whole week costs 7 / 5 and drags the weekend', () => {
  const s = make();
  s.daysOff = workdays(s, '2027-08-02', '2027-08-06');
  assert.deepEqual(cost(s), [[7, 5]]);
  s.settings.counting = 'workdays';
  assert.deepEqual(cost(s), [[5, 5]]);
});

test('a week with a midweek holiday costs 7 / 4', () => {
  const s = make();
  s.daysOff = workdays(s, '2027-10-11', '2027-10-15');
  assert.deepEqual(cost(s), [[7, 4]]);
});

test('a week starting with a Monday holiday starts counting on Tuesday', () => {
  const s = make();
  s.daysOff = workdays(s, '2027-11-01', '2027-11-05');
  assert.deepEqual(cost(s), [[6, 4]]);
});

test('Friday + Monday is one period that includes the weekend', () => {
  assert.deepEqual(cost(make(['2027-08-06', '2027-08-09'])), [[4, 2]]);
});

test('strict mode always charges the following rest days', () => {
  assert.deepEqual(cost(make(['2027-08-06'], { counting: 'strict' })), [[3, 1]]);
  assert.deepEqual(cost(make(['2027-10-11'], { counting: 'strict' })), [[2, 1]]);
});

test('30 natural days from a Monday are 22 working days', () => {
  const s = make();
  s.daysOff = workdays(s, '2027-06-07', '2027-07-06');
  assert.deepEqual(cost(s), [[30, 22]]);
  assert.deepEqual(c.balance(s, 2027).left, { natural: 0, working: 0 });
});

test('a period across New Year is split between both years', () => {
  const s = make();
  s.daysOff = workdays(s, '2027-12-27', '2028-01-07');
  assert.deepEqual(c.balance(s, 2027).used, { natural: 5, working: 5 });
  assert.deepEqual(c.balance(s, 2028).used, { natural: 9, working: 5 });
});

test('corrections win, and vanish when the period changes', () => {
  let s = make();
  s.daysOff = workdays(s, '2027-08-02', '2027-08-06');
  s.overrides['2027-08-02_2027-08-06'] = { natural: 5, working: 5 };
  assert.equal(c.balance(s, 2027).left.natural, 25);
  s = c.applyDays(s, ['2027-08-09'], []);
  assert.deepEqual(s.overrides, {});
  assert.equal(c.balance(s, 2027).left.natural, 22);
});

test('days off that become holidays stop being charged', () => {
  const s = make(['2027-10-12']);
  assert.deepEqual(c.balance(s, 2027).used, { natural: 0, working: 0 });
});

test('streak and workload', () => {
  const s = make(['2027-10-11']);
  const cal = c.createCalendar(s);
  assert.deepEqual(c.streak(cal, '2027-10-11'), { start: '2027-10-09', end: '2027-10-12', length: 4 });
  assert.equal(c.streak(cal, '2027-10-13'), null);
  // 21 weekdays in October: one day off and one public holiday are unplugged.
  const p = c.workload(cal, '2027-10-01', '2027-10-31');
  assert.deepEqual([p.plugged, p.total, p.ratio], [19, 21, 19 / 21]);
  const all = c.workload(cal, '2027-10-01', '2027-10-31', true);
  assert.deepEqual([all.plugged, all.total], [19, 31]);
});

test('imports JSON, fenced JSON and CSV', () => {
  const json = JSON.stringify({ format: 'unplug-calendar', year: 2027, name: 'X', holidays: [{ date: '2027-01-01', name: 'New Year', scope: 'national' }] });
  assert.equal(c.parseCalendarFile(json).holidays.length, 1);
  assert.equal(c.parseCalendarFile('Here you go:\n```json\n' + json + '\n```\nEnjoy!').year, 2027);
  const csv = c.parseCalendarFile('date;name;scope\n2027-01-01;"New; Year";national\n2027-05-01;May Day;weird\n');
  assert.deepEqual(csv.holidays.map((h) => [h.name, h.scope]), [['New; Year', 'national'], ['May Day', 'national']]);
});

test('rejects broken calendars', () => {
  const code = (src) => { try { c.parseCalendarFile(src); } catch (e) { return e.code; } return null; };
  assert.equal(code(''), 'err.empty');
  assert.equal(code('{nope'), 'err.json');
  assert.equal(code('{"year":2027,"holidays":[{"date":"2027-02-30"}]}'), 'err.date');
  assert.equal(code('{"year":2027,"holidays":[{"date":"2026-01-01"}]}'), 'err.otherYear');
  assert.equal(code('{"year":2027,"holidays":[],"allowance":{"natural":"30","working":22}}'), 'err.allowance');
});

test('rest days and holidays can be worked without touching the allowance', () => {
  let s = c.applyDays(make(), [], ['2027-08-07', '2027-10-12']); // a Saturday and a public holiday
  assert.deepEqual([s.daysOff, s.daysOn], [[], ['2027-08-07', '2027-10-12']]);
  const cal = c.createCalendar(s);
  assert.ok(cal.isPlugged('2027-08-07') && cal.isPlugged('2027-10-12') && !cal.isPlugged('2027-08-08'));
  assert.deepEqual(c.balance(s, 2027).used, { natural: 0, working: 0 });
  const month = (rest) => { const w = c.workload(cal, '2027-08-01', '2027-08-31', rest); return [w.plugged, w.total]; };
  assert.deepEqual([month(false), month(true)], [[23, 23], [23, 31]]);
  s = c.applyDays(s, ['2027-08-07', '2027-10-12'], []); // unplugging them is rest again, not time off
  assert.deepEqual([s.daysOff, s.daysOn], [[], []]);
});

test('a worked weekend day splits a period and stops the closing weekend', () => {
  const s = make();
  s.daysOff = workdays(s, '2027-08-02', '2027-08-13');
  assert.deepEqual(cost(s), [[14, 10]]);
  assert.deepEqual(cost(c.applyDays(s, [], ['2027-08-07'])), [[5, 5], [7, 5]]);
  s.settings.counting = 'strict';
  assert.deepEqual(cost(c.applyDays(s, [], ['2027-08-15'])), [[13, 10]]);
});

test('backups from before worked rest days still load', () => {
  const { daysOn, ...old } = make(['2027-08-02']);
  assert.deepEqual(c.validState(old).daysOn, []);
  assert.throws(() => c.validState({ ...old, daysOn: ['nope'] }), /err.date/);
});
