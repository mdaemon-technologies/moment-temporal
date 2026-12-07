/**
 * Creation and parsing — a port of moment 2.30.1's construction pipeline.
 *
 * Inputs flow exactly as in moment: ISO 8601 (all of moment's extended and
 * basic forms, week and ordinal dates), RFC 2822, ASP.NET JSON dates,
 * format strings (`moment(str, 'DD/MM/YYYY')`, format arrays, strict mode),
 * arrays, objects, Dates, numbers, other moments, and finally moment's
 * deprecated `Date`-constructor fallback.
 *
 * The parsers produce wall-clock fields (`config._a`) plus an optional
 * offset (`config._tzm`). Converting wall-clock fields to an instant is the
 * only time-zone-dependent step, and it goes through Temporal (zone.ts).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { hooks, setCreateLocal } from './hooks';
import {
  daysInMonth, daysInYear, deprecate, extend, hasOwnProp, isArray, isDate,
  isFunction, isNumber, isObject, isObjectEmpty, isUndefined, map, regexEscape, toInt,
} from './utils';
import { normalizeObjectUnits } from './units';
import { expandFormat, formatTokenFunctions, formattingTokens } from './format-core';
import { defaultLocaleMonthsShort, defaultLocaleWeekdaysShort, getLocale } from './locale';
import { dayOfYearFromWeeks, utcDateMs, weekOfYear, weeksInYear } from './weeks';
import { hostZone, offsetMsAt, wallToEpoch } from './zone';
import { MomentTemporal, isMoment } from './moment-temporal-class';

const YEAR = 0, MONTH = 1, DATE = 2, HOUR = 3, MINUTE = 4, SECOND = 5, MILLISECOND = 6, WEEK = 7, WEEKDAY = 8;

/** ECMAScript TimeClip: what `new Date(x).getTime()` would hold. */
export function timeClip(t: number): number {
  if (!isFinite(t) || Math.abs(t) > 8.64e15) return NaN;
  return Math.trunc(t) + 0;
}

// --- Regexes -------------------------------------------------------------------

const match1 = /\d/;
const match2 = /\d\d/;
const match3 = /\d{3}/;
const match4 = /\d{4}/;
const match6 = /[+-]?\d{6}/;
const match1to2 = /\d\d?/;
const match3to4 = /\d\d\d\d?/;
const match5to6 = /\d\d\d\d\d\d?/;
const match1to3 = /\d{1,3}/;
const match1to4 = /\d{1,4}/;
const match1to6 = /[+-]?\d{1,6}/;
const matchUnsigned = /\d+/;
const matchSigned = /[+-]?\d+/;
export const matchOffset = /Z|[+-]\d\d:?\d\d/gi;
export const matchShortOffset = /Z|[+-]\d\d(?::?\d\d)?/gi;
const matchTimestamp = /[+-]?\d+(\.\d{1,3})?/;
const match1to2NoLeadingZero = /^[1-9]\d?/;
const match1to2HasZero = /^([1-9]\d|\d)/;

type RegexFn = (isStrict: boolean, locale: any) => RegExp;
const regexes: Record<string, RegexFn> = {};

function addRegexToken(token: string, regex: RegExp | RegexFn, strictRegex?: RegExp): void {
  regexes[token] = isFunction(regex)
    ? (regex as RegexFn)
    : (isStrict: boolean) => (isStrict && strictRegex ? strictRegex : (regex as RegExp));
}

function unescapeFormat(s: string): string {
  return regexEscape(
    s.replace('\\', '').replace(/\\(\[)|\\(\])|\[([^\][]*)\]|\\(.)/g, (_m, p1, p2, p3, p4) => p1 || p2 || p3 || p4),
  );
}

function getParseRegexForToken(token: string, config: any): RegExp {
  if (!hasOwnProp(regexes, token)) return new RegExp(unescapeFormat(token));
  return regexes[token](config._strict, config._locale);
}

type ParseFn = (input: string, array: any, config: any, token: string) => void;
const tokens: Record<string, ParseFn> = {};

function addParseToken(token: string | string[], callback: number | ParseFn): void {
  const list = typeof token === 'string' ? [token] : token;
  const func: ParseFn = isNumber(callback)
    ? (input, array) => {
        array[callback as number] = toInt(input);
      }
    : (callback as ParseFn);
  for (const t of list) tokens[t] = func;
}

function addWeekParseToken(token: string | string[], callback: ParseFn): void {
  addParseToken(token, (input, _array, config, tok) => {
    config._w = config._w || {};
    callback(input, config._w, config, tok);
  });
}

function addTimeToArrayFromToken(token: string, input: string | undefined, config: any): void {
  if (input != null && hasOwnProp(tokens, token)) tokens[token](input, config._a, config, token);
}

// --- Parsing flags / validity -----------------------------------------------------

export function defaultParsingFlags(): any {
  return {
    empty: false,
    unusedTokens: [],
    unusedInput: [],
    overflow: -2,
    charsLeftOver: 0,
    nullInput: false,
    invalidEra: null,
    invalidMonth: null,
    invalidFormat: false,
    userInvalidated: false,
    iso: false,
    parsedDateParts: [],
    era: null,
    meridiem: null,
    rfc2822: false,
    weekdayMismatch: false,
  };
}

export function getParsingFlags(m: any): any {
  if (m._pf == null) m._pf = defaultParsingFlags();
  return m._pf;
}

/** moment's isValid(m) for both configs (epoch in `_d`) and instances (`_t`). */
export function isValidConfig(m: any): boolean {
  const t = '_t' in m ? m._t : m._d;
  let isNowValid = t != null && !isNaN(t);
  if (isNowValid) {
    const flags = getParsingFlags(m);
    const parsedParts = flags.parsedDateParts.some((i: any) => i != null);
    isNowValid =
      flags.overflow < 0 &&
      !flags.empty &&
      !flags.invalidEra &&
      !flags.invalidMonth &&
      !flags.invalidWeekday &&
      !flags.weekdayMismatch &&
      !flags.nullInput &&
      !flags.invalidFormat &&
      !flags.userInvalidated &&
      (!flags.meridiem || (flags.meridiem && parsedParts));
    if (m._strict) {
      isNowValid =
        isNowValid && flags.charsLeftOver === 0 && flags.unusedTokens.length === 0 && flags.bigHour === undefined;
    }
  }
  if (Object.isFrozen == null || !Object.isFrozen(m)) {
    m._isValid = isNowValid;
    return m._isValid;
  }
  return isNowValid;
}

function checkOverflow(m: any): any {
  const a = m._a;
  if (a && getParsingFlags(m).overflow === -2) {
    let overflow =
      a[MONTH] < 0 || a[MONTH] > 11
        ? MONTH
        : a[DATE] < 1 || a[DATE] > daysInMonth(a[YEAR], a[MONTH])
          ? DATE
          : a[HOUR] < 0 || a[HOUR] > 24 || (a[HOUR] === 24 && (a[MINUTE] !== 0 || a[SECOND] !== 0 || a[MILLISECOND] !== 0))
            ? HOUR
            : a[MINUTE] < 0 || a[MINUTE] > 59
              ? MINUTE
              : a[SECOND] < 0 || a[SECOND] > 59
                ? SECOND
                : a[MILLISECOND] < 0 || a[MILLISECOND] > 999
                  ? MILLISECOND
                  : -1;
    if (getParsingFlags(m)._overflowDayOfYear && (overflow < YEAR || overflow > DATE)) overflow = DATE;
    if (getParsingFlags(m)._overflowWeeks && overflow === -1) overflow = WEEK;
    if (getParsingFlags(m)._overflowWeekday && overflow === -1) overflow = WEEKDAY;
    getParsingFlags(m).overflow = overflow;
  }
  return m;
}

// --- Parse tokens ------------------------------------------------------------------

hooks.parseTwoDigitYear = function (input: any): number {
  return toInt(input) + (toInt(input) > 68 ? 1900 : 2000);
};

addRegexToken('Y', matchSigned);
addRegexToken('YY', match1to2, match2);
addRegexToken('YYYY', match1to4, match4);
addRegexToken('YYYYY', match1to6, match6);
addRegexToken('YYYYYY', match1to6, match6);
addParseToken(['YYYYY', 'YYYYYY'], YEAR);
addParseToken('YYYY', (input, array) => {
  array[YEAR] = input.length === 2 ? hooks.parseTwoDigitYear(input) : toInt(input);
});
addParseToken('YY', (input, array) => {
  array[YEAR] = hooks.parseTwoDigitYear(input);
});
addParseToken('Y', (input, array) => {
  array[YEAR] = parseInt(input, 10);
});

addRegexToken('M', match1to2, match1to2NoLeadingZero);
addRegexToken('MM', match1to2, match2);
addRegexToken('MMM', (isStrict, locale) => locale.monthsShortRegex(isStrict));
addRegexToken('MMMM', (isStrict, locale) => locale.monthsRegex(isStrict));
addParseToken(['M', 'MM'], (input, array) => {
  array[MONTH] = toInt(input) - 1;
});
addParseToken(['MMM', 'MMMM'], (input, array, config, token) => {
  const month = config._locale.monthsParse(input, token, config._strict);
  if (month != null) array[MONTH] = month;
  else getParsingFlags(config).invalidMonth = input;
});

addRegexToken('w', match1to2, match1to2NoLeadingZero);
addRegexToken('ww', match1to2, match2);
addRegexToken('W', match1to2, match1to2NoLeadingZero);
addRegexToken('WW', match1to2, match2);
addWeekParseToken(['w', 'ww', 'W', 'WW'], (input, week, _config, token) => {
  week[token.substr(0, 1)] = toInt(input);
});

addRegexToken('d', match1to2);
addRegexToken('e', match1to2);
addRegexToken('E', match1to2);
addRegexToken('dd', (isStrict, locale) => locale.weekdaysMinRegex(isStrict));
addRegexToken('ddd', (isStrict, locale) => locale.weekdaysShortRegex(isStrict));
addRegexToken('dddd', (isStrict, locale) => locale.weekdaysRegex(isStrict));
addWeekParseToken(['dd', 'ddd', 'dddd'], (input, week, config, token) => {
  const weekday = config._locale.weekdaysParse(input, token, config._strict);
  if (weekday != null) week.d = weekday;
  else getParsingFlags(config).invalidWeekday = input;
});
addWeekParseToken(['d', 'e', 'E'], (input, week, _config, token) => {
  week[token] = toInt(input);
});

addRegexToken('a', (_isStrict, locale) => locale._meridiemParse);
addRegexToken('A', (_isStrict, locale) => locale._meridiemParse);
addRegexToken('H', match1to2, match1to2HasZero);
addRegexToken('h', match1to2, match1to2NoLeadingZero);
addRegexToken('k', match1to2, match1to2NoLeadingZero);
addRegexToken('HH', match1to2, match2);
addRegexToken('hh', match1to2, match2);
addRegexToken('kk', match1to2, match2);
addRegexToken('hmm', match3to4);
addRegexToken('hmmss', match5to6);
addRegexToken('Hmm', match3to4);
addRegexToken('Hmmss', match5to6);
addParseToken(['H', 'HH'], HOUR);
addParseToken(['k', 'kk'], (input, array) => {
  const kInput = toInt(input);
  array[HOUR] = kInput === 24 ? 0 : kInput;
});
addParseToken(['a', 'A'], (input, _array, config) => {
  config._isPm = config._locale.isPM(input);
  config._meridiem = input;
});
addParseToken(['h', 'hh'], (input, array, config) => {
  array[HOUR] = toInt(input);
  getParsingFlags(config).bigHour = true;
});
addParseToken('hmm', (input, array, config) => {
  const pos = input.length - 2;
  array[HOUR] = toInt(input.substr(0, pos));
  array[MINUTE] = toInt(input.substr(pos));
  getParsingFlags(config).bigHour = true;
});
addParseToken('hmmss', (input, array, config) => {
  const pos1 = input.length - 4;
  const pos2 = input.length - 2;
  array[HOUR] = toInt(input.substr(0, pos1));
  array[MINUTE] = toInt(input.substr(pos1, 2));
  array[SECOND] = toInt(input.substr(pos2));
  getParsingFlags(config).bigHour = true;
});
addParseToken('Hmm', (input, array) => {
  const pos = input.length - 2;
  array[HOUR] = toInt(input.substr(0, pos));
  array[MINUTE] = toInt(input.substr(pos));
});
addParseToken('Hmmss', (input, array) => {
  const pos1 = input.length - 4;
  const pos2 = input.length - 2;
  array[HOUR] = toInt(input.substr(0, pos1));
  array[MINUTE] = toInt(input.substr(pos1, 2));
  array[SECOND] = toInt(input.substr(pos2));
});

addRegexToken('Z', matchShortOffset);
addRegexToken('ZZ', matchShortOffset);
addParseToken(['Z', 'ZZ'], (input, _array, config) => {
  config._useUTC = true;
  config._tzm = offsetFromString(matchShortOffset, input);
});

addRegexToken('N', (isStrict, locale) => locale.erasAbbrRegex(isStrict));
addRegexToken('NN', (isStrict, locale) => locale.erasAbbrRegex(isStrict));
addRegexToken('NNN', (isStrict, locale) => locale.erasAbbrRegex(isStrict));
addRegexToken('NNNN', (isStrict, locale) => locale.erasNameRegex(isStrict));
addRegexToken('NNNNN', (isStrict, locale) => locale.erasNarrowRegex(isStrict));
addParseToken(['N', 'NN', 'NNN', 'NNNN', 'NNNNN'], (input, _array, config, token) => {
  const era = config._locale.erasParse(input, token, config._strict);
  if (era) getParsingFlags(config).era = era;
  else getParsingFlags(config).invalidEra = input;
});
addRegexToken('y', matchUnsigned);
addRegexToken('yy', matchUnsigned);
addRegexToken('yyy', matchUnsigned);
addRegexToken('yyyy', matchUnsigned);
addRegexToken('yo', (_isStrict, locale) => locale._eraYearOrdinalRegex || matchUnsigned);
addParseToken(['y', 'yy', 'yyy', 'yyyy'], YEAR);
addParseToken(['yo'], (input, array, config) => {
  let match;
  if (config._locale._eraYearOrdinalRegex) match = input.match(config._locale._eraYearOrdinalRegex);
  if (config._locale.eraYearOrdinalParse) array[YEAR] = config._locale.eraYearOrdinalParse(input, match);
  else array[YEAR] = parseInt(input, 10);
});

addRegexToken('G', matchSigned);
addRegexToken('g', matchSigned);
addRegexToken('GG', match1to2, match2);
addRegexToken('gg', match1to2, match2);
addRegexToken('GGGG', match1to4, match4);
addRegexToken('gggg', match1to4, match4);
addRegexToken('GGGGG', match1to6, match6);
addRegexToken('ggggg', match1to6, match6);
addWeekParseToken(['gggg', 'ggggg', 'GGGG', 'GGGGG'], (input, week, _config, token) => {
  week[token.substr(0, 2)] = toInt(input);
});
addWeekParseToken(['gg', 'GG'], (input, week, _config, token) => {
  week[token] = hooks.parseTwoDigitYear(input);
});

addRegexToken('Q', match1);
addParseToken('Q', (input, array) => {
  array[MONTH] = (toInt(input) - 1) * 3;
});

addRegexToken('D', match1to2, match1to2NoLeadingZero);
addRegexToken('DD', match1to2, match2);
addRegexToken('Do', (isStrict, locale) =>
  isStrict ? locale._dayOfMonthOrdinalParse || locale._ordinalParse : locale._dayOfMonthOrdinalParseLenient,
);
addParseToken(['D', 'DD'], DATE);
addParseToken('Do', (input, array) => {
  array[DATE] = toInt((input.match(match1to2) as RegExpMatchArray)[0]);
});

addRegexToken('DDD', match1to3);
addRegexToken('DDDD', match3);
addParseToken(['DDD', 'DDDD'], (input, _array, config) => {
  config._dayOfYear = toInt(input);
});

addRegexToken('m', match1to2, match1to2HasZero);
addRegexToken('mm', match1to2, match2);
addParseToken(['m', 'mm'], MINUTE);

addRegexToken('s', match1to2, match1to2HasZero);
addRegexToken('ss', match1to2, match2);
addParseToken(['s', 'ss'], SECOND);

addRegexToken('S', match1to3, match1);
addRegexToken('SS', match1to3, match2);
addRegexToken('SSS', match1to3, match3);
for (let token = 'SSSS'; token.length <= 9; token += 'S') addRegexToken(token, matchUnsigned);
for (let token = 'S'; token.length <= 9; token += 'S') {
  addParseToken(token, (input, array) => {
    array[MILLISECOND] = toInt((('0.' + input) as any) * 1000);
  });
}

addRegexToken('x', matchSigned);
addRegexToken('X', matchTimestamp);
addParseToken('X', (input, _array, config) => {
  config._d = timeClip(parseFloat(input) * 1000);
});
addParseToken('x', (input, _array, config) => {
  config._d = timeClip(toInt(input));
});

// --- Offsets -----------------------------------------------------------------------

const chunkOffset = /([+-]|\d\d)/gi;

export function offsetFromString(matcher: RegExp, string: any): number | null {
  const matches = (string || '').match(matcher);
  if (matches === null) return null;
  const chunk = matches[matches.length - 1] || [];
  const parts: any = (chunk + '').match(chunkOffset) || ['-', 0, 0];
  const minutes = +(parts[1] * 60) + toInt(parts[2]);
  return minutes === 0 ? 0 : parts[0] === '+' ? minutes : -minutes;
}

// --- ISO 8601 / RFC 2822 / ASP.NET -------------------------------------------------

const extendedIsoRegex =
  /^\s*((?:[+-]\d{6}|\d{4})-(?:\d\d-\d\d|W\d\d-\d|W\d\d|\d\d\d|\d\d))(?:(T| )(\d\d(?::\d\d(?::\d\d(?:[.,]\d+)?)?)?)([+-]\d\d(?::?\d\d)?|\s*Z)?)?$/;
const basicIsoRegex =
  /^\s*((?:[+-]\d{6}|\d{4})(?:\d\d\d\d|W\d\d\d|W\d\d|\d\d\d|\d\d|))(?:(T| )(\d\d(?:\d\d(?:\d\d(?:[.,]\d+)?)?)?)([+-]\d\d(?::?\d\d)?|\s*Z)?)?$/;
const tzRegex = /Z|[+-]\d\d(?::?\d\d)?/;
const isoDates: [string, RegExp, boolean?][] = [
  ['YYYYYY-MM-DD', /[+-]\d{6}-\d\d-\d\d/],
  ['YYYY-MM-DD', /\d{4}-\d\d-\d\d/],
  ['GGGG-[W]WW-E', /\d{4}-W\d\d-\d/],
  ['GGGG-[W]WW', /\d{4}-W\d\d/, false],
  ['YYYY-DDD', /\d{4}-\d{3}/],
  ['YYYY-MM', /\d{4}-\d\d/, false],
  ['YYYYYYMMDD', /[+-]\d{10}/],
  ['YYYYMMDD', /\d{8}/],
  ['GGGG[W]WWE', /\d{4}W\d{3}/],
  ['GGGG[W]WW', /\d{4}W\d{2}/, false],
  ['YYYYDDD', /\d{7}/],
  ['YYYYMM', /\d{6}/, false],
  ['YYYY', /\d{4}/, false],
];
const isoTimes: [string, RegExp][] = [
  ['HH:mm:ss.SSSS', /\d\d:\d\d:\d\d\.\d+/],
  ['HH:mm:ss,SSSS', /\d\d:\d\d:\d\d,\d+/],
  ['HH:mm:ss', /\d\d:\d\d:\d\d/],
  ['HH:mm', /\d\d:\d\d/],
  ['HHmmss.SSSS', /\d\d\d\d\d\d\.\d+/],
  ['HHmmss,SSSS', /\d\d\d\d\d\d,\d+/],
  ['HHmmss', /\d\d\d\d\d\d/],
  ['HHmm', /\d\d\d\d/],
  ['HH', /\d\d/],
];
const aspNetJsonRegex = /^\/?Date\((-?\d+)/i;
const rfc2822 =
  /^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s)?(\d{1,2})\s(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s(\d{2,4})\s(\d\d):(\d\d)(?::(\d\d))?\s(?:(UT|GMT|[ECMP][SD]T)|([Zz])|([+-]\d{4}))$/;
const obsOffsets: Record<string, number> = {
  UT: 0, GMT: 0, EDT: -4 * 60, EST: -5 * 60, CDT: -5 * 60, CST: -6 * 60,
  MDT: -6 * 60, MST: -7 * 60, PDT: -7 * 60, PST: -8 * 60,
};

function configFromISO(config: any): void {
  const string = config._i;
  const match = extendedIsoRegex.exec(string) || basicIsoRegex.exec(string);
  let allowTime = false;
  let dateFormat: string | undefined;
  let timeFormat: string | undefined;
  let tzFormat: string | undefined;
  if (match) {
    getParsingFlags(config).iso = true;
    for (const [fmt, re, allow] of isoDates) {
      if (re.exec(match[1])) {
        dateFormat = fmt;
        allowTime = allow !== false;
        break;
      }
    }
    if (dateFormat == null) {
      config._isValid = false;
      return;
    }
    if (match[3]) {
      for (const [fmt, re] of isoTimes) {
        if (re.exec(match[3])) {
          timeFormat = (match[2] || ' ') + fmt;
          break;
        }
      }
      if (timeFormat == null) {
        config._isValid = false;
        return;
      }
    }
    if (!allowTime && timeFormat != null) {
      config._isValid = false;
      return;
    }
    if (match[4]) {
      if (tzRegex.exec(match[4])) {
        tzFormat = 'Z';
      } else {
        config._isValid = false;
        return;
      }
    }
    config._f = dateFormat + (timeFormat || '') + (tzFormat || '');
    configFromStringAndFormat(config);
  } else {
    config._isValid = false;
  }
}

function untruncateYear(yearStr: string): number {
  const year = parseInt(yearStr, 10);
  if (year <= 49) return 2000 + year;
  if (year <= 999) return 1900 + year;
  return year;
}

function preprocessRFC2822(s: string): string {
  return s
    .replace(/\([^()]*\)|[\n\t]/g, ' ')
    .replace(/(\s\s+)/g, ' ')
    .replace(/^\s\s*/, '')
    .replace(/\s\s*$/, '');
}

function configFromRFC2822(config: any): void {
  const match = rfc2822.exec(preprocessRFC2822(config._i));
  if (match) {
    const parsedArray = [
      untruncateYear(match[4]),
      defaultLocaleMonthsShort.indexOf(match[3]),
      parseInt(match[2], 10),
      parseInt(match[5], 10),
      parseInt(match[6], 10),
    ];
    if (match[7]) parsedArray.push(parseInt(match[7], 10));
    if (match[1]) {
      // moment compares against the weekday of the date in host-local time.
      const weekdayProvided = defaultLocaleWeekdaysShort.indexOf(match[1]);
      const weekdayActual = new Date(utcDateMs(parsedArray[0], parsedArray[1], parsedArray[2])).getUTCDay();
      if (weekdayProvided !== weekdayActual) {
        getParsingFlags(config).weekdayMismatch = true;
        config._isValid = false;
        return;
      }
    }
    config._a = parsedArray;
    let tzm: number;
    if (match[8]) {
      tzm = obsOffsets[match[8]];
    } else if (match[9]) {
      tzm = 0;
    } else {
      const hm = parseInt(match[10], 10);
      const mm = hm % 100;
      tzm = ((hm - mm) / 100) * 60 + mm;
    }
    config._tzm = tzm;
    config._d = timeClip(utcDateMs(...(parsedArray as [number, number, number, number, number, number?])) - tzm * 60000);
    getParsingFlags(config).rfc2822 = true;
  } else {
    config._isValid = false;
  }
}

function configFromString(config: any): void {
  const matched = aspNetJsonRegex.exec(config._i);
  if (matched !== null) {
    config._d = timeClip(+matched[1]);
    return;
  }
  configFromISO(config);
  if (config._isValid === false) delete config._isValid;
  else return;

  configFromRFC2822(config);
  if (config._isValid === false) delete config._isValid;
  else return;

  if (config._strict) config._isValid = false;
  else hooks.createFromInputFallback(config);
}

hooks.createFromInputFallback = deprecate(
  'value provided is not in a recognized RFC2822 or ISO format. moment construction falls back to js Date(), ' +
    'which is not reliable across all browsers and versions. Non RFC2822/ISO date formats are ' +
    'discouraged. Please refer to http://momentjs.com/guides/#/warnings/js-date/ for more info.',
  function (config: any) {
    config._d = timeClip(new Date(config._i + (config._useUTC ? ' UTC' : '')).getTime());
  },
);

// --- Arrays → instants -------------------------------------------------------------

function defaults(a: any, b: any, c?: any): any {
  if (a != null) return a;
  if (b != null) return b;
  return c;
}

function currentDateArray(config: any): number[] {
  const nowValue = new Date(hooks.now());
  if (config._useUTC) return [nowValue.getUTCFullYear(), nowValue.getUTCMonth(), nowValue.getUTCDate()];
  const wall = new Date(nowValue.getTime() + localOffsetMs(nowValue.getTime()));
  return [wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate()];
}

function localOffsetMs(epoch: number): number {
  return offsetMsAt(hostZone(), epoch);
}

/** Wall-clock fields (Date-style overflow) → instant in the host zone. */
export function localWallToEpoch(wallMs: number): number {
  return timeClip(wallToEpoch(hostZone(), wallMs));
}

function configFromArray(config: any): void {
  const input: any[] = [];
  if (config._d != null) return;

  const currentDate = currentDateArray(config);

  if (config._w && config._a[DATE] == null && config._a[MONTH] == null) dayOfYearFromWeekInfo(config);

  if (config._dayOfYear != null) {
    const yearToUse = defaults(config._a[YEAR], currentDate[YEAR]);
    if (config._dayOfYear > daysInYear(yearToUse) || config._dayOfYear === 0) {
      getParsingFlags(config)._overflowDayOfYear = true;
    }
    const date = new Date(utcDateMs(yearToUse, 0, config._dayOfYear));
    config._a[MONTH] = date.getUTCMonth();
    config._a[DATE] = date.getUTCDate();
  }

  let i: number;
  for (i = 0; i < 3 && config._a[i] == null; ++i) config._a[i] = input[i] = currentDate[i];
  for (; i < 7; i++) config._a[i] = input[i] = config._a[i] == null ? (i === 2 ? 1 : 0) : config._a[i];

  if (config._a[HOUR] === 24 && config._a[MINUTE] === 0 && config._a[SECOND] === 0 && config._a[MILLISECOND] === 0) {
    config._nextDay = true;
    config._a[HOUR] = 0;
  }

  // `input` still holds hour 24 when present; Date-style overflow rolls it
  // into the next day, exactly as moment's `new Date(y, m, d, 24)` does.
  const wallMs = utcDateMs(input[0], input[1], input[2], input[3], input[4], input[5], input[6]);
  const expectedWeekday = new Date(wallMs).getUTCDay();
  config._d = config._useUTC ? timeClip(wallMs) : localWallToEpoch(wallMs);

  if (config._tzm != null && config._d != null && !isNaN(config._d)) {
    config._d = timeClip(config._d - config._tzm * 60000);
  }

  if (config._nextDay) config._a[HOUR] = 24;

  if (config._w && typeof config._w.d !== 'undefined' && config._w.d !== expectedWeekday) {
    getParsingFlags(config).weekdayMismatch = true;
  }
}

function dayOfYearFromWeekInfo(config: any): void {
  const w = config._w;
  let weekYear: number;
  let week: number;
  let weekday: number;
  let dow: number;
  let doy: number;
  let weekdayOverflow: boolean | undefined;
  if (w.GG != null || w.W != null || w.E != null) {
    dow = 1;
    doy = 4;
    weekYear = defaults(w.GG, config._a[YEAR], weekOfYear(createLocal(), 1, 4).year);
    week = defaults(w.W, 1);
    weekday = defaults(w.E, 1);
    if (weekday < 1 || weekday > 7) weekdayOverflow = true;
  } else {
    dow = config._locale._week.dow;
    doy = config._locale._week.doy;
    const curWeek = weekOfYear(createLocal(), dow, doy);
    weekYear = defaults(w.gg, config._a[YEAR], curWeek.year);
    week = defaults(w.w, curWeek.week);
    if (w.d != null) {
      weekday = w.d;
      if (weekday < 0 || weekday > 6) weekdayOverflow = true;
    } else if (w.e != null) {
      weekday = w.e + dow;
      if (w.e < 0 || w.e > 6) weekdayOverflow = true;
    } else {
      weekday = dow;
    }
  }
  if (week < 1 || week > weeksInYear(weekYear, dow, doy)) {
    getParsingFlags(config)._overflowWeeks = true;
  } else if (weekdayOverflow != null) {
    getParsingFlags(config)._overflowWeekday = true;
  } else {
    const temp = dayOfYearFromWeeks(weekYear, week, weekday, dow, doy);
    config._a[YEAR] = temp.year;
    config._dayOfYear = temp.dayOfYear;
  }
}

// --- String + format ------------------------------------------------------------------

export const ISO_8601 = function ISO_8601(): void { /* sentinel */ };
export const RFC_2822 = function RFC_2822(): void { /* sentinel */ };

function meridiemFixWrap(locale: any, hour: number, meridiem: any): number {
  if (meridiem == null) return hour;
  if (locale.meridiemHour != null) return locale.meridiemHour(hour, meridiem);
  if (locale.isPM != null) {
    const isPm = locale.isPM(meridiem);
    if (isPm && hour < 12) hour += 12;
    if (!isPm && hour === 12) hour = 0;
    return hour;
  }
  return hour;
}

export function configFromStringAndFormat(config: any): void {
  if (config._f === ISO_8601 || config._f === hooks.ISO_8601) {
    configFromISO(config);
    return;
  }
  if (config._f === RFC_2822 || config._f === hooks.RFC_2822) {
    configFromRFC2822(config);
    return;
  }
  config._a = [];
  getParsingFlags(config).empty = true;

  let string = '' + config._i;
  const stringLength = string.length;
  let totalParsedInputLength = 0;

  const toks: string[] = expandFormat(config._f, config._locale).match(formattingTokens) || [];
  for (const token of toks) {
    const parsedInput = (string.match(getParseRegexForToken(token, config)) || [])[0];
    if (parsedInput) {
      const skipped = string.substr(0, string.indexOf(parsedInput));
      if (skipped.length > 0) getParsingFlags(config).unusedInput.push(skipped);
      string = string.slice(string.indexOf(parsedInput) + parsedInput.length);
      totalParsedInputLength += parsedInput.length;
    }
    if (formatTokenFunctions[token]) {
      if (parsedInput) getParsingFlags(config).empty = false;
      else getParsingFlags(config).unusedTokens.push(token);
      addTimeToArrayFromToken(token, parsedInput, config);
    } else if (config._strict && !parsedInput) {
      getParsingFlags(config).unusedTokens.push(token);
    }
  }

  getParsingFlags(config).charsLeftOver = stringLength - totalParsedInputLength;
  if (string.length > 0) getParsingFlags(config).unusedInput.push(string);

  if (config._a[HOUR] <= 12 && getParsingFlags(config).bigHour === true && config._a[HOUR] > 0) {
    getParsingFlags(config).bigHour = undefined;
  }

  getParsingFlags(config).parsedDateParts = config._a.slice(0);
  getParsingFlags(config).meridiem = config._meridiem;
  config._a[HOUR] = meridiemFixWrap(config._locale, config._a[HOUR], config._meridiem);

  const era = getParsingFlags(config).era;
  if (era !== null) config._a[YEAR] = config._locale.erasConvertYear(era, config._a[YEAR]);

  configFromArray(config);
  checkOverflow(config);
}

function copyConfigShallow(config: any): any {
  const to: any = {};
  for (const k of ['_isAMomentObject', '_i', '_f', '_l', '_strict', '_tzm', '_isUTC', '_offset', '_locale']) {
    if (!isUndefined(config[k])) to[k] = config[k];
  }
  if (!isUndefined(config._pf)) to._pf = getParsingFlags(config);
  for (const prop of hooks.momentProperties) {
    if (!isUndefined(config[prop])) to[prop] = config[prop];
  }
  return to;
}

function configFromStringAndArray(config: any): void {
  let bestMoment: any;
  let scoreToBeat: number | undefined;
  let bestFormatIsValid = false;
  let tempConfig: any;
  const configfLen = config._f.length;

  if (configfLen === 0) {
    getParsingFlags(config).invalidFormat = true;
    config._d = NaN;
    return;
  }

  for (let i = 0; i < configfLen; i++) {
    let currentScore = 0;
    let validFormatFound = false;
    tempConfig = copyConfigShallow(config);
    if (config._useUTC != null) tempConfig._useUTC = config._useUTC;
    tempConfig._f = config._f[i];
    configFromStringAndFormat(tempConfig);

    if (isValidConfig(tempConfig)) validFormatFound = true;

    currentScore += getParsingFlags(tempConfig).charsLeftOver;
    currentScore += getParsingFlags(tempConfig).unusedTokens.length * 10;
    getParsingFlags(tempConfig).score = currentScore;

    if (!bestFormatIsValid) {
      if (scoreToBeat == null || currentScore < scoreToBeat || validFormatFound) {
        scoreToBeat = currentScore;
        bestMoment = tempConfig;
        if (validFormatFound) bestFormatIsValid = true;
      }
    } else if (currentScore < (scoreToBeat as number)) {
      scoreToBeat = currentScore;
      bestMoment = tempConfig;
    }
  }
  extend(config, bestMoment || tempConfig);
}

function configFromObject(config: any): void {
  if (config._d != null) return;
  const i = normalizeObjectUnits(config._i);
  const dayOrDate = i.day === undefined ? i.date : i.day;
  config._a = map([i.year, i.month, dayOrDate, i.hour, i.minute, i.second, i.millisecond], (obj: any) => obj && parseInt(obj, 10));
  configFromArray(config);
}

function configFromInput(config: any): void {
  const input = config._i;
  if (isUndefined(input)) {
    config._d = timeClip(hooks.now());
  } else if (isDate(input)) {
    config._d = timeClip(input.valueOf());
  } else if (typeof input === 'string') {
    configFromString(config);
  } else if (isArray(input)) {
    config._a = map(input.slice(0), (obj: any) => parseInt(obj, 10));
    configFromArray(config);
  } else if (isObject(input)) {
    configFromObject(config);
  } else if (isNumber(input)) {
    config._d = timeClip(+input);
  } else {
    hooks.createFromInputFallback(config);
  }
}

export function prepareConfig(config: any): any {
  let input = config._i;
  const format = config._f;

  config._locale = config._locale || getLocale(config._l);

  if (input === null || (format === undefined && input === '')) {
    return createInvalid({ nullInput: true });
  }

  if (typeof input === 'string') {
    config._i = input = config._locale.preparse(input);
  }

  if (isMoment(input)) {
    return checkOverflow(input instanceof MomentTemporal ? input : MomentTemporal._fromForeign(input));
  } else if (isDate(input)) {
    config._d = timeClip(input.valueOf());
  } else if (isArray(format)) {
    configFromStringAndArray(config);
  } else if (format) {
    configFromStringAndFormat(config);
  } else {
    configFromInput(config);
  }

  if (!isValidConfig(config)) config._d = null;
  return config;
}

function createFromConfig(config: any): MomentTemporal {
  const res = new MomentTemporal(checkOverflow(prepareConfig(config)));
  if (res._nextDay) {
    res.add(1, 'd');
    res._nextDay = undefined;
  }
  return res;
}

export function createLocalOrUTC(input: any, format: any, locale: any, strict: any, isUTC: boolean): MomentTemporal {
  const c: any = {};
  if (format === true || format === false) {
    strict = format;
    format = undefined;
  }
  if (locale === true || locale === false) {
    strict = locale;
    locale = undefined;
  }
  if ((isObject(input) && isObjectEmpty(input)) || (isArray(input) && input.length === 0)) {
    input = undefined;
  }
  c._isAMomentObject = true;
  c._useUTC = c._isUTC = isUTC;
  c._l = locale;
  c._i = input;
  c._f = format;
  c._strict = strict;
  return createFromConfig(c);
}

export function createLocal(input?: any, format?: any, locale?: any, strict?: any): MomentTemporal {
  return createLocalOrUTC(input, format, locale, strict, false);
}

export function createUTC(input?: any, format?: any, locale?: any, strict?: any): MomentTemporal {
  return createLocalOrUTC(input, format, locale, strict, true).utc();
}

export function createInvalid(flags?: any): MomentTemporal {
  const m = createUTC(NaN);
  if (flags != null) extend(getParsingFlags(m), flags);
  else getParsingFlags(m).userInvalidated = true;
  return m;
}

setCreateLocal(createLocal);
