// The ES module entry, resolved through package.json's "exports" -> "import".
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import smoke from './exercise.cjs';

const require = createRequire(import.meta.url);
const raw = require('moment-timezone');
const BUNDLE = new URL('../dist/moment-temporal.mjs', import.meta.url);

/**
 * Evaluates the bundle afresh. Detection runs when the module is evaluated
 * and ES modules are cached by URL, so each test imports a distinct URL.
 *
 * @param {string} tag - Makes the URL unique to the test.
 * @returns {Promise<Function>} The bundle's export.
 */
async function load(tag) {
  return (await import(`${BUNDLE.href}?${tag}`)).default;
}

test('import resolves to dist/moment-temporal.mjs', async () => {
  // import.meta.resolve needs a flag before Node 18.19; when it is missing,
  // the import below still goes through the package's "exports".
  if (typeof import.meta.resolve === 'function') {
    assert.equal(fileURLToPath(import.meta.resolve('@mdaemon/moment-temporal')), fileURLToPath(BUNDLE));
  }
  await smoke.withoutTemporal(async () => {
    smoke.exerciseFallback((await import('@mdaemon/moment-temporal')).default, raw);
  });
});

test('without Temporal, the lazy import yields the installed moment', () =>
  smoke.withoutTemporal(async () => smoke.exerciseFallback(await load('fallback'), raw)));

test('with Temporal, import returns the Temporal wrapper', () =>
  smoke.withTemporal(async () => {
    // The ESM entry never imports moment on this path, so locale output is
    // synthesized from Intl (a documented difference) and is not compared.
    smoke.exerciseTemporal(await load('temporal'), raw, { locales: false });
  }));

test('with Temporal and a moment global, the wrapper uses moment\'s locales', () =>
  smoke.withTemporal(async () => {
    globalThis.moment = raw;
    try {
      smoke.exerciseTemporal(await load('global-moment'), raw, { locales: true });
    } finally {
      delete globalThis.moment;
    }
  }));
