/**
 * MomentTemporal — the moment instance type used on the Temporal path.
 *
 * Behavior is moment 2.30.1 + moment-timezone 0.5, method for method. What
 * changes is the engine underneath:
 *
 *   moment stores a `Date` (`_d`) and asks the host `Date` or moment-timezone's
 *   tzdata for offsets. MomentTemporal stores the instant as epoch
 *   milliseconds (`_t`) and asks Temporal (zone.ts) for every offset and every
 *   wall-clock → instant resolution.
 *
 * The instance fields moment exposes (`_isUTC`, `_offset`, `_z`, `_a`, `_i`,
 * `_f`, `_pf`, `_locale`, `_isAMomentObject`, and a read-only `_d`) keep
 * moment's meaning, so moment plugins (`moment.fn.foo = ...`) and code that
 * peeks at them keep working, and raw moment accepts these instances too.
 *
 * Modes (same as moment):
 *   local        _isUTC false            host zone, via Temporal.Now.timeZoneId()
 *   fixed offset _isUTC true, _z null    utc(), utcOffset(n), parseZone()
 *   zone         _isUTC true, _z = Zone  .tz(name), moment.tz(...), tz.setDefault
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { hooks } from './hooks';
import {
  absFloor, absRound, compareArrays as compareArraysLoose, deprecate, deprecateSimple as hooksDeprecateSimple,
  extend, isDate, isFunction, isLeapYear, isNumber, isObject, isObjectEmpty, isString, isUndefined,
  daysInMonth, mod, toInt,
} from './utils';
import { getPrioritizedUnits, normalizeObjectUnits, normalizeUnits } from './units';
import { formatMoment } from './format-core';
import { getLocale } from './locale';
import { dayOfYearFromWeeks, utcDateMs, weekOfYear, weeksInYear } from './weeks';
import { getZone, hostZone, offsetId as offsetIdFor, offsetMsAt } from './zone';
import { getTemporal as getTemporalNs } from '../detect';
import {
  createInvalid, createLocal, createUTC, getParsingFlags, isValidConfig,
  localWallToEpoch, matchOffset, matchShortOffset, offsetFromString, prepareConfig, timeClip,
} from './parse';
import { createDuration } from './duration';

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;

let updateInProgress = false;

export function isMoment(obj: any): boolean {
  return obj instanceof MomentTemporal || (obj != null && obj._isAMomentObject != null);
}

function copyConfig(to: any, from: any): any {
  if (!isUndefined(from._isAMomentObject)) to._isAMomentObject = from._isAMomentObject;
  if (!isUndefined(from._i)) to._i = from._i;
  if (!isUndefined(from._f)) to._f = from._f;
  if (!isUndefined(from._l)) to._l = from._l;
  if (!isUndefined(from._strict)) to._strict = from._strict;
  if (!isUndefined(from._tzm)) to._tzm = from._tzm;
  if (!isUndefined(from._isUTC)) to._isUTC = from._isUTC;
  if (!isUndefined(from._offset)) to._offset = from._offset;
  if (!isUndefined(from._pf)) to._pf = getParsingFlags(from);
  if (!isUndefined(from._locale)) to._locale = from._locale;
  const props: string[] = hooks.momentProperties;
  for (let i = 0; i < props.length; i++) {
    const val = from[props[i]];
    if (!isUndefined(val)) to[props[i]] = val;
  }
  return to;
}

/** moment-timezone's needsOffset: parsed from fields, no explicit offset, not a unix timestamp. */
function needsOffset(m: any): boolean {
  const isUnixTimestamp = m._f === 'X' || m._f === 'x';
  return !!(m._a && m._tzm === undefined && !isUnixTimestamp);
}

/** Offset in minutes east of UTC for `zone` at `epochMs`, via Temporal. */
function zoneOffsetMinutes(zone: any, epochMs: number): number {
  return -zone.utcOffset(epochMs);
}

function cloneWithOffset(input: any, model: MomentTemporal): MomentTemporal {
  if (model._isUTC) {
    const res = model.clone();
    const diff = (isMoment(input) || isDate(input) ? input.valueOf() : createLocal(input).valueOf()) - res.valueOf();
    res._t = timeClip(res._t + diff);
    res._mtUpdateOffset(false);
    return res;
  }
  return createLocal(input).local();
}

function getDateOffset(m: MomentTemporal): number {
  // moment: -Math.round(date.getTimezoneOffset()). V8's getTimezoneOffset
  // truncates sub-minute (historic LMT) offsets toward zero.
  return Math.trunc(offsetMsAt(hostZone(), m._t) / MS_PER_MINUTE) + 0;
}

function parseWeekday(input: any, locale: any): any {
  if (typeof input !== 'string') return input;
  if (!isNaN(input as any)) return parseInt(input, 10);
  input = locale.weekdaysParse(input);
  if (typeof input === 'number') return input;
  return null;
}

function parseIsoWeekday(input: any, locale: any): any {
  if (typeof input === 'string') return locale.weekdaysParse(input) % 7 || 7;
  return isNaN(input) ? null : input;
}

function monthDiff(a: MomentTemporal, b: MomentTemporal): number {
  if (a.date() < b.date()) return -monthDiff(b, a);
  const wholeMonthDiff = (b.year() - a.year()) * 12 + (b.month() - a.month());
  const anchor = a.clone().add(wholeMonthDiff, 'months');
  let anchor2: MomentTemporal;
  let adjust: number;
  if ((b as any) - anchor < 0) {
    anchor2 = a.clone().add(wholeMonthDiff - 1, 'months');
    adjust = ((b as any) - anchor) / (anchor - (anchor2 as any));
  } else {
    anchor2 = a.clone().add(wholeMonthDiff + 1, 'months');
    adjust = ((b as any) - anchor) / ((anchor2 as any) - anchor);
  }
  return -(wholeMonthDiff + adjust) || 0;
}

function isMomentInputObject(input: any): boolean {
  const objectTest = isObject(input) && !isObjectEmpty(input);
  const properties = [
    'years', 'year', 'y', 'months', 'month', 'M', 'days', 'day', 'd', 'dates', 'date', 'D',
    'hours', 'hour', 'h', 'minutes', 'minute', 'm', 'seconds', 'second', 's',
    'milliseconds', 'millisecond', 'ms',
  ];
  let propertyTest = false;
  for (const p of properties) propertyTest = propertyTest || Object.prototype.hasOwnProperty.call(input, p);
  return objectTest && propertyTest;
}

function isNumberOrStringArray(input: any): boolean {
  const arrayTest = Array.isArray(input);
  let dataTypeTest = false;
  if (arrayTest) dataTypeTest = input.filter((item: any) => !isNumber(item) && isString(input)).length === 0;
  return arrayTest && dataTypeTest;
}

function isMomentInput(input: any): boolean {
  return (
    isMoment(input) || isDate(input) || isString(input) || isNumber(input) ||
    isNumberOrStringArray(input) || isMomentInputObject(input) || input === null || input === undefined
  );
}

function isCalendarSpec(input: any): boolean {
  const objectTest = isObject(input) && !isObjectEmpty(input);
  let propertyTest = false;
  for (const p of ['sameDay', 'nextDay', 'lastDay', 'nextWeek', 'lastWeek', 'sameElse']) {
    propertyTest = propertyTest || Object.prototype.hasOwnProperty.call(input, p);
  }
  return objectTest && propertyTest;
}

hooks.calendarFormat = function getCalendarFormat(myMoment: any, now: any): string {
  const diff = myMoment.diff(now, 'days', true);
  return diff < -6 ? 'sameElse' : diff < -1 ? 'lastWeek' : diff < 0 ? 'lastDay' : diff < 1 ? 'sameDay' : diff < 2 ? 'nextDay' : diff < 7 ? 'nextWeek' : 'sameElse';
};

/**
 * moment's addSubtract: months and days move the wall clock, milliseconds
 * move the instant. In zone mode the offset is re-resolved afterwards, keeping
 * the wall clock when days or months changed (moment-timezone semantics).
 */
export function addSubtract(mom: MomentTemporal, duration: any, isAdding: number, updateOffset?: boolean): void {
  const milliseconds = duration._milliseconds;
  const days = absRound(duration._days);
  const months = absRound(duration._months);
  if (!mom.isValid()) return;
  updateOffset = updateOffset == null ? true : updateOffset;
  if (months) mom._setMonthRaw(mom._get('Month') + months * isAdding);
  if (days) mom._setRaw('Date', mom._get('Date') + days * isAdding);
  if (milliseconds) mom._t = timeClip(mom._t + milliseconds * isAdding);
  if (updateOffset) mom._mtUpdateOffset(!!(days || months));
}

function createAdder(direction: number, name: string) {
  return function (this: MomentTemporal, val: any, period: any): MomentTemporal {
    if (period !== null && !isNaN(+period)) {
      // moment's deprecated inverted signature: add('days', 1)
      hooksDeprecateSimple(
        name,
        'moment().' + name + '(period, number) is deprecated. Please use moment().' + name +
          '(number, period). See http://momentjs.com/guides/#/warnings/add-inverted-param/ for more info.',
      );
      const tmp = val;
      val = period;
      period = tmp;
    }
    const dur = createDuration(val, period);
    addSubtract(this, dur, direction);
    return this;
  };
}

export class MomentTemporal {
  [key: string]: any;

  declare _t: number;
  declare _isUTC: boolean;
  declare _offset: number;
  declare _z: any;

  constructor(config: any) {
    copyConfig(this, config);
    const t = config instanceof MomentTemporal ? config._t : config._d;
    this._t = t == null ? NaN : timeClip(+t);
    if (!this.isValid()) this._t = NaN;
    if (updateInProgress === false) {
      updateInProgress = true;
      try {
        this._mtUpdateOffset(false);
      } finally {
        updateInProgress = false;
      }
    }
  }

  /** Convert a moment instance from the real moment package. */
  static _fromForeign(raw: any): MomentTemporal {
    const c: any = {};
    for (const k of ['_isAMomentObject', '_i', '_f', '_l', '_strict', '_tzm', '_isUTC', '_offset', '_a', '_pf']) {
      if (!isUndefined(raw[k])) c[k] = raw[k];
    }
    if (c._pf) c._pf = extend({}, c._pf);
    if (raw._locale && raw._locale._abbr) c._locale = getLocale(raw._locale._abbr);
    c._z = raw._z ? getZone(raw._z.name) : null;
    let valid = false;
    try {
      valid = typeof raw.isValid === 'function' ? raw.isValid() : true;
    } catch {
      valid = false;
    }
    c._d = valid ? +raw.valueOf() : NaN;
    return new MomentTemporal(c);
  }

  // --- Engine primitives ---------------------------------------------------

  /** Current offset in ms east of UTC. */
  _offsetMs(): number {
    if (this._isUTC) return Math.round((this._offset || 0) * MS_PER_MINUTE);
    if (this._lcT !== this._t) {
      this._lcT = this._t;
      this._lcO = offsetMsAt(hostZone(), this._t);
    }
    return this._lcO;
  }

  /** Wall-clock time as a UTC-encoded epoch (moment's "shifted" date). */
  _wallMs(): number {
    return this._t + this._offsetMs();
  }

  _wall(): Date {
    return new Date(this._wallMs());
  }

  /** Store a new wall-clock time without re-resolving the zone offset. */
  _storeWall(wallMs: number): void {
    if (!this._isUTC) this._t = localWallToEpoch(wallMs);
    else this._t = timeClip(wallMs - this._offsetMs());
  }

  /** moment's get(mom, unit). */
  _get(unit: string): number {
    if (!this.isValid()) return NaN;
    const d = this._wall();
    switch (unit) {
      case 'Milliseconds': return d.getUTCMilliseconds();
      case 'Seconds': return d.getUTCSeconds();
      case 'Minutes': return d.getUTCMinutes();
      case 'Hours': return d.getUTCHours();
      case 'Date': return d.getUTCDate();
      case 'Day': return d.getUTCDay();
      case 'Month': return d.getUTCMonth();
      case 'FullYear': return d.getUTCFullYear();
      default: return NaN;
    }
  }

  /** moment's set$1(mom, unit, value). */
  _setRaw(unit: string, value: any): void {
    if (!this.isValid() || isNaN(value)) return;
    const d = this._wall();
    switch (unit) {
      case 'Milliseconds': d.setUTCMilliseconds(value); break;
      case 'Seconds': d.setUTCSeconds(value); break;
      case 'Minutes': d.setUTCMinutes(value); break;
      case 'Hours': d.setUTCHours(value); break;
      case 'Date': d.setUTCDate(value); break;
      case 'FullYear': {
        const month = this.month();
        let date = this.date();
        date = date === 29 && month === 1 && !isLeapYear(value) ? 28 : date;
        d.setUTCFullYear(value, month, date);
        break;
      }
      default: return;
    }
    this._storeWall(d.getTime());
  }

  /** moment's setMonth(mom, value). */
  _setMonthRaw(value: any): void {
    if (!this.isValid()) return;
    if (typeof value === 'string') {
      if (/^\d+$/.test(value)) {
        value = toInt(value);
      } else {
        value = this.localeData().monthsParse(value);
        if (!isNumber(value)) return;
      }
    }
    const month = value;
    let date = this.date();
    date = date < 29 ? date : Math.min(date, daysInMonth(this.year(), month));
    const d = this._wall();
    d.setUTCMonth(month, date);
    this._storeWall(d.getTime());
  }

  /**
   * Internal utcOffset setter: moment's getSetOffset. With keepLocalTime the
   * wall clock is kept and the instant moves; otherwise the instant is kept.
   *
   * moment's getSetOffset re-runs updateOffset after a keepLocalTime change,
   * but moment-timezone clears `_z` for the duration of that call, so the
   * re-run never changes anything. Not re-running reproduces that exactly
   * (including moment-timezone's wall times inside DST gaps after add/set).
   */
  _setOffsetCore(input: number, keepLocalTime?: boolean): void {
    if (keepLocalTime) {
      // From local mode moment shifts by getTimezoneOffset() (whole minutes),
      // not by the exact offset; the same arithmetic is used here.
      const wall = this._isUTC ? this._wallMs() : this._t + getDateOffset(this) * MS_PER_MINUTE;
      this._isUTC = true;
      this._offset = input;
      this._t = timeClip(wall - Math.round(input * MS_PER_MINUTE));
    } else {
      this._isUTC = true;
      this._offset = input;
    }
  }

  /**
   * moment-timezone's updateOffset hook: applies tz.setDefault to freshly
   * parsed instances and keeps `_offset` in sync with the zone after every
   * change. The offset itself comes from Temporal.
   */
  _mtUpdateOffset(keepTime?: boolean): void {
    const zone = hooks.defaultZone;
    if (this._z === undefined) {
      if (zone && needsOffset(this) && !this._isUTC && this.isValid()) {
        const a = this._a;
        const wall = utcDateMs(a[0], a[1], a[2], a[3], a[4], a[5], a[6]);
        this._isUTC = true;
        this._offset = 0;
        this._t = timeClip(wall + zone.parse(wall) * MS_PER_MINUTE);
      }
      this._z = zone;
    }
    if (this._z && this.isValid()) {
      const z = this._z;
      this._setOffsetCore(zoneOffsetMinutes(z, this._t), keepTime);
      this._z = z;
    }
  }

  // --- Validity / cloning ----------------------------------------------------

  isValid(): boolean {
    return isValidConfig(this);
  }

  parsingFlags(): any {
    return extend({}, getParsingFlags(this));
  }

  invalidAt(): number {
    return getParsingFlags(this).overflow;
  }

  creationData(): any {
    return { input: this._i, format: this._f, locale: this._locale, isUTC: this._isUTC, strict: this._strict };
  }

  clone(): MomentTemporal {
    return new MomentTemporal(this);
  }

  /** Read-only view of moment's `_d` (shifted in UTC/offset/zone mode, as in moment). */
  get _d(): Date {
    return new Date(this._isUTC ? this._wallMs() : this._t);
  }

  // --- Get / set -------------------------------------------------------------

  get(units: any): any {
    units = normalizeUnits(units);
    if (isFunction(this[units])) return this[units]();
    return this;
  }

  set(units: any, value?: any): any {
    if (typeof units === 'object') {
      units = normalizeObjectUnits(units);
      const prioritized = getPrioritizedUnits(units);
      for (const p of prioritized) this[p.unit](units[p.unit]);
    } else {
      units = normalizeUnits(units);
      if (isFunction(this[units])) return this[units](value);
    }
    return this;
  }

  year(value?: any): any {
    if (value != null) {
      this._setRaw('FullYear', value);
      this._mtUpdateOffset(true);
      return this;
    }
    return this._get('FullYear');
  }

  month(value?: any): any {
    if (value != null) {
      this._setMonthRaw(value);
      this._mtUpdateOffset(true);
      return this;
    }
    return this._get('Month');
  }

  date(value?: any): any {
    if (value != null) {
      this._setRaw('Date', value);
      this._mtUpdateOffset(true);
      return this;
    }
    return this._get('Date');
  }

  hour(value?: any): any {
    if (value != null) {
      this._setRaw('Hours', value);
      this._mtUpdateOffset(true);
      return this;
    }
    return this._get('Hours');
  }

  minute(value?: any): any {
    if (value != null) {
      this._setRaw('Minutes', value);
      this._mtUpdateOffset(false);
      return this;
    }
    return this._get('Minutes');
  }

  second(value?: any): any {
    if (value != null) {
      this._setRaw('Seconds', value);
      this._mtUpdateOffset(false);
      return this;
    }
    return this._get('Seconds');
  }

  millisecond(value?: any): any {
    if (value != null) {
      this._setRaw('Milliseconds', value);
      this._mtUpdateOffset(false);
      return this;
    }
    return this._get('Milliseconds');
  }

  day(input?: any): any {
    if (!this.isValid()) return input != null ? this : NaN;
    const day = this._get('Day');
    if (input != null) {
      input = parseWeekday(input, this.localeData());
      return this.add(input - day, 'd');
    }
    return day;
  }

  weekday(input?: any): any {
    if (!this.isValid()) return input != null ? this : NaN;
    const weekday = (this.day() + 7 - this.localeData()._week.dow) % 7;
    return input == null ? weekday : this.add(input - weekday, 'd');
  }

  isoWeekday(input?: any): any {
    if (!this.isValid()) return input != null ? this : NaN;
    if (input != null) {
      const weekday = parseIsoWeekday(input, this.localeData());
      return this.day(this.day() % 7 ? weekday : weekday - 7);
    }
    return this.day() || 7;
  }

  dayOfYear(input?: any): any {
    const dayOfYear = Math.round(((this.clone().startOf('day') as any) - (this.clone().startOf('year') as any)) / 864e5) + 1;
    return input == null ? dayOfYear : this.add(input - dayOfYear, 'd');
  }

  quarter(input?: any): any {
    return input == null ? Math.ceil((this.month() + 1) / 3) : this.month((input - 1) * 3 + (this.month() % 3));
  }

  week(input?: any): any {
    const week = this.localeData().week(this);
    return input == null ? week : this.add((input - week) * 7, 'd');
  }

  isoWeek(input?: any): any {
    const week = weekOfYear(this, 1, 4).week;
    return input == null ? week : this.add((input - week) * 7, 'd');
  }

  private _getSetWeekYearHelper(input: any, week: number, weekday: number, dow: number, doy: number): any {
    if (input == null) return weekOfYear(this, dow, doy).year;
    const weeksTarget = weeksInYear(input, dow, doy);
    if (week > weeksTarget) week = weeksTarget;
    const dayOfYearData = dayOfYearFromWeeks(input, week, weekday, dow, doy);
    const date = new Date(utcDateMs(dayOfYearData.year, 0, dayOfYearData.dayOfYear));
    this.year(date.getUTCFullYear());
    this.month(date.getUTCMonth());
    this.date(date.getUTCDate());
    return this;
  }

  weekYear(input?: any): any {
    return this._getSetWeekYearHelper(
      input, this.week(), this.weekday() + this.localeData()._week.dow,
      this.localeData()._week.dow, this.localeData()._week.doy,
    );
  }

  isoWeekYear(input?: any): any {
    return this._getSetWeekYearHelper(input, this.isoWeek(), this.isoWeekday(), 1, 4);
  }

  weeksInYear(): number {
    const weekInfo = this.localeData()._week;
    return weeksInYear(this.year(), weekInfo.dow, weekInfo.doy);
  }

  weeksInWeekYear(): number {
    const weekInfo = this.localeData()._week;
    return weeksInYear(this.weekYear(), weekInfo.dow, weekInfo.doy);
  }

  isoWeeksInYear(): number {
    return weeksInYear(this.year(), 1, 4);
  }

  isoWeeksInISOWeekYear(): number {
    return weeksInYear(this.isoWeekYear(), 1, 4);
  }

  daysInMonth(): number {
    return daysInMonth(this.year(), this.month());
  }

  isLeapYear(): boolean {
    return isLeapYear(this.year());
  }

  // --- Eras ---

  private _eraFind(): any {
    const eras = this.localeData().eras();
    const val = this.clone().startOf('day').valueOf();
    for (const era of eras) {
      if ((era.since <= val && val <= era.until) || (era.until <= val && val <= era.since)) return era;
    }
    return null;
  }

  eraName(): string {
    const era = this._eraFind();
    return era ? era.name : '';
  }

  eraNarrow(): string {
    const era = this._eraFind();
    return era ? era.narrow : '';
  }

  eraAbbr(): string {
    const era = this._eraFind();
    return era ? era.abbr : '';
  }

  eraYear(): number {
    const eras = this.localeData().eras();
    const val = this.clone().startOf('day').valueOf();
    for (const era of eras) {
      const dir = era.since <= era.until ? +1 : -1;
      if ((era.since <= val && val <= era.until) || (era.until <= val && val <= era.since)) {
        return (this.year() - hooks(era.since).year()) * dir + era.offset;
      }
    }
    return this.year();
  }

  // --- Manipulate ------------------------------------------------------------

  startOf(units: any): this {
    units = normalizeUnits(units);
    if (units === undefined || units === 'millisecond' || !this.isValid()) return this;
    const isUTC = this._isUTC;
    const startOfDate = (y: number, m: number, d: number): number =>
      isUTC ? utcDateMs(y, m, d) : localWallToEpoch(utcDateMs(y, m, d));
    let time = NaN;
    switch (units) {
      case 'year': time = startOfDate(this.year(), 0, 1); break;
      case 'quarter': time = startOfDate(this.year(), this.month() - (this.month() % 3), 1); break;
      case 'month': time = startOfDate(this.year(), this.month(), 1); break;
      case 'week': time = startOfDate(this.year(), this.month(), this.date() - this.weekday()); break;
      case 'isoWeek': time = startOfDate(this.year(), this.month(), this.date() - (this.isoWeekday() - 1)); break;
      case 'day':
      case 'date': time = startOfDate(this.year(), this.month(), this.date()); break;
      case 'hour':
        time = isUTC ? this._wallMs() : this._t;
        time -= mod(time + (isUTC ? 0 : this.utcOffset() * MS_PER_MINUTE), MS_PER_HOUR);
        break;
      case 'minute':
        time = isUTC ? this._wallMs() : this._t;
        time -= mod(time, MS_PER_MINUTE);
        break;
      case 'second':
        time = isUTC ? this._wallMs() : this._t;
        time -= mod(time, MS_PER_SECOND);
        break;
    }
    this._t = isUTC ? timeClip(time - this._offsetMs()) : timeClip(time);
    this._mtUpdateOffset(true);
    return this;
  }

  endOf(units: any): this {
    units = normalizeUnits(units);
    if (units === undefined || units === 'millisecond' || !this.isValid()) return this;
    const isUTC = this._isUTC;
    const startOfDate = (y: number, m: number, d: number): number =>
      isUTC ? utcDateMs(y, m, d) : localWallToEpoch(utcDateMs(y, m, d));
    let time = NaN;
    switch (units) {
      case 'year': time = startOfDate(this.year() + 1, 0, 1) - 1; break;
      case 'quarter': time = startOfDate(this.year(), this.month() - (this.month() % 3) + 3, 1) - 1; break;
      case 'month': time = startOfDate(this.year(), this.month() + 1, 1) - 1; break;
      case 'week': time = startOfDate(this.year(), this.month(), this.date() - this.weekday() + 7) - 1; break;
      case 'isoWeek': time = startOfDate(this.year(), this.month(), this.date() - (this.isoWeekday() - 1) + 7) - 1; break;
      case 'day':
      case 'date': time = startOfDate(this.year(), this.month(), this.date() + 1) - 1; break;
      case 'hour':
        time = isUTC ? this._wallMs() : this._t;
        time += MS_PER_HOUR - mod(time + (isUTC ? 0 : this.utcOffset() * MS_PER_MINUTE), MS_PER_HOUR) - 1;
        break;
      case 'minute':
        time = isUTC ? this._wallMs() : this._t;
        time += MS_PER_MINUTE - mod(time, MS_PER_MINUTE) - 1;
        break;
      case 'second':
        time = isUTC ? this._wallMs() : this._t;
        time += MS_PER_SECOND - mod(time, MS_PER_SECOND) - 1;
        break;
    }
    this._t = isUTC ? timeClip(time - this._offsetMs()) : timeClip(time);
    this._mtUpdateOffset(true);
    return this;
  }

  // --- Offsets / zones -------------------------------------------------------

  utcOffset(input?: any, keepLocalTime?: boolean, keepMinutes?: boolean): any {
    // moment-timezone: any explicit offset clears the zone.
    if (arguments.length > 0) this._z = null;
    const offset = this._offset || 0;
    if (!this.isValid()) return input != null ? this : NaN;
    if (input != null) {
      if (typeof input === 'string') {
        input = offsetFromString(matchShortOffset, input);
        if (input === null) return this;
      } else if (Math.abs(input) < 16 && !keepMinutes) {
        input = input * 60;
      }
      this._setOffsetCore(input, keepLocalTime);
      return this;
    }
    return this._isUTC ? offset : getDateOffset(this);
  }

  zone(input?: any, keepLocalTime?: boolean): any {
    if (input != null) {
      if (typeof input !== 'string') input = -input;
      this.utcOffset(input, keepLocalTime);
      return this;
    }
    return -this.utcOffset();
  }

  utc(keepLocalTime?: boolean): this {
    this._z = null;
    return this.utcOffset(0, keepLocalTime);
  }

  local(keepLocalTime?: boolean): this {
    this._z = null;
    if (this._isUTC) {
      this.utcOffset(0, keepLocalTime);
      this._isUTC = false;
      if (keepLocalTime) this.subtract(getDateOffset(this), 'm');
    }
    return this;
  }

  parseZone(): this {
    if (this._tzm != null) {
      this.utcOffset(this._tzm, false, true);
    } else if (typeof this._i === 'string') {
      const tZone = offsetFromString(matchOffset, this._i);
      if (tZone != null) this.utcOffset(tZone);
      else this.utcOffset(0, true);
    }
    return this;
  }

  tz(name?: any, keepTime?: boolean): any {
    if (name) {
      if (typeof name !== 'string') {
        throw new Error('Time zone name must be a string, got ' + name + ' [' + typeof name + ']');
      }
      this._z = getZone(name);
      if (this._z) {
        this._mtUpdateOffset(keepTime);
      } else if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error('Moment Timezone has no data for ' + name + '. See http://momentjs.com/timezone/docs/#/data-loading/.');
      }
      return this;
    }
    if (this._z) return this._z.name;
    return undefined;
  }

  hasAlignedHourOffset(input?: any): boolean {
    if (!this.isValid()) return false;
    input = input ? createLocal(input).utcOffset() : 0;
    return (this.utcOffset() - input) % 60 === 0;
  }

  isDST(): boolean {
    return this.utcOffset() > this.clone().month(0).utcOffset() || this.utcOffset() > this.clone().month(5).utcOffset();
  }

  isLocal(): boolean {
    return this.isValid() ? !this._isUTC : false;
  }

  isUtcOffset(): boolean {
    return this.isValid() ? this._isUTC : false;
  }

  isUtc(): boolean {
    return this.isValid() ? this._isUTC && this._offset === 0 : false;
  }

  isUTC(): boolean {
    return this.isUtc();
  }

  zoneAbbr(): string {
    if (this._z) return this._z.abbr(this);
    return this._isUTC ? 'UTC' : '';
  }

  zoneName(): string {
    if (this._z) return this._z.abbr(this);
    return this._isUTC ? 'Coordinated Universal Time' : '';
  }

  // --- Query -----------------------------------------------------------------

  isAfter(input?: any, units?: any): boolean {
    const localInput = isMoment(input) ? input : createLocal(input);
    if (!(this.isValid() && localInput.isValid())) return false;
    units = normalizeUnits(units) || 'millisecond';
    if (units === 'millisecond') return this.valueOf() > localInput.valueOf();
    return localInput.valueOf() < this.clone().startOf(units).valueOf();
  }

  isBefore(input?: any, units?: any): boolean {
    const localInput = isMoment(input) ? input : createLocal(input);
    if (!(this.isValid() && localInput.isValid())) return false;
    units = normalizeUnits(units) || 'millisecond';
    if (units === 'millisecond') return this.valueOf() < localInput.valueOf();
    return this.clone().endOf(units).valueOf() < localInput.valueOf();
  }

  isBetween(from: any, to: any, units?: any, inclusivity?: string): boolean {
    const localFrom = isMoment(from) ? from : createLocal(from);
    const localTo = isMoment(to) ? to : createLocal(to);
    if (!(this.isValid() && localFrom.isValid() && localTo.isValid())) return false;
    inclusivity = inclusivity || '()';
    return (
      (inclusivity[0] === '(' ? this.isAfter(localFrom, units) : !this.isBefore(localFrom, units)) &&
      (inclusivity[1] === ')' ? this.isBefore(localTo, units) : !this.isAfter(localTo, units))
    );
  }

  isSame(input?: any, units?: any): boolean {
    const localInput = isMoment(input) ? input : createLocal(input);
    if (!(this.isValid() && localInput.isValid())) return false;
    units = normalizeUnits(units) || 'millisecond';
    if (units === 'millisecond') return this.valueOf() === localInput.valueOf();
    const inputMs = localInput.valueOf();
    return this.clone().startOf(units).valueOf() <= inputMs && inputMs <= this.clone().endOf(units).valueOf();
  }

  isSameOrAfter(input?: any, units?: any): boolean {
    return this.isSame(input, units) || this.isAfter(input, units);
  }

  isSameOrBefore(input?: any, units?: any): boolean {
    return this.isSame(input, units) || this.isBefore(input, units);
  }

  diff(input: any, units?: any, asFloat?: boolean): number {
    if (!this.isValid()) return NaN;
    const that = cloneWithOffset(input, this);
    if (!that.isValid()) return NaN;
    const zoneDelta = (that.utcOffset() - this.utcOffset()) * 6e4;
    units = normalizeUnits(units);
    // moment subtracts the moments themselves (valueOf); `any` lets TypeScript allow it.
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self: any = this;
    const other: any = that;
    let output: number;
    switch (units) {
      case 'year': output = monthDiff(this, that) / 12; break;
      case 'month': output = monthDiff(this, that); break;
      case 'quarter': output = monthDiff(this, that) / 3; break;
      case 'second': output = (self - other) / 1e3; break;
      case 'minute': output = (self - other) / 6e4; break;
      case 'hour': output = (self - other) / 36e5; break;
      case 'day': output = (self - other - zoneDelta) / 864e5; break;
      case 'week': output = (self - other - zoneDelta) / 6048e5; break;
      default: output = self - other;
    }
    return asFloat ? output : absFloor(output);
  }

  // --- Display ---------------------------------------------------------------

  format(inputString?: string): string {
    if (!inputString) inputString = this.isUtc() ? hooks.defaultFormatUtc : hooks.defaultFormat;
    const output = formatMoment(this, inputString as string);
    return this.localeData().postformat(output);
  }

  from(time: any, withoutSuffix?: boolean): string {
    if (this.isValid() && ((isMoment(time) && time.isValid()) || createLocal(time).isValid())) {
      return createDuration({ to: this, from: time }).locale(this.locale()).humanize(!withoutSuffix);
    }
    return this.localeData().invalidDate();
  }

  fromNow(withoutSuffix?: boolean): string {
    return this.from(createLocal(), withoutSuffix);
  }

  to(time: any, withoutSuffix?: boolean): string {
    if (this.isValid() && ((isMoment(time) && time.isValid()) || createLocal(time).isValid())) {
      return createDuration({ from: this, to: time }).locale(this.locale()).humanize(!withoutSuffix);
    }
    return this.localeData().invalidDate();
  }

  toNow(withoutSuffix?: boolean): string {
    return this.to(createLocal(), withoutSuffix);
  }

  calendar(time?: any, formats?: any): string {
    if (arguments.length === 1) {
      if (!arguments[0]) {
        time = undefined;
        formats = undefined;
      } else if (isMomentInput(arguments[0])) {
        time = arguments[0];
        formats = undefined;
      } else if (isCalendarSpec(arguments[0])) {
        formats = arguments[0];
        time = undefined;
      }
    }
    const now = time || createLocal();
    const sod = cloneWithOffset(now, this).startOf('day');
    const format = hooks.calendarFormat(this, sod) || 'sameElse';
    const output = formats && (isFunction(formats[format]) ? formats[format].call(this, now) : formats[format]);
    return this.format(output || this.localeData().calendar(format, this, createLocal(now)));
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

  // --- Conversion ------------------------------------------------------------

  valueOf(): number {
    return this._t;
  }

  unix(): number {
    return Math.floor(this.valueOf() / 1000);
  }

  toDate(): Date {
    return new Date(this.valueOf());
  }

  toArray(): number[] {
    return [this.year(), this.month(), this.date(), this.hour(), this.minute(), this.second(), this.millisecond()];
  }

  toObject(): any {
    return {
      years: this.year(),
      months: this.month(),
      date: this.date(),
      hours: this.hours(),
      minutes: this.minutes(),
      seconds: this.seconds(),
      milliseconds: this.milliseconds(),
    };
  }

  toJSON(): string | null {
    return this.isValid() ? this.toISOString() : null;
  }

  toISOString(keepOffset?: boolean): string | null {
    if (!this.isValid()) return null;
    const utc = keepOffset !== true;
    const m = utc ? this.clone().utc() : this;
    if (m.year() < 0 || m.year() > 9999) {
      return formatMoment(m, utc ? 'YYYYYY-MM-DD[T]HH:mm:ss.SSS[Z]' : 'YYYYYY-MM-DD[T]HH:mm:ss.SSSZ');
    }
    if (utc) return this.toDate().toISOString();
    return new Date(this.valueOf() + this.utcOffset() * 60 * 1000).toISOString().replace('Z', formatMoment(m, 'Z'));
  }

  toString(): string {
    return this.clone().locale('en').format('ddd MMM DD YYYY HH:mm:ss [GMT]ZZ');
  }

  inspect(): string {
    if (!this.isValid()) return 'moment.invalid(/* ' + this._i + ' */)';
    let func = 'moment';
    let zone = '';
    if (!this.isLocal()) {
      func = this.utcOffset() === 0 ? 'moment.utc' : 'moment.parseZone';
      zone = 'Z';
    }
    const prefix = '[' + func + '("]';
    const year = 0 <= this.year() && this.year() <= 9999 ? 'YYYY' : 'YYYYYY';
    const datetime = '-MM-DD[T]HH:mm:ss.SSS';
    const suffix = zone + '[")]';
    return this.format(prefix + year + datetime + suffix);
  }

  /** Access to the underlying Temporal.ZonedDateTime (not part of moment's API). */
  toTemporal(): any {
    if (!this.isValid()) return null;
    const tz = this._z ? this._z.name : this._isUTC ? (this._offset ? offsetIdFor(this._offset) : 'UTC') : hostZone();
    return getTemporalNs().Instant.fromEpochMilliseconds(this._t).toZonedDateTimeISO(tz);
  }
}

// --- Prototype aliases and deprecated accessors (as in moment) ----------------

const proto: any = MomentTemporal.prototype;

proto.add = createAdder(1, 'add');
proto.subtract = createAdder(-1, 'subtract');
proto.quarters = proto.quarter;
proto.weeks = proto.week;
proto.isoWeeks = proto.isoWeek;
proto.days = proto.day;
proto.hours = proto.hour;
proto.minutes = proto.minute;
proto.seconds = proto.second;
proto.milliseconds = proto.millisecond;

proto.dates = deprecate('dates accessor is deprecated. Use date instead.', proto.date);
proto.months = deprecate('months accessor is deprecated. Use month instead', proto.month);
proto.years = deprecate('years accessor is deprecated. Use year instead', proto.year);
proto.zone = deprecate(
  'moment().zone is deprecated, use moment().utcOffset instead. http://momentjs.com/guides/#/warnings/zone/',
  proto.zone,
);
proto.isDSTShifted = deprecate(
  'isDSTShifted is deprecated. See http://momentjs.com/guides/#/warnings/dst-shifted/ for more information',
  function (this: MomentTemporal) {
    if (!isUndefined(this._isDSTShifted)) return this._isDSTShifted;
    let c: any = {};
    copyConfig(c, this);
    c = prepareConfig(c);
    if (c._a) {
      const other = c._isUTC ? createUTC(c._a) : createLocal(c._a);
      this._isDSTShifted = this.isValid() && compareArraysLoose(c._a, other.toArray()) > 0;
    } else {
      this._isDSTShifted = false;
    }
    return this._isDSTShifted;
  },
);
proto.lang = deprecate(
  'moment().lang() is deprecated. Instead, use moment().localeData() to get the language configuration. Use moment().locale() to change languages.',
  function (this: MomentTemporal, key?: any) {
    return key === undefined ? this.localeData() : this.locale(key);
  },
);
proto.min = deprecate(
  'moment().min is deprecated, use moment.max instead. http://momentjs.com/guides/#/warnings/min-max/',
  function (this: MomentTemporal, ...args: any[]) {
    const other = createLocal(...args);
    if (this.isValid() && other.isValid()) return other < this ? this : other;
    return createInvalid();
  },
);
proto.max = deprecate(
  'moment().max is deprecated, use moment.min instead. http://momentjs.com/guides/#/warnings/min-max/',
  function (this: MomentTemporal, ...args: any[]) {
    const other = createLocal(...args);
    if (this.isValid() && other.isValid()) return other > this ? this : other;
    return createInvalid();
  },
);
if (typeof Symbol !== 'undefined' && Symbol.for != null) {
  proto[Symbol.for('nodejs.util.inspect.custom')] = function (this: MomentTemporal) {
    return 'Moment<' + this.format() + '>';
  };
}

