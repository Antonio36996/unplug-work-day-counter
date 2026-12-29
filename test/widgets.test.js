// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, defaultState, diffDays } from '../public/js/core.js';
import { widgetData } from '../public/js/widgets.js';

const holidays = [{ date: '2027-08-16', name: 'Fair', scope: 'local' }];
const state = {
  ...defaultState(), years: { 2027: { name: '', allowance: null, holidays } },
  daysOff: ['2027-08-09', '2027-08-10', '2027-08-11', '2027-08-12', '2027-08-13', '2027-08-20'], daysOn: ['2027-08-07'],
};
const data = widgetData(state, '2027-08-05');
const on = (date) => {
  const i = diffDays(data.from, date);
  return [data.port[i], data.label[i], data.framed[i], data.notes[i]];
};

test('the widgets start on a Monday and cover a year', () => {
  assert.equal(data.from, '2027-08-02');
  for (const list of [data.port, data.label, data.framed, data.notes]) assert.equal(list.length, 378);
  assert.deepEqual(Object.keys(data.years), ['2027', '2028']);
});
test('each day of the widgets has its own look and its own words', () => {
  assert.deepEqual(on('2027-08-05'), ['1', '1', '0', 'next one in 4 days']);
  assert.deepEqual(on('2027-08-07'), ['1', 'r', '0', 'next one in 2 days']); // a Saturday at work
  assert.deepEqual(on('2027-08-09'), ['0', '0', '1', 'back on 17 Aug']);
  assert.deepEqual(on('2027-08-13'), ['0', '0', '1', 'back on Tuesday 17']);
  assert.deepEqual(on('2027-08-14').slice(0, 3), ['r', '0', '1']); // swallowed by the time off
  assert.equal(on('2027-08-16')[0], 'h');
  assert.deepEqual(on('2027-08-17'), ['1', '1', '0', 'next one in 3 days']);
  assert.equal(on(addDays('2027-08-20', 5))[3], ''); // nothing else planned
});
test('the LEDs add up to the days left', () => {
  const { working, natural, leds, workingWords } = data.years[2027];
  assert.deepEqual(workingWords, ['', 'working left']);
  assert.equal(leds.length, 30);
  assert.equal([...leds].filter((l) => l === 'w').length, working);
  assert.equal([...leds].filter((l) => l !== '.').length, natural);
});
