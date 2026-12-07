/**
 * Locales — a port of moment 2.30.1's Locale class and registry.
 *
 * Because the Locale API is moment's own, `moment.defineLocale(name, cfg)`
 * and `moment.updateLocale(name, cfg)` accept the same config objects that
 * moment's locale files use, and produce identical output.
 *
 * Resolution order for a locale key that is not registered yet:
 *   1. moment's locale registry, through the optional bridge installed by
 *      the CJS/UMD entry (raw moment is already loaded there). In Node this
 *      also auto-loads `moment/locale/<name>`, exactly as moment does, so the
 *      output is byte-identical.
 *   2. moment's substring fallback ('en-us' → 'en').
 *   3. A locale synthesized from Intl (month/weekday names, long date
 *      formats, week rules, relative time). This is the documented
 *      difference: Intl's strings, not moment's locale file.
 *   4. The global locale.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { hooks } from './hooks';
import {
  deprecateSimple, extend, hasOwnProp, isArray, isFunction, isObject,
  isUndefined, regexEscape, toInt,
} from './utils';
import { weekOfYear } from './weeks';
import { formattingTokens } from './format-core';
// Call-time only (cycle with parse.ts is safe).
import { createUTC } from './parse';

// --- Defaults (moment's baseConfig) ------------------------------------------

const defaultCalendar = {
  sameDay: '[Today at] LT',
  nextDay: '[Tomorrow at] LT',
  nextWeek: 'dddd [at] LT',
  lastDay: '[Yesterday at] LT',
  lastWeek: '[Last] dddd [at] LT',
  sameElse: 'L',
};

const defaultLongDateFormat = {
  LTS: 'h:mm:ss A',
  LT: 'h:mm A',
  L: 'MM/DD/YYYY',
  LL: 'MMMM D, YYYY',
  LLL: 'MMMM D, YYYY h:mm A',
  LLLL: 'dddd, MMMM D, YYYY h:mm A',
};

const defaultRelativeTime = {
  future: 'in %s', past: '%s ago',
  s: 'a few seconds', ss: '%d seconds',
  m: 'a minute', mm: '%d minutes',
  h: 'an hour', hh: '%d hours',
  d: 'a day', dd: '%d days',
  w: 'a week', ww: '%d weeks',
  M: 'a month', MM: '%d months',
  y: 'a year', yy: '%d years',
};

export const defaultLocaleMonths = 'January_February_March_April_May_June_July_August_September_October_November_December'.split('_');
export const defaultLocaleMonthsShort = 'Jan_Feb_Mar_Apr_May_Jun_Jul_Aug_Sep_Oct_Nov_Dec'.split('_');
export const defaultLocaleWeekdays = 'Sunday_Monday_Tuesday_Wednesday_Thursday_Friday_Saturday'.split('_');
export const defaultLocaleWeekdaysShort = 'Sun_Mon_Tue_Wed_Thu_Fri_Sat'.split('_');
const defaultLocaleWeekdaysMin = 'Su_Mo_Tu_We_Th_Fr_Sa'.split('_');

// any word (or two) characters or numbers including two/three word month in arabic.
export const matchWord =
  /[0-9]{0,256}['a-z -׿܀-퟿豈-﷏ﷰ-＇０-￯]{1,256}|[؀-ۿ/]{1,256}(\s*?[؀-ۿ]{1,256}){1,2}/i;

const MONTHS_IN_FORMAT = /D[oD]?(\[[^[\]]*\]|\s)+MMMM?/;
const defaultLocaleMeridiemParse = /[ap]\.?m?\.?/i;

const baseConfig: any = {
  calendar: defaultCalendar,
  longDateFormat: defaultLongDateFormat,
  invalidDate: 'Invalid date',
  ordinal: '%d',
  dayOfMonthOrdinalParse: /\d{1,2}/,
  relativeTime: defaultRelativeTime,
  months: defaultLocaleMonths,
  monthsShort: defaultLocaleMonthsShort,
  week: { dow: 0, doy: 6 },
  weekdays: defaultLocaleWeekdays,
  weekdaysMin: defaultLocaleWeekdaysMin,
  weekdaysShort: defaultLocaleWeekdaysShort,
  meridiemParse: defaultLocaleMeridiemParse,
};

function shiftWeekdays(ws: string[], n: number): string[] {
  return ws.slice(n, 7).concat(ws.slice(0, n));
}

function cmpLenRev(a: string, b: string): number {
  return b.length - a.length;
}

// --- Locale -------------------------------------------------------------------

export class Locale {
  [key: string]: any;

  constructor(config?: any) {
    if (config != null) this.set(config);
  }

  set(config: any): void {
    for (const i in config) {
      if (hasOwnProp(config, i)) {
        const prop = config[i];
        if (isFunction(prop)) this[i] = prop;
        else this['_' + i] = prop;
      }
    }
    this._config = config;
    this._dayOfMonthOrdinalParseLenient = new RegExp(
      (this._dayOfMonthOrdinalParse.source || this._ordinalParse.source) + '|' + /\d{1,2}/.source,
    );
  }

  calendar(key: string, mom: any, now: any): any {
    const output = this._calendar[key] || this._calendar['sameElse'];
    return isFunction(output) ? output.call(mom, now) : output;
  }

  longDateFormat(key: string): string {
    const format = this._longDateFormat[key];
    const formatUpper = this._longDateFormat[key.toUpperCase()];
    if (format || !formatUpper) return format;
    this._longDateFormat[key] = formatUpper
      .match(formattingTokens)
      .map((tok: string) => (tok === 'MMMM' || tok === 'MM' || tok === 'DD' || tok === 'dddd' ? tok.slice(1) : tok))
      .join('');
    return this._longDateFormat[key];
  }

  invalidDate(): string {
    return this._invalidDate;
  }

  ordinal(number: any, _token?: string): string {
    return this._ordinal.replace('%d', number);
  }

  preparse(string: string): string {
    return string;
  }

  postformat(string: string): string {
    return string;
  }

  relativeTime(number: number, withoutSuffix: boolean, string: string, isFuture: boolean): string {
    const output = this._relativeTime[string];
    return isFunction(output) ? output(number, withoutSuffix, string, isFuture) : output.replace(/%d/i, number);
  }

  pastFuture(diff: number, output: string): string {
    const format = this._relativeTime[diff > 0 ? 'future' : 'past'];
    return isFunction(format) ? format(output) : format.replace(/%s/i, output);
  }

  // --- Months ---

  months(m?: any, format?: string): any {
    if (!m) return isArray(this._months) ? this._months : this._months['standalone'];
    return isArray(this._months)
      ? this._months[m.month()]
      : this._months[(this._months.isFormat || MONTHS_IN_FORMAT).test(format) ? 'format' : 'standalone'][m.month()];
  }

  monthsShort(m?: any, format?: string): any {
    if (!m) return isArray(this._monthsShort) ? this._monthsShort : this._monthsShort['standalone'];
    return isArray(this._monthsShort)
      ? this._monthsShort[m.month()]
      : this._monthsShort[MONTHS_IN_FORMAT.test(format as string) ? 'format' : 'standalone'][m.month()];
  }

  private _handleStrictMonthParse(monthName: string, format: string, strict: boolean): number | null {
    const llc = monthName.toLocaleLowerCase();
    if (!this._monthsParse) {
      this._monthsParse = [];
      this._longMonthsParse = [];
      this._shortMonthsParse = [];
      for (let i = 0; i < 12; ++i) {
        const mom = createUTC([2000, i]);
        this._shortMonthsParse[i] = this.monthsShort(mom, '').toLocaleLowerCase();
        this._longMonthsParse[i] = this.months(mom, '').toLocaleLowerCase();
      }
    }
    let ii: number;
    if (strict) {
      ii = (format === 'MMM' ? this._shortMonthsParse : this._longMonthsParse).indexOf(llc);
      return ii !== -1 ? ii : null;
    }
    if (format === 'MMM') {
      ii = this._shortMonthsParse.indexOf(llc);
      if (ii !== -1) return ii;
      ii = this._longMonthsParse.indexOf(llc);
      return ii !== -1 ? ii : null;
    }
    ii = this._longMonthsParse.indexOf(llc);
    if (ii !== -1) return ii;
    ii = this._shortMonthsParse.indexOf(llc);
    return ii !== -1 ? ii : null;
  }

  monthsParse(monthName: string, format?: string, strict?: boolean): number | null | undefined {
    if (this._monthsParseExact) return this._handleStrictMonthParse(monthName, format as string, !!strict);
    if (!this._monthsParse) {
      this._monthsParse = [];
      this._longMonthsParse = [];
      this._shortMonthsParse = [];
    }
    for (let i = 0; i < 12; i++) {
      const mom = createUTC([2000, i]);
      if (strict && !this._longMonthsParse[i]) {
        this._longMonthsParse[i] = new RegExp('^' + this.months(mom, '').replace('.', '') + '$', 'i');
        this._shortMonthsParse[i] = new RegExp('^' + this.monthsShort(mom, '').replace('.', '') + '$', 'i');
      }
      if (!strict && !this._monthsParse[i]) {
        const regex = '^' + this.months(mom, '') + '|^' + this.monthsShort(mom, '');
        this._monthsParse[i] = new RegExp(regex.replace('.', ''), 'i');
      }
      if (strict && format === 'MMMM' && this._longMonthsParse[i].test(monthName)) return i;
      else if (strict && format === 'MMM' && this._shortMonthsParse[i].test(monthName)) return i;
      else if (!strict && this._monthsParse[i].test(monthName)) return i;
    }
    return undefined;
  }

  private _computeMonthsParse(): void {
    const shortPieces: string[] = [];
    const longPieces: string[] = [];
    const mixedPieces: string[] = [];
    for (let i = 0; i < 12; i++) {
      const mom = createUTC([2000, i]);
      const shortP = regexEscape(this.monthsShort(mom, ''));
      const longP = regexEscape(this.months(mom, ''));
      shortPieces.push(shortP);
      longPieces.push(longP);
      mixedPieces.push(longP);
      mixedPieces.push(shortP);
    }
    shortPieces.sort(cmpLenRev);
    longPieces.sort(cmpLenRev);
    mixedPieces.sort(cmpLenRev);
    this._monthsRegex = new RegExp('^(' + mixedPieces.join('|') + ')', 'i');
    this._monthsShortRegex = this._monthsRegex;
    this._monthsStrictRegex = new RegExp('^(' + longPieces.join('|') + ')', 'i');
    this._monthsShortStrictRegex = new RegExp('^(' + shortPieces.join('|') + ')', 'i');
  }

  monthsShortRegex(isStrict: boolean): RegExp {
    if (this._monthsParseExact) {
      if (!hasOwnProp(this, '_monthsRegex')) this._computeMonthsParse();
      return isStrict ? this._monthsShortStrictRegex : this._monthsShortRegex;
    }
    if (!hasOwnProp(this, '_monthsShortRegex')) this._monthsShortRegex = matchWord;
    return this._monthsShortStrictRegex && isStrict ? this._monthsShortStrictRegex : this._monthsShortRegex;
  }

  monthsRegex(isStrict: boolean): RegExp {
    if (this._monthsParseExact) {
      if (!hasOwnProp(this, '_monthsRegex')) this._computeMonthsParse();
      return isStrict ? this._monthsStrictRegex : this._monthsRegex;
    }
    if (!hasOwnProp(this, '_monthsRegex')) this._monthsRegex = matchWord;
    return this._monthsStrictRegex && isStrict ? this._monthsStrictRegex : this._monthsRegex;
  }

  // --- Weeks ---

  week(mom: any): number {
    return weekOfYear(mom, this._week.dow, this._week.doy).week;
  }

  firstDayOfWeek(): number {
    return this._week.dow;
  }

  firstDayOfYear(): number {
    return this._week.doy;
  }

  // --- Weekdays ---

  weekdays(m?: any, format?: string): any {
    const weekdays = isArray(this._weekdays)
      ? this._weekdays
      : this._weekdays[m && m !== true && this._weekdays.isFormat.test(format) ? 'format' : 'standalone'];
    return m === true ? shiftWeekdays(weekdays, this._week.dow) : m ? weekdays[m.day()] : weekdays;
  }

  weekdaysShort(m?: any, _format?: string): any {
    return m === true ? shiftWeekdays(this._weekdaysShort, this._week.dow) : m ? this._weekdaysShort[m.day()] : this._weekdaysShort;
  }

  weekdaysMin(m?: any, _format?: string): any {
    return m === true ? shiftWeekdays(this._weekdaysMin, this._week.dow) : m ? this._weekdaysMin[m.day()] : this._weekdaysMin;
  }

  private _handleStrictWeekdayParse(weekdayName: string, format: string, strict: boolean): number | null {
    const llc = weekdayName.toLocaleLowerCase();
    if (!this._weekdaysParse) {
      this._weekdaysParse = [];
      this._shortWeekdaysParse = [];
      this._minWeekdaysParse = [];
      for (let i = 0; i < 7; ++i) {
        const mom = createUTC([2000, 1]).day(i);
        this._minWeekdaysParse[i] = this.weekdaysMin(mom, '').toLocaleLowerCase();
        this._shortWeekdaysParse[i] = this.weekdaysShort(mom, '').toLocaleLowerCase();
        this._weekdaysParse[i] = this.weekdays(mom, '').toLocaleLowerCase();
      }
    }
    const order: string[][] = format === 'dddd'
      ? [this._weekdaysParse, this._shortWeekdaysParse, this._minWeekdaysParse]
      : format === 'ddd'
        ? [this._shortWeekdaysParse, this._weekdaysParse, this._minWeekdaysParse]
        : [this._minWeekdaysParse, this._weekdaysParse, this._shortWeekdaysParse];
    if (strict) {
      const ii = order[0].indexOf(llc);
      return ii !== -1 ? ii : null;
    }
    for (const list of order) {
      const ii = list.indexOf(llc);
      if (ii !== -1) return ii;
    }
    return null;
  }

  weekdaysParse(weekdayName: string, format?: string, strict?: boolean): number | null | undefined {
    if (this._weekdaysParseExact) return this._handleStrictWeekdayParse(weekdayName, format as string, !!strict);
    if (!this._weekdaysParse) {
      this._weekdaysParse = [];
      this._minWeekdaysParse = [];
      this._shortWeekdaysParse = [];
      this._fullWeekdaysParse = [];
    }
    for (let i = 0; i < 7; i++) {
      const mom = createUTC([2000, 1]).day(i);
      if (strict && !this._fullWeekdaysParse[i]) {
        this._fullWeekdaysParse[i] = new RegExp('^' + this.weekdays(mom, '').replace('.', '\\.?') + '$', 'i');
        this._shortWeekdaysParse[i] = new RegExp('^' + this.weekdaysShort(mom, '').replace('.', '\\.?') + '$', 'i');
        this._minWeekdaysParse[i] = new RegExp('^' + this.weekdaysMin(mom, '').replace('.', '\\.?') + '$', 'i');
      }
      if (!this._weekdaysParse[i]) {
        const regex = '^' + this.weekdays(mom, '') + '|^' + this.weekdaysShort(mom, '') + '|^' + this.weekdaysMin(mom, '');
        this._weekdaysParse[i] = new RegExp(regex.replace('.', ''), 'i');
      }
      if (strict && format === 'dddd' && this._fullWeekdaysParse[i].test(weekdayName)) return i;
      else if (strict && format === 'ddd' && this._shortWeekdaysParse[i].test(weekdayName)) return i;
      else if (strict && format === 'dd' && this._minWeekdaysParse[i].test(weekdayName)) return i;
      else if (!strict && this._weekdaysParse[i].test(weekdayName)) return i;
    }
    return undefined;
  }

  private _computeWeekdaysParse(): void {
    const minPieces: string[] = [];
    const shortPieces: string[] = [];
    const longPieces: string[] = [];
    const mixedPieces: string[] = [];
    for (let i = 0; i < 7; i++) {
      const mom = createUTC([2000, 1]).day(i);
      const minp = regexEscape(this.weekdaysMin(mom, ''));
      const shortp = regexEscape(this.weekdaysShort(mom, ''));
      const longp = regexEscape(this.weekdays(mom, ''));
      minPieces.push(minp);
      shortPieces.push(shortp);
      longPieces.push(longp);
      mixedPieces.push(minp, shortp, longp);
    }
    minPieces.sort(cmpLenRev);
    shortPieces.sort(cmpLenRev);
    longPieces.sort(cmpLenRev);
    mixedPieces.sort(cmpLenRev);
    this._weekdaysRegex = new RegExp('^(' + mixedPieces.join('|') + ')', 'i');
    this._weekdaysShortRegex = this._weekdaysRegex;
    this._weekdaysMinRegex = this._weekdaysRegex;
    this._weekdaysStrictRegex = new RegExp('^(' + longPieces.join('|') + ')', 'i');
    this._weekdaysShortStrictRegex = new RegExp('^(' + shortPieces.join('|') + ')', 'i');
    this._weekdaysMinStrictRegex = new RegExp('^(' + minPieces.join('|') + ')', 'i');
  }

  weekdaysRegex(isStrict: boolean): RegExp {
    if (this._weekdaysParseExact) {
      if (!hasOwnProp(this, '_weekdaysRegex')) this._computeWeekdaysParse();
      return isStrict ? this._weekdaysStrictRegex : this._weekdaysRegex;
    }
    if (!hasOwnProp(this, '_weekdaysRegex')) this._weekdaysRegex = matchWord;
    return this._weekdaysStrictRegex && isStrict ? this._weekdaysStrictRegex : this._weekdaysRegex;
  }

  weekdaysShortRegex(isStrict: boolean): RegExp {
    if (this._weekdaysParseExact) {
      if (!hasOwnProp(this, '_weekdaysRegex')) this._computeWeekdaysParse();
      return isStrict ? this._weekdaysShortStrictRegex : this._weekdaysShortRegex;
    }
    if (!hasOwnProp(this, '_weekdaysShortRegex')) this._weekdaysShortRegex = matchWord;
    return this._weekdaysShortStrictRegex && isStrict ? this._weekdaysShortStrictRegex : this._weekdaysShortRegex;
  }

  weekdaysMinRegex(isStrict: boolean): RegExp {
    if (this._weekdaysParseExact) {
      if (!hasOwnProp(this, '_weekdaysRegex')) this._computeWeekdaysParse();
      return isStrict ? this._weekdaysMinStrictRegex : this._weekdaysMinRegex;
    }
    if (!hasOwnProp(this, '_weekdaysMinRegex')) this._weekdaysMinRegex = matchWord;
    return this._weekdaysMinStrictRegex && isStrict ? this._weekdaysMinStrictRegex : this._weekdaysMinRegex;
  }

  // --- Meridiem ---

  isPM(input: any): boolean {
    return (input + '').toLowerCase().charAt(0) === 'p';
  }

  meridiem(hours: number, _minutes: number, isLower: boolean): string {
    if (hours > 11) return isLower ? 'pm' : 'PM';
    return isLower ? 'am' : 'AM';
  }

  // --- Eras ---

  eras(_m?: any, _format?: string): any[] {
    const eras = this._eras || getLocale('en')._eras;
    for (let i = 0, l = eras.length; i < l; ++i) {
      if (typeof eras[i].since === 'string') {
        eras[i].since = hooks(eras[i].since).startOf('day').valueOf();
      }
      switch (typeof eras[i].until) {
        case 'undefined':
          eras[i].until = +Infinity;
          break;
        case 'string':
          eras[i].until = hooks(eras[i].until).startOf('day').valueOf();
          break;
      }
    }
    return eras;
  }

  erasParse(eraName: string, format: string, strict: boolean): any {
    const eras = this.eras();
    eraName = eraName.toUpperCase();
    for (let i = 0, l = eras.length; i < l; ++i) {
      const name = eras[i].name.toUpperCase();
      const abbr = eras[i].abbr.toUpperCase();
      const narrow = eras[i].narrow.toUpperCase();
      if (strict) {
        switch (format) {
          case 'N': case 'NN': case 'NNN':
            if (abbr === eraName) return eras[i];
            break;
          case 'NNNN':
            if (name === eraName) return eras[i];
            break;
          case 'NNNNN':
            if (narrow === eraName) return eras[i];
            break;
        }
      } else if ([name, abbr, narrow].indexOf(eraName) >= 0) {
        return eras[i];
      }
    }
    return undefined;
  }

  erasConvertYear(era: any, year: number | undefined): number {
    const dir = era.since <= era.until ? +1 : -1;
    if (year === undefined) return hooks(era.since).year();
    return hooks(era.since).year() + (year - era.offset) * dir;
  }

  private _computeErasParse(): void {
    const abbrPieces: string[] = [];
    const namePieces: string[] = [];
    const narrowPieces: string[] = [];
    const mixedPieces: string[] = [];
    const eras = this.eras();
    for (let i = 0, l = eras.length; i < l; ++i) {
      const erasName = regexEscape(eras[i].name);
      const erasAbbr = regexEscape(eras[i].abbr);
      const erasNarrow = regexEscape(eras[i].narrow);
      namePieces.push(erasName);
      abbrPieces.push(erasAbbr);
      narrowPieces.push(erasNarrow);
      mixedPieces.push(erasName, erasAbbr, erasNarrow);
    }
    this._erasRegex = new RegExp('^(' + mixedPieces.join('|') + ')', 'i');
    this._erasNameRegex = new RegExp('^(' + namePieces.join('|') + ')', 'i');
    this._erasAbbrRegex = new RegExp('^(' + abbrPieces.join('|') + ')', 'i');
    this._erasNarrowRegex = new RegExp('^(' + narrowPieces.join('|') + ')', 'i');
  }

  erasNameRegex(isStrict: boolean): RegExp {
    if (!hasOwnProp(this, '_erasNameRegex')) this._computeErasParse();
    return isStrict ? this._erasNameRegex : this._erasRegex;
  }

  erasAbbrRegex(isStrict: boolean): RegExp {
    if (!hasOwnProp(this, '_erasAbbrRegex')) this._computeErasParse();
    return isStrict ? this._erasAbbrRegex : this._erasRegex;
  }

  erasNarrowRegex(isStrict: boolean): RegExp {
    if (!hasOwnProp(this, '_erasNarrowRegex')) this._computeErasParse();
    return isStrict ? this._erasNarrowRegex : this._erasRegex;
  }
}

// --- Registry -------------------------------------------------------------------

const locales: Record<string, Locale | null | undefined> = {};
const localeFamilies: Record<string, { name: string; config: any }[]> = {};
let globalLocale: Locale;

/** Optional source of moment locale configs (installed by the CJS/UMD entry). */
let localeBridge: ((name: string) => any) | null = null;

export function setLocaleBridge(bridge: ((name: string) => any) | null): void {
  localeBridge = bridge;
}

function mergeConfigs(parentConfig: any, childConfig: any): any {
  const res = extend({}, parentConfig);
  for (const prop in childConfig) {
    if (hasOwnProp(childConfig, prop)) {
      if (isObject(parentConfig[prop]) && isObject(childConfig[prop])) {
        res[prop] = {};
        extend(res[prop], parentConfig[prop]);
        extend(res[prop], childConfig[prop]);
      } else if (childConfig[prop] != null) {
        res[prop] = childConfig[prop];
      } else {
        delete res[prop];
      }
    }
  }
  for (const prop in parentConfig) {
    if (hasOwnProp(parentConfig, prop) && !hasOwnProp(childConfig, prop) && isObject(parentConfig[prop])) {
      res[prop] = extend({}, res[prop]);
    }
  }
  return res;
}

function commonPrefix(arr1: string[], arr2: string[]): number {
  const minl = Math.min(arr1.length, arr2.length);
  for (let i = 0; i < minl; i += 1) {
    if (arr1[i] !== arr2[i]) return i;
  }
  return minl;
}

function normalizeLocale(key: any): any {
  return key ? key.toLowerCase().replace('_', '-') : key;
}

function isLocaleNameSane(name: string): boolean {
  return !!(name && name.match('^[^/\\\\]*$'));
}

function loadLocale(name: string): Locale | null | undefined {
  if (locales[name] === undefined && localeBridge && isLocaleNameSane(name)) {
    let config: any = null;
    try {
      config = localeBridge(name);
    } catch {
      config = null;
    }
    if (config) {
      const oldLocale = globalLocale._abbr;
      defineLocale(name, extend({}, config));
      getSetGlobalLocale(oldLocale);
    } else {
      locales[name] = null;
    }
  }
  return locales[name];
}

function chooseLocale(names: string[]): Locale | null {
  let i = 0;
  while (i < names.length) {
    const split = normalizeLocale(names[i]).split('-');
    let j = split.length;
    let next = normalizeLocale(names[i + 1]);
    next = next ? next.split('-') : null;
    while (j > 0) {
      const locale = loadLocale(split.slice(0, j).join('-'));
      if (locale) return locale;
      if (next && next.length >= j && commonPrefix(split, next) >= j - 1) break;
      j--;
    }
    i++;
  }
  // Not registered anywhere: build one from Intl before giving up.
  for (const name of names) {
    const key = normalizeLocale(name);
    if (!key || !isLocaleNameSane(key) || locales[key]) continue;
    const config = intlLocaleConfig(key);
    if (config) {
      const oldLocale = globalLocale._abbr;
      const created = defineLocale(key, config);
      getSetGlobalLocale(oldLocale);
      if (created) return created;
    }
  }
  return globalLocale;
}

export function getSetGlobalLocale(key?: any, values?: any): string {
  if (key) {
    const data = isUndefined(values) ? getLocale(key) : defineLocale(key, values);
    if (data) {
      globalLocale = data;
    } else if (typeof console !== 'undefined' && console.warn) {
      console.warn('Locale ' + key + ' not found. Did you forget to load it?');
    }
  }
  return globalLocale._abbr;
}

export function defineLocale(name: string, config: any): Locale | null {
  if (config !== null) {
    let parentConfig = baseConfig;
    config.abbr = name;
    if (locales[name] != null) {
      deprecateSimple(
        'defineLocaleOverride',
        'use moment.updateLocale(localeName, config) to change an existing locale. ' +
          'moment.defineLocale(localeName, config) should only be used for creating a new locale ' +
          'See http://momentjs.com/guides/#/warnings/define-locale/ for more info.',
      );
      parentConfig = locales[name]._config;
    } else if (config.parentLocale != null) {
      if (locales[config.parentLocale] != null) {
        parentConfig = (locales[config.parentLocale] as Locale)._config;
      } else {
        const locale = loadLocale(config.parentLocale);
        if (locale != null) {
          parentConfig = locale._config;
        } else {
          if (!localeFamilies[config.parentLocale]) localeFamilies[config.parentLocale] = [];
          localeFamilies[config.parentLocale].push({ name, config });
          return null;
        }
      }
    }
    locales[name] = new Locale(mergeConfigs(parentConfig, config));
    if (localeFamilies[name]) {
      localeFamilies[name].forEach((x) => defineLocale(x.name, x.config));
    }
    getSetGlobalLocale(name);
    return locales[name];
  }
  delete locales[name];
  return null;
}

export function updateLocale(name: string, config: any): Locale | null | undefined {
  if (config != null) {
    let parentConfig = baseConfig;
    const existing = locales[name];
    if (existing != null && existing.parentLocale != null) {
      existing.set(mergeConfigs(existing._config, config));
    } else {
      const tmpLocale = loadLocale(name);
      if (tmpLocale != null) parentConfig = tmpLocale._config;
      config = mergeConfigs(parentConfig, config);
      if (tmpLocale == null) config.abbr = name;
      const locale = new Locale(config);
      locale.parentLocale = locales[name];
      locales[name] = locale;
    }
    getSetGlobalLocale(name);
  } else if (locales[name] != null) {
    const current = locales[name];
    if (current.parentLocale != null) {
      locales[name] = current.parentLocale;
      if (name === getSetGlobalLocale()) getSetGlobalLocale(name);
    } else {
      delete locales[name];
    }
  }
  return locales[name];
}

export function getLocale(key?: any): Locale {
  if (key && key._locale && key._locale._abbr) key = key._locale._abbr;
  if (!key) return globalLocale;
  if (!isArray(key)) {
    const locale = loadLocale(key);
    if (locale) return locale;
    key = [key];
  }
  return chooseLocale(key) as Locale;
}

export function listLocales(): string[] {
  return Object.keys(locales).filter((k) => locales[k]);
}

// --- Intl-synthesized locales ------------------------------------------------

function intlLocaleConfig(key: string): any {
  let tag: string;
  try {
    const supported = Intl.DateTimeFormat.supportedLocalesOf([key]);
    if (!supported.length) return null;
    tag = supported[0];
  } catch {
    return null;
  }
  // Only synthesize when Intl genuinely has data for the language (not a
  // silent fallback to the runtime default).
  const resolved = new Intl.DateTimeFormat(tag).resolvedOptions().locale;
  if (resolved.split('-')[0].toLowerCase() !== key.split('-')[0]) return null;

  const fmt = (opts: Intl.DateTimeFormatOptions, d: Date): string =>
    new Intl.DateTimeFormat(tag, { timeZone: 'UTC', ...opts }).format(d);
  const part = (opts: Intl.DateTimeFormatOptions, d: Date, type: string): string =>
    new Intl.DateTimeFormat(tag, { timeZone: 'UTC', ...opts }).formatToParts(d).find((p) => p.type === type)?.value ?? '';

  const monthDate = (i: number): Date => new Date(Date.UTC(2017, i, 15));
  const dayDate = (i: number): Date => new Date(Date.UTC(2017, 0, 1 + i)); // 2017-01-01 is a Sunday

  const monthsStandalone = Array.from({ length: 12 }, (_, i) => fmt({ month: 'long' }, monthDate(i)));
  const monthsFormat = Array.from({ length: 12 }, (_, i) => part({ month: 'long', day: 'numeric' }, monthDate(i), 'month'));
  const monthsShort = Array.from({ length: 12 }, (_, i) => fmt({ month: 'short' }, monthDate(i)));
  const weekdays = Array.from({ length: 7 }, (_, i) => fmt({ weekday: 'long' }, dayDate(i)));
  const weekdaysShort = Array.from({ length: 7 }, (_, i) => fmt({ weekday: 'short' }, dayDate(i)));
  const weekdaysMin = Array.from({ length: 7 }, (_, i) => fmt({ weekday: 'narrow' }, dayDate(i)));

  // Week rules from Intl.Locale weekInfo where available.
  let week = { dow: 1, doy: 4 };
  try {
    const loc: any = new Intl.Locale(tag);
    const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo;
    if (info && info.firstDay) {
      const dow = info.firstDay % 7;
      week = { dow, doy: 7 + dow - info.minimalDays };
    }
  } catch {
    /* keep ISO */
  }

  // Long date formats: format a sample and map each part back to a token.
  const sample = new Date(Date.UTC(2009, 10, 23, 15, 4, 5)); // Mon 23 Nov 2009 15:04:05
  const toTokens = (opts: Intl.DateTimeFormatOptions): string => {
    const parts = new Intl.DateTimeFormat(tag, { timeZone: 'UTC', ...opts }).formatToParts(sample);
    return parts
      .map((p) => {
        switch (p.type) {
          case 'year': return 'YYYY';
          case 'month': return /^\d+$/.test(p.value) ? (p.value.length === 2 ? 'MM' : 'M') : opts.month === 'long' ? 'MMMM' : 'MMM';
          case 'day': return p.value.length === 2 ? 'DD' : 'D';
          case 'weekday': return opts.weekday === 'long' ? 'dddd' : 'ddd';
          case 'hour': return p.value === '15' ? 'HH' : p.value.length === 2 ? 'hh' : 'h';
          case 'minute': return 'mm';
          case 'second': return 'ss';
          case 'dayPeriod': return 'A';
          default: return p.value ? '[' + p.value.replace(/[[\]]/g, '') + ']' : '';
        }
      })
      .join('');
  };
  const time = { hour: 'numeric', minute: '2-digit' } as const;
  const longDateFormat = {
    LT: toTokens(time),
    LTS: toTokens({ ...time, second: '2-digit' }),
    L: toTokens({ year: 'numeric', month: '2-digit', day: '2-digit' }),
    LL: toTokens({ year: 'numeric', month: 'long', day: 'numeric' }),
    LLL: toTokens({ year: 'numeric', month: 'long', day: 'numeric', ...time }),
    LLLL: toTokens({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', ...time }),
  };

  const am = part({ hour: 'numeric', hour12: true }, new Date(Date.UTC(2017, 0, 1, 9)), 'dayPeriod') || 'AM';
  const pm = part({ hour: 'numeric', hour12: true }, new Date(Date.UTC(2017, 0, 1, 21)), 'dayPeriod') || 'PM';

  // Relative time via Intl.RelativeTimeFormat / unit NumberFormat.
  let relativeTime: any;
  try {
    const rtf = new Intl.RelativeTimeFormat(tag, { numeric: 'always' });
    const unitOf: Record<string, Intl.RelativeTimeFormatUnit> = {
      s: 'second', ss: 'second', m: 'minute', mm: 'minute', h: 'hour', hh: 'hour',
      d: 'day', dd: 'day', w: 'week', ww: 'week', M: 'month', MM: 'month', y: 'year', yy: 'year',
    };
    const rel = (n: number, withoutSuffix: boolean, token: string, isFuture: boolean): string => {
      const unit = unitOf[token];
      if (withoutSuffix) {
        return new Intl.NumberFormat(tag, { style: 'unit', unit, unitDisplay: 'long' } as any).format(n);
      }
      return rtf.format(isFuture ? n : -n, unit);
    };
    relativeTime = { future: '%s', past: '%s' };
    for (const k of Object.keys(unitOf)) relativeTime[k] = rel;
  } catch {
    relativeTime = undefined;
  }

  const cfg: any = {
    months: { format: monthsFormat, standalone: monthsStandalone },
    monthsShort,
    weekdays,
    weekdaysShort,
    weekdaysMin,
    week,
    longDateFormat,
    meridiem: (hours: number) => (hours > 11 ? pm : am),
    isPM: (input: string) => input.toLowerCase() === pm.toLowerCase(),
    ordinal: '%d',
  };
  if (relativeTime) cfg.relativeTime = relativeTime;
  if (monthsFormat.join() === monthsStandalone.join()) cfg.months = monthsStandalone;
  return cfg;
}

// --- en (moment's built-in default) -------------------------------------------

getSetGlobalLocale('en', {
  eras: [
    { since: '0001-01-01', until: +Infinity, offset: 1, name: 'Anno Domini', narrow: 'AD', abbr: 'AD' },
    { since: '0000-12-31', until: -Infinity, offset: 1, name: 'Before Christ', narrow: 'BC', abbr: 'BC' },
  ],
  dayOfMonthOrdinalParse: /\d{1,2}(th|st|nd|rd)/,
  ordinal: function (number: number): string {
    const b = number % 10;
    const output = toInt((number % 100) / 10) === 1 ? 'th' : b === 1 ? 'st' : b === 2 ? 'nd' : b === 3 ? 'rd' : 'th';
    return number + output;
  },
});
