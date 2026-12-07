'use strict';
/**
 * Smoke checks for the built bundles, shared by the smoke.test.* files.
 *
 * The full suite runs under Vitest, which needs Node 22.12 or later, but the
 * package supports Node 18. These checks run on
 * every supported Node version with nothing but node:test, node:assert and
 * the runtime packages (moment, moment-timezone, and @js-temporal/polyfill
 * where the host has no Temporal), so they need no TypeScript and no build
 * tools. The full suite pins behavior; these check that each bundle loads,
 * picks the right path, and agrees with moment-timezone.
 *
 * Plain JavaScript on purpose: keep it to syntax and APIs Node 18.0 has. Each
 * file is run with plain `node`, not `node --test`, which Node 18.0 lacks;
 * node:test still runs the tests and sets a failing exit code.
 */
const assert = require('node:assert/strict');

/**
 * Operations run on both the bundle and moment-timezone; the results must be
 * identical (moment is the spec). Explicit zones and UTC keep them independent
 * of the host zone. Zone abbreviations (`z`) are left out: they come from Intl
 * on the Temporal path, a documented difference.
 */
const OPERATIONS = [
  ['tz parse', m => m.tz('2023-06-15T12:00', 'America/New_York').format()],
  ['DST gap, add 1 second', m => m.utc('2023-03-12T06:59:59Z').tz('America/New_York').add(1, 'second').format()],
  ['DST fold, wall time', m => m.tz('2023-11-05 01:30', 'America/New_York').format()],
  ['southern hemisphere DST', m => m.utc('2024-04-06T15:30:00Z').tz('Australia/Sydney').add(1, 'hour').format()],
  ['45-minute offset', m => m.utc('2024-01-15T00:00:00Z').tz('Pacific/Chatham').format('YYYY-MM-DD HH:mm Z')],
  ['zone offset', m => m.tz.zone('Asia/Kolkata').utcOffset(1700000000000)],
  ['month overflow', m => m.utc('2024-01-31').add(1, 'month').format('YYYY-MM-DD')],
  ['startOf isoWeek', m => m.utc('2024-05-15T10:20:30Z').startOf('isoWeek').toISOString()],
  ['fractional diff', m => m.utc('2020-01-01').diff(m.utc('2024-03-01'), 'months', true)],
  ['strict format parse', m => m.utc('2024-07-04 09:30', 'YYYY-MM-DD HH:mm', true).format()],
  ['strict parse rejects', m => m('2024-13-01', 'YYYY-MM-DD', true).isValid()],
  ['format tokens', m => m.utc('2024-02-29T13:05:09.123Z').format('dddd, MMMM Do YYYY, h:mm:ss.SSS a [W]w')],
  ['duration humanize', m => m.duration(90, 'minutes').humanize()],
  ['ISO duration', m => m.duration('P1DT2H30M').asHours()],
  ['relative time', m => m.utc('2024-01-01').from(m.utc('2024-03-15'))],
];

/** Locale output, compared only where the bundle can reach moment's locale files. */
const LOCALE_OPERATIONS = [
  ['locale fr', m => m.utc(1700000000000).locale('fr').format('LLLL')],
  ['locale de relative', m => m.utc('2024-01-01').locale('de').from(m.utc('2024-03-15'))],
];

/**
 * Checks a bundle that loaded with Temporal present: it is the wrapper, not
 * moment, and it agrees with moment-timezone.
 *
 * @param {Function} mt - The bundle's export.
 * @param {Function} raw - moment-timezone (the installed moment, augmented).
 * @param {{ locales: boolean }} options - Whether to compare locale output.
 */
function exerciseTemporal(mt, raw, options) {
  assert.equal(typeof mt, 'function', 'the export is callable');
  assert.notEqual(mt, raw, 'the export is the wrapper, not moment');
  assert.equal(mt.backend, 'temporal');

  const operations = options.locales ? OPERATIONS.concat(LOCALE_OPERATIONS) : OPERATIONS;
  for (const [label, op] of operations) {
    assert.equal(op(mt), op(raw), label);
  }

  // Instances interoperate with raw moment in both directions.
  assert.equal(mt.isMoment(raw()), true, 'wrapper recognizes a raw moment');
  assert.equal(raw.isMoment(mt()), true, 'moment recognizes a wrapper instance');
  assert.equal(mt.utc('2024-01-01').isBefore(raw.utc('2024-06-01')), true, 'compares against a raw moment');
}

/**
 * Checks a bundle that loaded without Temporal: the export is the installed
 * moment itself, with moment-timezone on it.
 *
 * @param {Function} mod - The bundle's export.
 * @param {Function} raw - The installed moment (from moment-timezone).
 */
function exerciseFallback(mod, raw) {
  assert.equal(mod, raw, 'the export is the installed moment');
  assert.equal(mod.backend, undefined);
  assert.equal(typeof mod.tz, 'function', 'moment-timezone is loaded');
  assert.equal(mod.tz('2023-06-15T12:00', 'America/New_York').format(), '2023-06-15T12:00:00-04:00');
}

/**
 * The Temporal implementation to install: the host's own where it has one,
 * otherwise the polyfill. Captured once, before any test removes the global.
 */
const Temporal = globalThis.Temporal || require('@js-temporal/polyfill').Temporal;

/**
 * Runs `fn` with globalThis.Temporal set to `value` (or removed when
 * undefined), then restores the host's original.
 *
 * @param {object | undefined} value - The Temporal namespace, or undefined.
 * @param {Function} fn - The test body; may be async.
 */
async function withGlobalTemporal(value, fn) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Temporal');
  if (value === undefined) {
    delete globalThis.Temporal;
  } else {
    Object.defineProperty(globalThis, 'Temporal', { value, writable: true, configurable: true });
  }
  try {
    return await fn();
  } finally {
    delete globalThis.Temporal;
    if (original) {
      Object.defineProperty(globalThis, 'Temporal', original);
    }
  }
}

module.exports = {
  Temporal,
  exerciseFallback,
  exerciseTemporal,
  withTemporal: fn => withGlobalTemporal(Temporal, fn),
  withoutTemporal: fn => withGlobalTemporal(undefined, fn),
};
