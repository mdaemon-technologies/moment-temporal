/**
 * Week-of-year math, ported from moment 2.30.1.
 *
 * `dow` is the first day of the week (0 = Sunday) and `doy` determines
 * which week is week 1 (the week containing January (7 + dow - doy)).
 * moment's English locale uses dow 0 / doy 6 (Sunday start, the week
 * containing Jan 1). ISO 8601 is dow 1 / doy 4.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { daysInYear } from './utils';

/** UTC epoch for a calendar date without Date.UTC's 0-99 year remapping. */
export function utcDateMs(y: number, m = 0, d = 1, h = 0, mi = 0, s = 0, ms = 0): number {
  const date = new Date(0);
  date.setUTCFullYear(y, m, d);
  date.setUTCHours(h, mi, s, ms);
  return date.getTime();
}

export function utcDay(y: number, m: number, d: number): number {
  return new Date(utcDateMs(y, m, d)).getUTCDay();
}

export function firstWeekOffset(year: number, dow: number, doy: number): number {
  const fwd = 7 + dow - doy;
  const fwdlw = (7 + utcDay(year, 0, fwd) - dow) % 7;
  return -fwdlw + fwd - 1;
}

export function dayOfYearFromWeeks(year: number, week: number, weekday: number, dow: number, doy: number): { year: number; dayOfYear: number } {
  const localWeekday = (7 + weekday - dow) % 7;
  const weekOffset = firstWeekOffset(year, dow, doy);
  const dayOfYear = 1 + 7 * (week - 1) + localWeekday + weekOffset;
  let resYear: number;
  let resDayOfYear: number;
  if (dayOfYear <= 0) {
    resYear = year - 1;
    resDayOfYear = daysInYear(resYear) + dayOfYear;
  } else if (dayOfYear > daysInYear(year)) {
    resYear = year + 1;
    resDayOfYear = dayOfYear - daysInYear(year);
  } else {
    resYear = year;
    resDayOfYear = dayOfYear;
  }
  return { year: resYear, dayOfYear: resDayOfYear };
}

export function weeksInYear(year: number, dow: number, doy: number): number {
  const weekOffset = firstWeekOffset(year, dow, doy);
  const weekOffsetNext = firstWeekOffset(year + 1, dow, doy);
  return (daysInYear(year) - weekOffset + weekOffsetNext) / 7;
}

export function weekOfYear(mom: any, dow: number, doy: number): { week: number; year: number } {
  const weekOffset = firstWeekOffset(mom.year(), dow, doy);
  const week = Math.floor((mom.dayOfYear() - weekOffset - 1) / 7) + 1;
  let resWeek: number;
  let resYear: number;
  if (week < 1) {
    resYear = mom.year() - 1;
    resWeek = week + weeksInYear(resYear, dow, doy);
  } else if (week > weeksInYear(mom.year(), dow, doy)) {
    resWeek = week - weeksInYear(mom.year(), dow, doy);
    resYear = mom.year() + 1;
  } else {
    resYear = mom.year();
    resWeek = week;
  }
  return { week: resWeek, year: resYear };
}
