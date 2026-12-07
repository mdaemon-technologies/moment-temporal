'use strict';
// The CommonJS entry, resolved through package.json's "exports" -> "require".
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const smoke = require('./exercise.cjs');

const BUNDLE = path.resolve(__dirname, '..', 'dist', 'moment-temporal.cjs');
const raw = require('moment-timezone');

/**
 * Loads the bundle afresh. Detection runs when the module is evaluated, so
 * each test drops the cached copy first.
 *
 * @returns {Function} The bundle's export.
 */
function load() {
  delete require.cache[BUNDLE];
  return require('@mdaemon/moment-temporal');
}

test('require() resolves to dist/moment-temporal.cjs', () => {
  assert.equal(require.resolve('@mdaemon/moment-temporal'), BUNDLE);
});

test('without Temporal, require() returns the installed moment', () =>
  smoke.withoutTemporal(() => smoke.exerciseFallback(load(), raw)));

test('with Temporal, require() returns the Temporal wrapper', () =>
  smoke.withTemporal(() => smoke.exerciseTemporal(load(), raw, { locales: true })));
