/**
 * Formatting — moment 2.30.1's token table and formatter, verbatim.
 *
 * Each token reads a getter on the instance (`this.year()`, `this.week()`,
 * `this.utcOffset()`, ...) or asks the instance's Locale for a localized
 * string, so `format()` output matches moment byte for byte for any locale
 * whose data matches.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { isFunction, zeroFill } from './utils';

export const formattingTokens =
  /(\[[^[]*\])|(\\)?([Hh]mm(ss)?|Mo|MM?M?M?|Do|DDDo|DD?D?D?|ddd?d?|do?|w[o|w]?|W[o|W]?|Qo?|N{1,5}|YYYYYY|YYYYY|YYYY|YY|y{2,4}|yo?|gg(ggg?)?|GG(GGG?)?|e|E|a|A|hh?|HH?|kk?|mm?|ss?|S{1,9}|x|X|zz?|ZZ?|.)/g;

const localFormattingTokens = /(\[[^[]*\])|(\\)?(LTS|LT|LL?L?L?|l{1,4})/g;

const formatFunctions: Record<string, (mom: any) => string> = {};
export const formatTokenFunctions: Record<string, (this: any, format?: string) => any> = {};

// token:    'M'
// padded:   ['MM', 2]
// ordinal:  'Mo'
// callback: function () { this.month() + 1 }
export function addFormatToken(
  token: string | 0,
  padded: [string, number, boolean?] | 0,
  ordinal: string | 0,
  callback: string | ((this: any, format?: string) => any),
): void {
  let func: (this: any, format?: string) => any;
  if (typeof callback === 'string') {
    func = function (this: any) {
      return this[callback]();
    };
  } else {
    func = callback;
  }
  if (token) formatTokenFunctions[token] = func;
  if (padded) {
    formatTokenFunctions[padded[0]] = function (this: any, ...args: any[]) {
      return zeroFill(func.apply(this, args as [string?]), padded[1], padded[2]);
    };
  }
  if (ordinal) {
    formatTokenFunctions[ordinal] = function (this: any, ...args: any[]) {
      return this.localeData().ordinal(func.apply(this, args as [string?]), token);
    };
  }
}

function removeFormattingTokens(input: string): string {
  if (input.match(/\[[\s\S]/)) return input.replace(/^\[|\]$/g, '');
  return input.replace(/\\/g, '');
}

function makeFormatFunction(format: string): (mom: any) => string {
  const array: any[] = format.match(formattingTokens) as string[];
  const length = array.length;
  for (let i = 0; i < length; i++) {
    array[i] = formatTokenFunctions[array[i]] ? formatTokenFunctions[array[i]] : removeFormattingTokens(array[i]);
  }
  return function (mom: any): string {
    let output = '';
    for (let i = 0; i < length; i++) {
      output += isFunction(array[i]) ? array[i].call(mom, format) : array[i];
    }
    return output;
  };
}

export function expandFormat(format: string, locale: any): string {
  let i = 5;
  function replaceLongDateFormatTokens(input: string): string {
    return locale.longDateFormat(input) || input;
  }
  localFormattingTokens.lastIndex = 0;
  while (i >= 0 && localFormattingTokens.test(format)) {
    format = format.replace(localFormattingTokens, replaceLongDateFormatTokens);
    localFormattingTokens.lastIndex = 0;
    i -= 1;
  }
  return format;
}

export function formatMoment(m: any, format: string): string {
  if (!m.isValid()) return m.localeData().invalidDate();
  format = expandFormat(format, m.localeData());
  formatFunctions[format] = formatFunctions[format] || makeFormatFunction(format);
  return formatFunctions[format](m);
}

// --- Token registrations (same order and definitions as moment) -------------

addFormatToken('Y', 0, 0, function (this: any) {
  const y = this.year();
  return y <= 9999 ? zeroFill(y, 4) : '+' + y;
});
addFormatToken(0, ['YY', 2], 0, function (this: any) {
  return this.year() % 100;
});
addFormatToken(0, ['YYYY', 4], 0, 'year');
addFormatToken(0, ['YYYYY', 5], 0, 'year');
addFormatToken(0, ['YYYYYY', 6, true], 0, 'year');

addFormatToken('M', ['MM', 2], 'Mo', function (this: any) {
  return this.month() + 1;
});
addFormatToken('MMM', 0, 0, function (this: any, format?: string) {
  return this.localeData().monthsShort(this, format);
});
addFormatToken('MMMM', 0, 0, function (this: any, format?: string) {
  return this.localeData().months(this, format);
});

addFormatToken('w', ['ww', 2], 'wo', 'week');
addFormatToken('W', ['WW', 2], 'Wo', 'isoWeek');

addFormatToken('d', 0, 'do', 'day');
addFormatToken('dd', 0, 0, function (this: any, format?: string) {
  return this.localeData().weekdaysMin(this, format);
});
addFormatToken('ddd', 0, 0, function (this: any, format?: string) {
  return this.localeData().weekdaysShort(this, format);
});
addFormatToken('dddd', 0, 0, function (this: any, format?: string) {
  return this.localeData().weekdays(this, format);
});
addFormatToken('e', 0, 0, 'weekday');
addFormatToken('E', 0, 0, 'isoWeekday');

function hFormat(this: any): number {
  return this.hours() % 12 || 12;
}
function kFormat(this: any): number {
  return this.hours() || 24;
}
addFormatToken('H', ['HH', 2], 0, 'hour');
addFormatToken('h', ['hh', 2], 0, hFormat);
addFormatToken('k', ['kk', 2], 0, kFormat);
addFormatToken('hmm', 0, 0, function (this: any) {
  return '' + hFormat.apply(this) + zeroFill(this.minutes(), 2);
});
addFormatToken('hmmss', 0, 0, function (this: any) {
  return '' + hFormat.apply(this) + zeroFill(this.minutes(), 2) + zeroFill(this.seconds(), 2);
});
addFormatToken('Hmm', 0, 0, function (this: any) {
  return '' + this.hours() + zeroFill(this.minutes(), 2);
});
addFormatToken('Hmmss', 0, 0, function (this: any) {
  return '' + this.hours() + zeroFill(this.minutes(), 2) + zeroFill(this.seconds(), 2);
});

function meridiem(token: string, lowercase: boolean): void {
  addFormatToken(token, 0, 0, function (this: any) {
    return this.localeData().meridiem(this.hours(), this.minutes(), lowercase);
  });
}
meridiem('a', true);
meridiem('A', false);

function offset(token: string, separator: string): void {
  addFormatToken(token, 0, 0, function (this: any) {
    let off = this.utcOffset();
    let sign = '+';
    if (off < 0) {
      off = -off;
      sign = '-';
    }
    return sign + zeroFill(~~(off / 60), 2) + separator + zeroFill(~~off % 60, 2);
  });
}
offset('Z', ':');
offset('ZZ', '');

addFormatToken('N', 0, 0, 'eraAbbr');
addFormatToken('NN', 0, 0, 'eraAbbr');
addFormatToken('NNN', 0, 0, 'eraAbbr');
addFormatToken('NNNN', 0, 0, 'eraName');
addFormatToken('NNNNN', 0, 0, 'eraNarrow');
addFormatToken('y', ['y', 1], 'yo', 'eraYear');
addFormatToken('y', ['yy', 2], 0, 'eraYear');
addFormatToken('y', ['yyy', 3], 0, 'eraYear');
addFormatToken('y', ['yyyy', 4], 0, 'eraYear');

addFormatToken(0, ['gg', 2], 0, function (this: any) {
  return this.weekYear() % 100;
});
addFormatToken(0, ['GG', 2], 0, function (this: any) {
  return this.isoWeekYear() % 100;
});
addFormatToken(0, ['gggg', 4], 0, 'weekYear');
addFormatToken(0, ['ggggg', 5], 0, 'weekYear');
addFormatToken(0, ['GGGG', 4], 0, 'isoWeekYear');
addFormatToken(0, ['GGGGG', 5], 0, 'isoWeekYear');

addFormatToken('Q', 0, 'Qo', 'quarter');

addFormatToken('D', ['DD', 2], 'Do', 'date');
addFormatToken('DDD', ['DDDD', 3], 'DDDo', 'dayOfYear');

addFormatToken('m', ['mm', 2], 0, 'minute');
addFormatToken('s', ['ss', 2], 0, 'second');

addFormatToken('S', 0, 0, function (this: any) {
  return ~~(this.millisecond() / 100);
});
addFormatToken(0, ['SS', 2], 0, function (this: any) {
  return ~~(this.millisecond() / 10);
});
addFormatToken(0, ['SSS', 3], 0, 'millisecond');
addFormatToken(0, ['SSSS', 4], 0, function (this: any) {
  return this.millisecond() * 10;
});
addFormatToken(0, ['SSSSS', 5], 0, function (this: any) {
  return this.millisecond() * 100;
});
addFormatToken(0, ['SSSSSS', 6], 0, function (this: any) {
  return this.millisecond() * 1000;
});
addFormatToken(0, ['SSSSSSS', 7], 0, function (this: any) {
  return this.millisecond() * 10000;
});
addFormatToken(0, ['SSSSSSSS', 8], 0, function (this: any) {
  return this.millisecond() * 100000;
});
addFormatToken(0, ['SSSSSSSSS', 9], 0, function (this: any) {
  return this.millisecond() * 1000000;
});

addFormatToken('z', 0, 0, 'zoneAbbr');
addFormatToken('zz', 0, 0, 'zoneName');

addFormatToken('X', 0, 0, 'unix');
addFormatToken('x', 0, 0, 'valueOf');
