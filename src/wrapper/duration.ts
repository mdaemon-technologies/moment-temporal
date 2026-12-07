/**
 * Durations — a port of moment 2.30.1's Duration.
 *
 * moment durations are context-free arithmetic: milliseconds, days and
 * months are stored separately and "bubbled" into years/months/days/hours/
 * minutes/seconds with moment's fixed 146097-days-per-400-years ratio. No
 * time zone or calendar is involved, so the port is plain arithmetic and
 * matches moment exactly (including `as('months')`, `humanize()` thresholds
 * and `toISOString()`).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import {
  absCeil, absFloor, absRound, deprecate, hasOwnProp, isNumber, toInt,
} from './utils';
import { normalizeObjectUnits, normalizeUnits } from './units';
import { getLocale } from './locale';
import { createLocal } from './parse';

const ordering = ['year', 'quarter', 'month', 'week', 'day', 'hour', 'minute', 'second', 'millisecond'];

function isDurationValid(m: any): boolean {
  let unitHasDecimal = false;
  for (const key in m) {
    if (hasOwnProp(m, key) && !(ordering.indexOf(key) !== -1 && (m[key] == null || !isNaN(m[key])))) {
      return false;
    }
  }
  for (const unit of ordering) {
    if (m[unit]) {
      if (unitHasDecimal) return false;
      if (parseFloat(m[unit]) !== toInt(m[unit])) unitHasDecimal = true;
    }
  }
  return true;
}

function daysToMonths(days: number): number {
  return (days * 4800) / 146097;
}

function monthsToDays(months: number): number {
  return (months * 146097) / 4800;
}

let round: (n: number) => number = Math.round;
const thresholds: Record<string, number | null> = { ss: 44, s: 45, m: 45, h: 22, d: 26, w: null, M: 11 };

export class Duration {
  [key: string]: any;

  constructor(duration: any) {
    const normalizedInput = normalizeObjectUnits(duration);
    const years = normalizedInput.year || 0;
    const quarters = normalizedInput.quarter || 0;
    const months = normalizedInput.month || 0;
    const weeks = normalizedInput.week || normalizedInput.isoWeek || 0;
    const days = normalizedInput.day || 0;
    const hours = normalizedInput.hour || 0;
    const minutes = normalizedInput.minute || 0;
    const seconds = normalizedInput.second || 0;
    const milliseconds = normalizedInput.millisecond || 0;

    this._isValid = isDurationValid(normalizedInput);
    this._milliseconds = +milliseconds + seconds * 1e3 + minutes * 6e4 + hours * 1000 * 60 * 60;
    this._days = +days + weeks * 7;
    this._months = +months + quarters * 3 + years * 12;
    this._data = {};
    this._locale = getLocale();
    this._bubble();
  }

  isValid(): boolean {
    return this._isValid;
  }

  abs(): this {
    const data = this._data;
    this._milliseconds = Math.abs(this._milliseconds);
    this._days = Math.abs(this._days);
    this._months = Math.abs(this._months);
    data.milliseconds = Math.abs(data.milliseconds);
    data.seconds = Math.abs(data.seconds);
    data.minutes = Math.abs(data.minutes);
    data.hours = Math.abs(data.hours);
    data.months = Math.abs(data.months);
    data.years = Math.abs(data.years);
    return this;
  }

  add(input: any, value?: any): this {
    return addSubtractDuration(this, input, value, 1);
  }

  subtract(input: any, value?: any): this {
    return addSubtractDuration(this, input, value, -1);
  }

  _bubble(): this {
    let milliseconds = this._milliseconds;
    let days = this._days;
    let months = this._months;
    const data = this._data;

    if (!((milliseconds >= 0 && days >= 0 && months >= 0) || (milliseconds <= 0 && days <= 0 && months <= 0))) {
      milliseconds += absCeil(monthsToDays(months) + days) * 864e5;
      days = 0;
      months = 0;
    }

    data.milliseconds = milliseconds % 1000;
    const seconds = absFloor(milliseconds / 1000);
    data.seconds = seconds % 60;
    const minutes = absFloor(seconds / 60);
    data.minutes = minutes % 60;
    const hours = absFloor(minutes / 60);
    data.hours = hours % 24;
    days += absFloor(hours / 24);

    const monthsFromDays = absFloor(daysToMonths(days));
    months += monthsFromDays;
    days -= absCeil(monthsToDays(monthsFromDays));

    const years = absFloor(months / 12);
    months %= 12;

    data.days = days;
    data.months = months;
    data.years = years;
    return this;
  }

  as(units: any): number {
    if (!this.isValid()) return NaN;
    const milliseconds = this._milliseconds;
    units = normalizeUnits(units);
    if (units === 'month' || units === 'quarter' || units === 'year') {
      const days = this._days + milliseconds / 864e5;
      const months = this._months + daysToMonths(days);
      switch (units) {
        case 'month': return months;
        case 'quarter': return months / 3;
        default: return months / 12;
      }
    }
    const days = this._days + Math.round(monthsToDays(this._months));
    switch (units) {
      case 'week': return days / 7 + milliseconds / 6048e5;
      case 'day': return days + milliseconds / 864e5;
      case 'hour': return days * 24 + milliseconds / 36e5;
      case 'minute': return days * 1440 + milliseconds / 6e4;
      case 'second': return days * 86400 + milliseconds / 1000;
      case 'millisecond': return Math.floor(days * 864e5) + milliseconds;
      default: throw new Error('Unknown unit ' + units);
    }
  }

  asMilliseconds(): number { return this.as('ms'); }
  asSeconds(): number { return this.as('s'); }
  asMinutes(): number { return this.as('m'); }
  asHours(): number { return this.as('h'); }
  asDays(): number { return this.as('d'); }
  asWeeks(): number { return this.as('w'); }
  asMonths(): number { return this.as('M'); }
  asQuarters(): number { return this.as('Q'); }
  asYears(): number { return this.as('y'); }

  valueOf(): number {
    return this.asMilliseconds();
  }

  clone(): Duration {
    return createDuration(this);
  }

  get(units: any): number {
    units = normalizeUnits(units);
    return this.isValid() ? this[units + 's']() : NaN;
  }

  milliseconds(): number { return this.isValid() ? this._data.milliseconds : NaN; }
  seconds(): number { return this.isValid() ? this._data.seconds : NaN; }
  minutes(): number { return this.isValid() ? this._data.minutes : NaN; }
  hours(): number { return this.isValid() ? this._data.hours : NaN; }
  days(): number { return this.isValid() ? this._data.days : NaN; }
  months(): number { return this.isValid() ? this._data.months : NaN; }
  years(): number { return this.isValid() ? this._data.years : NaN; }

  weeks(): number {
    return absFloor(this.days() / 7);
  }

  humanize(argWithSuffix?: any, argThresholds?: any): string {
    if (!this.isValid()) return this.localeData().invalidDate();
    let withSuffix = false;
    let th: any = thresholds;
    if (typeof argWithSuffix === 'object') {
      argThresholds = argWithSuffix;
      argWithSuffix = false;
    }
    if (typeof argWithSuffix === 'boolean') withSuffix = argWithSuffix;
    if (typeof argThresholds === 'object') {
      th = Object.assign({}, thresholds, argThresholds);
      if (argThresholds.s != null && argThresholds.ss == null) th.ss = argThresholds.s - 1;
    }
    const locale = this.localeData();
    let output = relativeTime(this, !withSuffix, th, locale);
    if (withSuffix) output = locale.pastFuture(+this, output);
    return locale.postformat(output);
  }

  toISOString(): string {
    if (!this.isValid()) return this.localeData().invalidDate();
    let seconds = Math.abs(this._milliseconds) / 1000;
    const days = Math.abs(this._days);
    let months = Math.abs(this._months);
    const total = this.asSeconds();
    if (!total) return 'P0D';

    let minutes = absFloor(seconds / 60);
    const hours = absFloor(minutes / 60);
    seconds %= 60;
    minutes %= 60;
    const years = absFloor(months / 12);
    months %= 12;

    const s = seconds ? seconds.toFixed(3).replace(/\.?0+$/, '') : '';
    const sign = (x: number): number => ((x > 0 ? 1 : 0) - (x < 0 ? 1 : 0)) || +x;
    const totalSign = total < 0 ? '-' : '';
    const ymSign = sign(this._months) !== sign(total) ? '-' : '';
    const daysSign = sign(this._days) !== sign(total) ? '-' : '';
    const hmsSign = sign(this._milliseconds) !== sign(total) ? '-' : '';

    return (
      totalSign + 'P' +
      (years ? ymSign + years + 'Y' : '') +
      (months ? ymSign + months + 'M' : '') +
      (days ? daysSign + days + 'D' : '') +
      (hours || minutes || seconds ? 'T' : '') +
      (hours ? hmsSign + hours + 'H' : '') +
      (minutes ? hmsSign + minutes + 'M' : '') +
      (seconds ? hmsSign + s + 'S' : '')
    );
  }

  toString(): string {
    return this.toISOString();
  }

  toJSON(): string {
    return this.toISOString();
  }

  locale(key?: any): any {
    if (key === undefined) return this._locale._abbr;
    const newLocaleData = getLocale(key);
    if (newLocaleData != null) this._locale = newLocaleData;
    return this;
  }

  localeData(): any {
    return this._locale;
  }
}

const dproto: any = Duration.prototype;
dproto.toIsoString = deprecate(
  'toIsoString() is deprecated. Please use toISOString() instead (notice the capitals)',
  dproto.toISOString,
);
dproto.lang = deprecate(
  'moment().lang() is deprecated. Instead, use moment().localeData() to get the language configuration. Use moment().locale() to change languages.',
  function (this: Duration, key?: any) {
    return key === undefined ? this.localeData() : this.locale(key);
  },
);

function addSubtractDuration(duration: Duration, input: any, value: any, direction: number): any {
  const other = createDuration(input, value);
  duration._milliseconds += direction * other._milliseconds;
  duration._days += direction * other._days;
  duration._months += direction * other._months;
  return duration._bubble();
}

function relativeTime(posNegDuration: any, withoutSuffix: boolean, th: any, locale: any): string {
  const duration = createDuration(posNegDuration).abs();
  const seconds = round(duration.as('s'));
  const minutes = round(duration.as('m'));
  const hours = round(duration.as('h'));
  const days = round(duration.as('d'));
  const months = round(duration.as('M'));
  const weeks = round(duration.as('w'));
  const years = round(duration.as('y'));
  let a: any =
    (seconds <= th.ss && ['s', seconds]) ||
    (seconds < th.s && ['ss', seconds]) ||
    (minutes <= 1 && ['m']) ||
    (minutes < th.m && ['mm', minutes]) ||
    (hours <= 1 && ['h']) ||
    (hours < th.h && ['hh', hours]) ||
    (days <= 1 && ['d']) ||
    (days < th.d && ['dd', days]);
  if (th.w != null) {
    a = a || (weeks <= 1 && ['w']) || (weeks < th.w && ['ww', weeks]);
  }
  a = a || (months <= 1 && ['M']) || (months < th.M && ['MM', months]) || (years <= 1 && ['y']) || ['yy', years];
  return locale.relativeTime(a[1] || 1, !!withoutSuffix, a[0], +posNegDuration > 0);
}

export function getSetRelativeTimeRounding(roundingFunction?: any): any {
  if (roundingFunction === undefined) return round;
  if (typeof roundingFunction === 'function') {
    round = roundingFunction;
    return true;
  }
  return false;
}

export function getSetRelativeTimeThreshold(threshold: string, limit?: any): any {
  if (thresholds[threshold] === undefined) return false;
  if (limit === undefined) return thresholds[threshold];
  thresholds[threshold] = limit;
  if (threshold === 's') thresholds.ss = limit - 1;
  return true;
}

// --- createDuration -----------------------------------------------------------

const aspNetRegex = /^(-|\+)?(?:(\d*)[. ])?(\d+):(\d+)(?::(\d+)(\.\d*)?)?$/;
const isoRegex =
  /^(-|\+)?P(?:([-+]?[0-9,.]*)Y)?(?:([-+]?[0-9,.]*)M)?(?:([-+]?[0-9,.]*)W)?(?:([-+]?[0-9,.]*)D)?(?:T(?:([-+]?[0-9,.]*)H)?(?:([-+]?[0-9,.]*)M)?(?:([-+]?[0-9,.]*)S)?)?$/;

function parseIso(inp: string | undefined, sign: number): number {
  const res = inp && parseFloat(inp.replace(',', '.'));
  return (isNaN(res as number) ? 0 : (res as number)) * sign;
}

function positiveMomentsDifference(base: any, other: any): { months: number; milliseconds: number } {
  const res: any = {};
  res.months = other.month() - base.month() + (other.year() - base.year()) * 12;
  if (base.clone().add(res.months, 'M').isAfter(other)) --res.months;
  res.milliseconds = +other - +base.clone().add(res.months, 'M');
  return res;
}

function momentsDifference(base: any, other: any): { months: number; milliseconds: number } {
  if (!(base.isValid() && other.isValid())) return { milliseconds: 0, months: 0 };
  other = cloneWithOffsetForDiff(other, base);
  let res;
  if (base.isBefore(other)) {
    res = positiveMomentsDifference(base, other);
  } else {
    res = positiveMomentsDifference(other, base);
    res.milliseconds = -res.milliseconds;
    res.months = -res.months;
  }
  return res;
}

function cloneWithOffsetForDiff(input: any, model: any): any {
  if (model._isUTC) {
    const res = model.clone();
    const diff = input.valueOf() - res.valueOf();
    res._t = res._t + diff;
    res._mtUpdateOffset(false);
    return res;
  }
  return createLocal(input).local();
}

export function isDuration(obj: any): boolean {
  return obj instanceof Duration;
}

export function createDuration(input?: any, key?: any): Duration {
  let duration: any = input;
  let match: RegExpExecArray | null = null;
  let sign: number;

  if (isDuration(input)) {
    duration = { ms: input._milliseconds, d: input._days, M: input._months };
  } else if (isNumber(input) || !isNaN(+input)) {
    duration = {};
    if (key) duration[key] = +input;
    else duration.milliseconds = +input;
  } else if ((match = aspNetRegex.exec(input))) {
    sign = match[1] === '-' ? -1 : 1;
    duration = {
      y: 0,
      d: toInt(match[2]) * sign,
      h: toInt(match[3]) * sign,
      m: toInt(match[4]) * sign,
      s: toInt(match[5]) * sign,
      ms: toInt(absRound((match[6] as any) * 1000)) * sign,
    };
  } else if ((match = isoRegex.exec(input))) {
    sign = match[1] === '-' ? -1 : 1;
    duration = {
      y: parseIso(match[2], sign),
      M: parseIso(match[3], sign),
      w: parseIso(match[4], sign),
      d: parseIso(match[5], sign),
      h: parseIso(match[6], sign),
      m: parseIso(match[7], sign),
      s: parseIso(match[8], sign),
    };
  } else if (duration == null) {
    duration = {};
  } else if (typeof duration === 'object' && ('from' in duration || 'to' in duration)) {
    const diffRes = momentsDifference(createLocal(duration.from), createLocal(duration.to));
    duration = {};
    duration.ms = diffRes.milliseconds;
    duration.M = diffRes.months;
  }

  const ret = new Duration(duration);
  if (isDuration(input) && hasOwnProp(input, '_locale')) ret._locale = input._locale;
  if (isDuration(input) && hasOwnProp(input, '_isValid')) ret._isValid = input._isValid;
  return ret;
}

export function createInvalidDuration(): Duration {
  return createDuration(NaN);
}
