/**
 * Unit normalization — moment's alias table, verbatim.
 *
 * Note that moment distinguishes `day`/`d` (day of WEEK) from `date`/`D`
 * (day of MONTH). `add(1, 'd')` adds a day, but `get('day')` returns the
 * weekday. This table preserves that exactly.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { hasOwnProp } from './utils';

const aliases: Record<string, string> = {
  D: 'date', dates: 'date', date: 'date',
  d: 'day', days: 'day', day: 'day',
  e: 'weekday', weekdays: 'weekday', weekday: 'weekday',
  E: 'isoWeekday', isoweekdays: 'isoWeekday', isoweekday: 'isoWeekday',
  DDD: 'dayOfYear', dayofyears: 'dayOfYear', dayofyear: 'dayOfYear',
  h: 'hour', hours: 'hour', hour: 'hour',
  ms: 'millisecond', milliseconds: 'millisecond', millisecond: 'millisecond',
  m: 'minute', minutes: 'minute', minute: 'minute',
  M: 'month', months: 'month', month: 'month',
  Q: 'quarter', quarters: 'quarter', quarter: 'quarter',
  s: 'second', seconds: 'second', second: 'second',
  gg: 'weekYear', weekyears: 'weekYear', weekyear: 'weekYear',
  GG: 'isoWeekYear', isoweekyears: 'isoWeekYear', isoweekyear: 'isoWeekYear',
  w: 'week', weeks: 'week', week: 'week',
  W: 'isoWeek', isoweeks: 'isoWeek', isoweek: 'isoWeek',
  y: 'year', years: 'year', year: 'year',
};

export function normalizeUnits(units: any): string | undefined {
  return typeof units === 'string' ? aliases[units] || aliases[units.toLowerCase()] : undefined;
}

export function normalizeObjectUnits(inputObject: any): Record<string, any> {
  const normalizedInput: Record<string, any> = {};
  for (const prop in inputObject) {
    if (hasOwnProp(inputObject, prop)) {
      const normalizedProp = normalizeUnits(prop);
      if (normalizedProp) normalizedInput[normalizedProp] = inputObject[prop];
    }
  }
  return normalizedInput;
}

const priorities: Record<string, number> = {
  date: 9, day: 11, weekday: 11, isoWeekday: 11, dayOfYear: 4, hour: 13,
  millisecond: 16, minute: 14, month: 8, quarter: 7, second: 15,
  weekYear: 1, isoWeekYear: 1, week: 5, isoWeek: 5, year: 1,
};

export function getPrioritizedUnits(unitsObj: Record<string, any>): { unit: string; priority: number }[] {
  const units: { unit: string; priority: number }[] = [];
  for (const u in unitsObj) {
    if (hasOwnProp(unitsObj, u)) units.push({ unit: u, priority: priorities[u] });
  }
  units.sort((a, b) => a.priority - b.priority);
  return units;
}
