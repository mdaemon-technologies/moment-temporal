'use strict';
// The UMD bundle, as a <script> tag loads it: window.MomentTemporal.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const smoke = require('./exercise.cjs');

const BUNDLE = path.resolve(__dirname, '..', 'dist', 'moment-temporal.umd.js');
const raw = require('moment-timezone');

/**
 * Runs the bundle as a classic script in a fresh context, the way a browser
 * does. The package is "type": "module", so Node itself would load a .js
 * file as ESM.
 *
 * @param {object} context - The script's global object.
 * @returns {object} The context, after the bundle has run.
 */
function runScript(context) {
  vm.runInNewContext(fs.readFileSync(BUNDLE, 'utf8'), context, { filename: BUNDLE });
  return context;
}

test('without Temporal, window.MomentTemporal is the moment global', () => {
  // moment-timezone's script tag augments the moment global in place. A new
  // context gets its own built-ins, a native Temporal (Node 26+) among them,
  // so leaving Temporal out is not enough: the context property hides it.
  const window = runScript({ moment: raw, Temporal: undefined });
  smoke.exerciseFallback(window.MomentTemporal, raw);
});

test('a sloppy-mode script concatenated after the bundle still runs', () => {
  // Sites that bundle vendor scripts by concatenation put code after this one.
  // The bundle's "use strict" must stay inside its UMD factory: at file level
  // it would make the rest of the file strict, and this assignment to an
  // undeclared variable would throw.
  const window = { moment: raw, Temporal: undefined };
  vm.runInNewContext(`${fs.readFileSync(BUNDLE, 'utf8')}\n;sloppyGlobal = 42;\n`, window, { filename: BUNDLE });
  assert.equal(window.sloppyGlobal, 42);
  smoke.exerciseFallback(window.MomentTemporal, raw);
});

test('with Temporal, window.MomentTemporal is the Temporal wrapper', () => {
  const window = runScript({ moment: raw, Temporal: smoke.Temporal });
  smoke.exerciseTemporal(window.MomentTemporal, raw, { locales: true });
});

test('under a CommonJS loader, the bundle fills module.exports', () => {
  // The bundle's CommonJS branch, which bundlers such as webpack 4 use.
  const module = { exports: {} };
  runScript({ module, exports: module.exports, require, Temporal: smoke.Temporal });
  smoke.exerciseTemporal(module.exports, raw, { locales: true });
});
