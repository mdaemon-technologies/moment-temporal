/**
 * Conformance harness — the drop-in contract.
 *
 * Every case below runs twice: once against raw moment + moment-timezone and
 * once against the Temporal-backed wrapper. Outputs must be identical.
 *
 * The corpus is generated: many input shapes (ISO variants, RFC 2822,
 * format strings, DST gap/fold wall times, overflow, invalid input) × every
 * construction mode (local, utc, parseZone, three IANA zones) × a wide set of
 * operations (format tokens, getters, setters with overflow, add/subtract
 * with fractional amounts, startOf/endOf, diff, comparisons, relative time,
 * calendar, mode changes, locales).
 *
 * Host-time-zone sensitive by design: run it under several zones with
 * `npm run test:timezones` (CI does this on every push).
 *
 * Deliberate differences are NOT tested here; they are listed in README
 * ("Known differences") and pinned by known-differences.test.ts.
 */

import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import momentTimezone from 'moment-timezone';
import wrapper from '../moment-temporal';

const raw: any = momentTimezone;
const W: any = wrapper;

// Some cases are slow on the Temporal polyfill, not hung: offsets far in the
// past (e.g. "0099-01-01T00:00:00" in Asia/Kolkata) take ~2.5 s alone, and past
// the 5 s default when other test files share the CPU (CI runners, the
// type-declaration tests). Applies to this file only.
vi.setConfig({ testTimeout: 20_000 });

const FIXED_NOW = Date.UTC(2023, 5, 20, 15, 45, 30, 250); // Tue 2023-06-20T15:45:30.250Z
const ISO_MS = 'YYYY-MM-DDTHH:mm:ss.SSSZ';

type Lib = any;
type Op = [string, (m: any, M: Lib) => unknown];

function serialize(v: unknown): string {
  if (v && typeof v === 'object') {
    const o: any = v;
    if (typeof o.isValid === 'function' && typeof o.format === 'function') {
      return 'M:' + (o.isValid() ? o.format(ISO_MS) + '|' + o.tz() : 'invalid');
    }
    if (typeof o.toISOString === 'function' && typeof o.humanize === 'function') {
      return 'D:' + o.toISOString();
    }
    return JSON.stringify(v, (_k, val) => (typeof val === 'number' && isNaN(val) ? 'NaN' : val));
  }
  if (typeof v === 'number' && isNaN(v)) return 'NaN';
  return typeof v + ':' + String(v);
}

function run(fn: () => unknown): string {
  try {
    return serialize(fn());
  } catch (e) {
    return 'THROWS:' + (e as Error).constructor.name;
  }
}

/** Compare a list of ops for one subject; returns the mismatches. */
function compareOps(build: (M: Lib) => any, ops: Op[]): string[] {
  const bad: string[] = [];
  for (const [name, op] of ops) {
    const a = run(() => op(build(raw), raw));
    const b = run(() => op(build(W), W));
    if (a !== b) bad.push(`${name}\n      moment : ${a}\n      wrapper: ${b}`);
  }
  return bad;
}

// The global state this file changes, as it was before, for afterAll to put back.
let saved: { M: Lib; now: () => number; suppress: boolean; locale: string; zone: string | undefined }[] = [];

beforeAll(() => {
  saved = [raw, W].map((M) => ({
    M,
    now: M.now,
    suppress: M.suppressDeprecationWarnings,
    locale: M.locale(),
    zone: M.defaultZone ? M.defaultZone.name : undefined,
  }));
  for (const M of [raw, W]) {
    M.suppressDeprecationWarnings = true;
    M.now = () => FIXED_NOW;
  }
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterAll(() => {
  for (const { M, now, suppress, locale, zone } of saved) {
    M.suppressDeprecationWarnings = suppress;
    M.now = now;
    M.locale(locale);
    M.tz.setDefault(zone);
  }
  vi.restoreAllMocks();
});

// --- Corpus ------------------------------------------------------------------

const STRING_INPUTS = [
  '2023-06-15', '2023-06-15T12:30:45', '2023-06-15T12:30:45.123', '2023-06-15T12:30:45Z',
  '2023-06-15T12:30:45.123+05:30', '2023-06-15T12:30:45-0800', '2023-06-15 12:30', '20230615T123045',
  '2023-W24-4', '2023-W24', '2023-166', '2023-06', '2023', '2023-06-15T24:00', '2024-02-29T23:59:59.999',
  '2023-01-31T10:00:00', '2023-12-31T23:59:59', '2023-01-01T00:00:00',
  // DST gaps and folds in the zones used below
  '2023-03-12T02:30:00', '2023-11-05T01:30:00', '2023-10-01T02:30:00', '2023-04-02T02:30:00',
  '2023-03-26T01:30:00', '2023-10-29T01:30:00',
  // RFC 2822, ASP.NET, extended years, nanoseconds
  'Thu, 15 Jun 2023 12:00:00 GMT', 'Thu, 15 Jun 2023 12:00:00 +0200', '15 Jun 23 12:00 EST',
  'Fri, 15 Jun 2023 12:00:00 GMT', '/Date(1686830400000)/', '+002023-06-15', '0099-01-01T00:00:00',
  '2023-06-15T12:30:45.123456789Z',
  // invalid / fallback
  '2023-13-45', '2023-02-30', 'not a date', '',
];

const FORMAT_INPUTS: [string, any, boolean?][] = [
  ['15/06/2023', 'DD/MM/YYYY'],
  ['06/15/2023 3:04 PM', 'MM/DD/YYYY h:mm A'],
  ['2023-06-15', 'YYYY-MM-DD', true],
  ['2023-6-15', 'YYYY-MM-DD', true],
  ['2023-6-15', 'YYYY-MM-DD'],
  ['June 15th 2023', 'MMMM Do YYYY'],
  ['Thu Jun 15', 'ddd MMM D'],
  ['Fri Jun 15 2023', 'ddd MMM D YYYY'],
  ['15.06.23', 'DD.MM.YY'],
  ['15.06.70', 'DD.MM.YY'],
  ['1686830400', 'X'],
  ['1686830400123', 'x'],
  ['2023 24 4', 'gggg ww e'],
  ['2023 24 4', 'GGGG WW E'],
  ['12:30', 'HH:mm'],
  ['2023-06-15 12:30 +05:00', 'YYYY-MM-DD HH:mm Z'],
  ['31/02/2023', 'DD/MM/YYYY'],
  ['2023-06-15', ['MM/DD/YYYY', 'YYYY-MM-DD']],
  ['foo 2023 bar', 'YYYY'],
  ['foo 2023 bar', 'YYYY', true],
  ['12:00 am', 'hh:mm a'],
  ['12:00 pm', 'hh:mm a'],
  ['3 2023', 'Q YYYY'],
  ['200', 'DDD'],
  ['2023-06-15T12:00', 'YYYY-MM-DDTHH:mm'],
  ['24:00', 'HH:mm'],
  ['1230', 'Hmm'],
  ['2023-06-15 1:02:03.4567', 'YYYY-MM-DD H:m:s.SSSS'],
];

const ZONES = ['America/New_York', 'Australia/Sydney', 'Asia/Kolkata'];

type Builder = [string, (M: Lib) => any];

function buildersFor(args: any[]): Builder[] {
  return [
    ['local', (M) => M(...args)],
    ['utc', (M) => M.utc(...args)],
    ['parseZone', (M) => M.parseZone(...args)],
    ...ZONES.map((z): Builder => [`tz(${z})`, (M) => M.tz(...args, z)]),
  ];
}

const ALL_TOKENS =
  'YYYY YY Y Q Qo M Mo MM MMM MMMM D Do DD DDD DDDo DDDD d do dd ddd dddd e E w wo ww W Wo WW ' +
  'gg gggg GG GGGG A a H HH h hh k kk m mm s ss S SS SSS SSSS SSSSSS Z ZZ X x N NNNN NNNNN y yo [lit] \\Y';

const UNITS = ['y', 'Q', 'M', 'w', 'd', 'h', 'm', 's', 'ms'];
const BOUNDARY_UNITS = ['year', 'quarter', 'month', 'week', 'isoWeek', 'day', 'date', 'hour', 'minute', 'second', 'millisecond'];

const CORE_OPS: Op[] = [
  ['format()', (m) => m.format()],
  ['format(all tokens)', (m) => m.format(ALL_TOKENS)],
  ['format(long)', (m) => ['LT', 'LTS', 'L', 'l', 'LL', 'll', 'LLL', 'lll', 'LLLL', 'llll'].map((f) => m.format(f))],
  ['valueOf', (m) => m.valueOf()],
  ['toISOString()', (m) => m.toISOString()],
  ['toISOString(true)', (m) => m.toISOString(true)],
  ['toJSON', (m) => m.toJSON()],
  ['toString', (m) => m.toString()],
  ['toArray', (m) => m.toArray()],
  ['toObject', (m) => m.toObject()],
  ['toDate', (m) => m.toDate().getTime()],
  ['unix', (m) => m.unix()],
  ['utcOffset', (m) => m.utcOffset()],
  ['flags', (m) => [m.isValid(), m.isUTC(), m.isLocal(), m.isUtcOffset(), m.isDST(), m.isLeapYear(), m.invalidAt()]],
  ['parsingFlags', (m) => {
    const f = m.parsingFlags();
    return [f.overflow, f.empty, f.iso, f.rfc2822, f.charsLeftOver, f.unusedTokens, f.unusedInput, f.nullInput, f.invalidMonth, f.weekdayMismatch];
  }],
  ['getters', (m) => [m.year(), m.month(), m.date(), m.day(), m.hour(), m.minute(), m.second(), m.millisecond(), m.daysInMonth()]],
  ['weeks', (m) => [m.week(), m.isoWeek(), m.weekYear(), m.isoWeekYear(), m.weeksInYear(), m.isoWeeksInYear(), m.weekday(), m.isoWeekday(), m.dayOfYear(), m.quarter()]],
  ['get(units)', (m) => ['y', 'M', 'D', 'd', 'h', 'm', 's', 'ms', 'Q', 'w', 'W', 'E', 'e', 'DDD', 'GG', 'gg'].map((u) => m.get(u))],
  ['tz()', (m) => m.tz()],
  // zoneAbbr() of an INVALID zoned moment is an artifact of moment-timezone's
  // binary search over NaN; see known-differences.test.ts.
  ['zoneAbbr', (m) => (m.isValid() ? [m.zoneAbbr(), m.zoneName()] : null)],
  ['inspect', (m) => m.inspect()],
  ['creationData', (m) => { const c = m.creationData(); return [c.isUTC, !!c.strict, typeof c.format]; }],
];

const MANIP_OPS: Op[] = [
  ...UNITS.flatMap((u) =>
    [1, -1, 1.5, 13, -40, 0.4].map((n): Op => [`add(${n},${u})`, (m) => m.clone().add(n, u)]),
  ),
  ['subtract(object)', (m) => m.clone().subtract({ d: 2, h: 3, M: 1 })],
  ['add(duration)', (m, M) => m.clone().add(M.duration(36, 'hours'))],
  ['add(string amount)', (m) => m.clone().add('2', 'days')],
  ['add(inverted args)', (m) => m.clone().add('days', 2)],
  ...BOUNDARY_UNITS.flatMap((u): Op[] => [
    [`startOf(${u})`, (m) => m.clone().startOf(u)],
    [`endOf(${u})`, (m) => m.clone().endOf(u)],
  ]),
  ['date(32)', (m) => m.clone().date(32)],
  ['date(0)', (m) => m.clone().date(0)],
  ['month(12)', (m) => m.clone().month(12)],
  ['month(-1)', (m) => m.clone().month(-1)],
  ['month("Feb")', (m) => m.clone().month('Feb')],
  ['year(2025)', (m) => m.clone().year(2025)],
  ['hour(25)', (m) => m.clone().hour(25)],
  ['hour(-1)', (m) => m.clone().hour(-1)],
  ['hour(2)', (m) => m.clone().hour(2)],
  ['minute(90)', (m) => m.clone().minute(90)],
  ['second(-5)', (m) => m.clone().second(-5)],
  ['millisecond(1500)', (m) => m.clone().millisecond(1500)],
  ['day(7)', (m) => m.clone().day(7)],
  ['day("Monday")', (m) => m.clone().day('Monday')],
  ['weekday(8)', (m) => m.clone().weekday(8)],
  ['isoWeekday(7)', (m) => m.clone().isoWeekday(7)],
  ['dayOfYear(400)', (m) => m.clone().dayOfYear(400)],
  ['week(60)', (m) => m.clone().week(60)],
  ['isoWeek(1)', (m) => m.clone().isoWeek(1)],
  ['quarter(4)', (m) => m.clone().quarter(4)],
  ['weekYear(2020)', (m) => m.clone().weekYear(2020)],
  ['isoWeekYear(2020)', (m) => m.clone().isoWeekYear(2020)],
  ['set(object)', (m) => m.clone().set({ year: 2020, month: 1, date: 30 })],
  ['set("date", 31)', (m) => m.clone().set('date', 31)],
  ['utc()', (m) => m.clone().utc()],
  ['utc(true)', (m) => m.clone().utc(true)],
  ['local()', (m) => m.clone().local()],
  ['local(true)', (m) => m.clone().local(true)],
  ['utcOffset(330)', (m) => m.clone().utcOffset(330)],
  ['utcOffset("+05:30", true)', (m) => m.clone().utcOffset('+05:30', true)],
  ['utcOffset(-8)', (m) => m.clone().utcOffset(-8)],
  ['tz(London)', (m) => m.clone().tz('Europe/London')],
  ['tz(Kolkata, true)', (m) => m.clone().tz('Asia/Kolkata', true)],
];

const OTHERS: [string, (M: Lib) => any][] = [
  ['2024-01-31', (M) => M('2024-01-31T00:00:00Z')],
  ['2023-03-12 noon', (M) => M('2023-03-12T12:00:00')],
  ['2023-11-05 fold utc', (M) => M.utc('2023-11-05T06:30:00Z')],
  ['now', (M) => M()],
];

const RELATION_OPS: Op[] = OTHERS.flatMap(([oname, other]): Op[] => [
  ...[undefined, 'y', 'Q', 'M', 'w', 'd', 'h', 'm', 's'].flatMap((u): Op[] => [
    [`diff(${oname},${u})`, (m, M) => m.diff(other(M), u)],
    [`diff(${oname},${u},true)`, (m, M) => m.diff(other(M), u, true)],
  ]),
  ...[undefined, 'day', 'month', 'year', 'week', 'isoWeek', 'hour'].map((u): Op => [
    `compare(${oname},${u})`,
    (m, M) => {
      const o = other(M);
      return [m.isBefore(o, u), m.isAfter(o, u), m.isSame(o, u), m.isSameOrBefore(o, u), m.isSameOrAfter(o, u)];
    },
  ]),
  [`isBetween(${oname})`, (m, M) => ['()', '[]', '(]', '[)'].map((inc) => m.isBetween(M('2020-01-01'), other(M), null, inc))],
  [`from(${oname})`, (m, M) => [m.from(other(M)), m.from(other(M), true), m.to(other(M)), m.to(other(M), true)]],
  [`calendar(${oname})`, (m, M) => m.calendar(other(M))],
  [`diff(${oname} as Date)`, (m, M) => m.diff(other(M).toDate(), 'hours', true)],
  [`compare(${oname} as string)`, (m, M) => m.isBefore(other(M).toISOString())],
]);

const NOW_OPS: Op[] = [
  ['fromNow', (m) => [m.fromNow(), m.fromNow(true), m.toNow()]],
  ['calendar()', (m) => m.calendar()],
  ['calendar(formats)', (m) => m.calendar(null, { sameDay: '[T] LT', sameElse: 'YYYY' })],
];

const LOCALE_OPS: Op[] = ['fr', 'de', 'ja', 'en-gb', 'ru', 'ar'].map((l): Op => [
  `locale(${l})`,
  (m) => {
    const c = m.clone().locale(l);
    return [c.locale(), c.format('LLLL dddd MMMM Do ddd MMM dd A w'), c.fromNow(), c.calendar(), c.weekday()];
  },
]);

// --- Tests ---------------------------------------------------------------------

function expectNoMismatch(bad: string[]): void {
  if (bad.length) throw new Error(`${bad.length} mismatch(es):\n  - ${bad.slice(0, 15).join('\n  - ')}`);
}

describe('conformance — string inputs', () => {
  for (const input of STRING_INPUTS) {
    for (const [mode, build] of buildersFor([input])) {
      test(`${JSON.stringify(input)} ${mode}`, () => {
        expectNoMismatch(compareOps(build, [...CORE_OPS, ...MANIP_OPS]));
      });
    }
  }
});

describe('conformance — relations, relative time and locales', () => {
  const subjects = ['2023-06-15T12:30:45', '2023-03-12T01:30:00', '2023-11-05T01:30:00Z', '2023-06-20T09:00:00', '2023-06-18', '2022-12-31T23:59:59.999'];
  for (const input of subjects) {
    for (const [mode, build] of buildersFor([input]).filter(([n]) => n !== 'parseZone')) {
      test(`${input} ${mode}`, () => {
        expectNoMismatch(compareOps(build, [...RELATION_OPS, ...NOW_OPS, ...LOCALE_OPS]));
      });
    }
  }
});

describe('conformance — format-string parsing', () => {
  for (const [input, fmt, strict] of FORMAT_INPUTS) {
    for (const [mode, build] of buildersFor(strict === undefined ? [input, fmt] : [input, fmt, strict])) {
      test(`${input} / ${JSON.stringify(fmt)}${strict ? ' strict' : ''} ${mode}`, () => {
        expectNoMismatch(compareOps(build, CORE_OPS));
      });
    }
  }
  test('ISO_8601 and RFC_2822 constants', () => {
    expectNoMismatch(compareOps((M) => M('2023-06-15T12:00', M.ISO_8601), CORE_OPS));
    expectNoMismatch(compareOps((M) => M('Thu, 15 Jun 2023 12:00:00 GMT', M.RFC_2822), CORE_OPS));
    expectNoMismatch(compareOps((M) => M('2023-06-15T12:00', [M.ISO_8601, 'DD/MM/YYYY']), CORE_OPS));
  });
});

describe('conformance — other input shapes', () => {
  const inputs: [string, any[]][] = [
    ['number', [1686830400123]],
    ['fractional number', [1686830400123.7]],
    ['Date', [new Date(Date.UTC(2023, 5, 15, 12))]],
    ['invalid Date', [new Date(NaN)]],
    ['array', [[2023, 5, 15, 12, 30]]],
    ['array overflow', [[2023, 13, 40]]],
    ['array of strings', [['2023', '5', '15']]],
    ['empty array', [[]]],
    ['object', [{ year: 2023, month: 5, day: 15, hour: 12 }]],
    ['object aliases', [{ y: 2023, M: 1, d: 29 }]],
    ['empty object', [{}]],
    ['undefined', [undefined]],
    ['null', [null]],
    ['NaN', [NaN]],
  ];
  for (const [label, args] of inputs) {
    for (const [mode, build] of buildersFor(args)) {
      test(`${label} ${mode}`, () => {
        expectNoMismatch(compareOps(build, [...CORE_OPS, ...MANIP_OPS.slice(0, 20)]));
      });
    }
  }
});

describe('conformance — durations', () => {
  const durations: [string, any[]][] = [
    ['1000', [1000]], ['-1000', [-1000]], ['90 minutes', [90, 'minutes']], ['25h ms', [3600000 * 25]],
    ['01:30:00', ['01:30:00']], ['1.02:03:04.5', ['1.02:03:04.5']], ['-00:30', ['-00:30']],
    ['P1Y2M3DT4H5M6S', ['P1Y2M3DT4H5M6S']], ['PT1.5H', ['PT1.5H']], ['-P1D', ['-P1D']],
    ['object', [{ days: 1, hours: 1.5 }]], ['{M:1}', [{ M: 1 }]], ['1.5 hours', [1.5, 'hours']],
    ['1 day', [1, 'day']], ['2 weeks', [2, 'weeks']], ['1 quarter', [1, 'quarter']], ['-3 months', [-3, 'months']],
    ['400 days', [400, 'd']], ['mixed signs', [{ months: 1, days: -40 }]], ['NaN', [NaN]],
    ['invalid units', [{ years: 1.5, months: 1 }]], ['foo', [{ foo: 1 }]], ['none', []], ['string number', ['5000']],
  ];
  const ops: [string, (d: any, M: Lib) => unknown][] = [
    ['as', (d) => ['y', 'Q', 'M', 'w', 'd', 'h', 'm', 's', 'ms'].map((u) => d.as(u))],
    ['asX', (d) => [d.asYears(), d.asMonths(), d.asWeeks(), d.asDays(), d.asHours(), d.asMinutes(), d.asSeconds(), d.asMilliseconds()]],
    ['getters', (d) => [d.years(), d.months(), d.weeks(), d.days(), d.hours(), d.minutes(), d.seconds(), d.milliseconds()]],
    ['get', (d) => ['y', 'M', 'd', 'h', 'm', 's', 'ms'].map((u) => d.get(u))],
    ['humanize', (d) => [d.humanize(), d.humanize(true), d.humanize({ ss: 5, s: 30 }), d.humanize(false, { d: 7, w: 4 })]],
    ['iso', (d) => [d.toISOString(), d.toJSON(), String(d), d.valueOf(), d.isValid()]],
    ['add/subtract', (d, M) => [d.clone().add(1, 'h').toISOString(), d.clone().subtract(M.duration(2, 'd')).toISOString(), d.clone().add('PT1M').toISOString()]],
    ['abs', (d) => d.clone().abs().toISOString()],
    ['locale', (d) => [d.clone().locale('fr').humanize(true), d.clone().locale('de').humanize()]],
    ['moment + duration', (d, M) => M.utc('2023-01-31').add(d).format(ISO_MS)],
  ];
  for (const [label, args] of durations) {
    test(`duration ${label}`, () => {
      const bad: string[] = [];
      for (const [name, op] of ops) {
        const a = run(() => op(raw.duration(...args), raw));
        const b = run(() => op(W.duration(...args), W));
        if (a !== b) bad.push(`${name}\n      moment : ${a}\n      wrapper: ${b}`);
      }
      expectNoMismatch(bad);
    });
  }
  test('relativeTimeThreshold / relativeTimeRounding', () => {
    for (const M of [raw, W]) {
      M.relativeTimeThreshold('s', 10);
      M.relativeTimeRounding(Math.floor);
    }
    try {
      for (const args of [[5, 's'], [50, 's'], [100, 'm'], [20, 'd'], [400, 'd']]) {
        expect(W.duration(...args).humanize()).toBe(raw.duration(...args).humanize());
      }
      expect(W.relativeTimeThreshold('ss')).toBe(raw.relativeTimeThreshold('ss'));
      expect(W.relativeTimeThreshold('nope')).toBe(raw.relativeTimeThreshold('nope'));
    } finally {
      for (const M of [raw, W]) {
        M.relativeTimeThreshold('s', 45);
        M.relativeTimeRounding(Math.round);
      }
    }
  });
});

describe('conformance — statics', () => {
  const statics: [string, (M: Lib) => unknown][] = [
    ['months', (M) => [M.months(), M.monthsShort(), M.months(3), M.monthsShort('-MMM-', 4)]],
    ['weekdays', (M) => [M.weekdays(), M.weekdays(true), M.weekdaysShort(2), M.weekdaysMin(true, 0)]],
    ['normalizeUnits', (M) => ['Days', 'D', 'd', 'isoWeek', 'W', 'DDD', 'bogus'].map((u) => M.normalizeUnits(u))],
    ['min/max', (M) => [M.max(M('2023-01-01'), M('2024-01-01')), M.min([M('2023-01-01'), M('2024-01-01')]), M.max(M('2023-01-01'), M.invalid()).isValid()]],
    ['min()', (M) => M.min()],
    ['unix', (M) => [M.unix(1686830400.5).valueOf(), M.unix(1686830400).format()]],
    ['type guards', (M) => [M.isMoment(M()), M.isMoment({}), M.isDuration(M.duration(1)), M.isDate(new Date()), M.isMoment(null)]],
    ['locale data', (M) => [M.locale(), M.localeData().longDateFormat('LLL'), M.localeData().ordinal(22), M.localeData('fr').months()]],
    ['invalid', (M) => [M.invalid().isValid(), M.invalid().format(), M.invalid({ userInvalidated: true }).parsingFlags().userInvalidated]],
    ['defaults', (M) => [M.defaultFormat, M.defaultFormatUtc, M.HTML5_FMT, M.version]],
    ['tz.zone', (M) => {
      const z = M.tz.zone('America/New_York');
      const t = Date.UTC(2023, 6, 1);
      return [z.name, z.abbr(t), z.utcOffset(t), z.parse(Date.UTC(2023, 2, 12, 2, 30)), M.tz.zone('bogus/zone'), M.tz.zone('america/new_york').name];
    }],
    ['tz parsing', (M) => [
      M.tz('2023-06-15 12:00', 'America/New_York'),
      M.tz('2023-06-15T12:00:00Z', 'America/New_York'),
      M.tz(new Date(Date.UTC(2023, 5, 15)), 'Asia/Kolkata'),
      M.tz(1686830400000, 'Australia/Sydney'),
      M.tz([2023, 5, 15, 12], 'America/New_York'),
      M.tz({ year: 2023, month: 5, day: 15 }, 'Asia/Kolkata'),
      M.tz('15/06/2023 12:00', 'DD/MM/YYYY HH:mm', 'America/New_York'),
      M.tz('1686830400', 'X', 'America/New_York'),
      M.tz('2023-03-12T02:30', 'America/New_York'),
      M.tz('2023-11-05T01:30', 'America/New_York'),
      M.tz(M.utc('2023-06-15T12:00Z'), 'Asia/Kolkata'),
      M.tz('America/New_York').valueOf() === M().valueOf(),
    ]],
    ['tz errors', (M) => {
      const m = M('2023-06-15T12:00:00Z').tz('Not/AZone');
      return [m.format(), m.tz()];
    }],
  ];
  for (const [name, fn] of statics) {
    test(name, () => {
      expect(run(() => fn(W))).toBe(run(() => fn(raw)));
    });
  }

  test('tz.setDefault affects parsing, now, utc and local', () => {
    const ops: [string, (M: Lib) => unknown][] = [
      ['parse naive', (M) => M('2023-06-15T12:00:00')],
      ['parse offset', (M) => M('2023-06-15T12:00:00+02:00')],
      ['parse array', (M) => M([2023, 5, 15, 12])],
      ['parse number', (M) => M(1686830400000)],
      ['now', (M) => M()],
      ['utc', (M) => M.utc('2023-06-15T12:00:00')],
      ['local()', (M) => M('2023-06-15T12:00:00').local()],
      ['format()', (M) => M('2023-06-15T12:00:00').format()],
      ['startOf(day)', (M) => M('2023-03-12T12:00:00').startOf('day')],
      ['add 1 day across DST', (M) => M('2023-03-11T02:30:00').add(1, 'day')],
      ['add 24 hours across DST', (M) => M('2023-03-11T02:30:00').add(24, 'hours')],
      ['hour(2) into gap', (M) => M('2023-03-12T00:30:00').hour(2)],
      ['isDST/zoneAbbr', (M) => [M('2023-01-15').isDST(), M('2023-07-15').isDST(), M('2023-07-15').format('z zz')]],
    ];
    for (const zone of ['America/New_York', 'Europe/London', 'UTC']) {
      raw.tz.setDefault(zone);
      W.tz.setDefault(zone);
      try {
        for (const [name, fn] of ops) {
          expect(`${zone} ${name}: ${run(() => fn(W))}`).toBe(`${zone} ${name}: ${run(() => fn(raw))}`);
        }
      } finally {
        raw.tz.setDefault();
        W.tz.setDefault();
      }
    }
  });

  test('global locale applies to new instances and durations', () => {
    try {
      for (const M of [raw, W]) M.locale('fr');
      const fn = (M: Lib) => [M.locale(), M('2023-06-15').format('LLLL'), M.duration(3, 'days').humanize(), M('2023-06-15').locale()];
      expect(run(() => fn(W))).toBe(run(() => fn(raw)));
    } finally {
      for (const M of [raw, W]) M.locale('en');
    }
  });

  test('defineLocale / updateLocale', () => {
    try {
      const fn = (M: Lib) => {
        M.defineLocale('x-test', { parentLocale: 'en', longDateFormat: { LT: 'HH:mm', LTS: 'HH:mm:ss', L: 'DD/MM/YYYY', LL: 'D MMMM YYYY', LLL: 'D MMMM YYYY HH:mm', LLLL: 'dddd D MMMM YYYY HH:mm' }, week: { dow: 1, doy: 4 } });
        M.updateLocale('x-test', { months: 'Jan_Feb_Mar_Apr_May_Jun_Jul_Aug_Sep_Oct_Nov_Dec'.split('_') });
        const m = M('2023-06-15T12:00:00');
        return [M.locale(), m.format('LLLL L'), m.week(), m.clone().startOf('week').format('L'), M.locales().includes('x-test')];
      };
      expect(run(() => fn(W))).toBe(run(() => fn(raw)));
    } finally {
      for (const M of [raw, W]) {
        M.locale('en');
        M.defineLocale('x-test', null);
      }
    }
  });

  test('moment.fn plugins work on instances', () => {
    for (const M of [raw, W]) M.fn.plusTwoDays = function (this: any) { return this.add(2, 'days'); };
    try {
      expect(W('2023-06-15').plusTwoDays().format('YYYY-MM-DD')).toBe(raw('2023-06-15').plusTwoDays().format('YYYY-MM-DD'));
    } finally {
      for (const M of [raw, W]) delete M.fn.plusTwoDays;
    }
  });
});

describe('conformance — interop with raw moment instances', () => {
  const sources: [string, () => any][] = [
    ['local', () => raw('2023-06-15T12:30:45.123')],
    ['utc', () => raw.utc('2023-06-15T12:30:45Z')],
    ['offset', () => raw.parseZone('2023-06-15T12:30:45+05:30')],
    ['tz', () => raw.tz('2023-06-15T12:30:45', 'Australia/Sydney')],
    ['invalid', () => raw('nope', 'YYYY', true)],
  ];
  for (const [label, src] of sources) {
    test(`wrapper(rawMoment) — ${label}`, () => {
      expect(run(() => W(src()))).toBe(run(() => raw(src())));
      expect(W.isMoment(src())).toBe(true);
      expect(run(() => W('2023-01-01').diff(src(), 'days'))).toBe(run(() => raw('2023-01-01').diff(src(), 'days')));
      expect(run(() => W('2023-01-01').isBefore(src()))).toBe(run(() => raw('2023-01-01').isBefore(src())));
    });
    test(`rawMoment(wrapper instance) — ${label}`, () => {
      const viaWrapper = W(src());
      expect(run(() => raw(viaWrapper))).toBe(run(() => raw(src())));
      expect(raw.isMoment(viaWrapper)).toBe(true);
    });
  }
});
