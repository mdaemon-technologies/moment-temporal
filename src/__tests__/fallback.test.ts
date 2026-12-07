/**
 * Fallback contract: when globalThis.Temporal is not present, the package
 * default export must be the installed `moment` module itself — not a
 * wrapper, not a lookalike. `momentTemporal === moment` should hold so
 * consumer code that tests `moment.isMoment(x)` or relies on prototype
 * identity keeps working.
 *
 * Detection runs when an entry module is evaluated, so each test resets the
 * module registry and imports the entry afresh under the mutated
 * globalThis.Temporal. moment itself is an external dependency that the
 * reset does not touch, so `import('moment')` is the same object the entry
 * imports. Both entries are covered: the eager CJS/UMD entry and the lazy
 * ESM entry (top-level await).
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import realMoment from 'moment';
import { hasTemporal } from '../detect';

type Entry = { default: any };

const ENTRIES: [string, () => Promise<Entry>][] = [
  ['moment-temporal (CJS/UMD entry)', () => import('../moment-temporal')],
  ['moment-temporal.esm (ESM entry)', () => import('../moment-temporal.esm')],
];

/** Evaluates the entry afresh, so detection runs under the current globals. */
async function load(entry: () => Promise<Entry>) {
  vi.resetModules();
  return (await entry()).default;
}

describe('fallback — when Temporal is absent', () => {
  const savedTemporal = (globalThis as unknown as { Temporal?: unknown }).Temporal;

  beforeEach(() => {
    delete (globalThis as unknown as { Temporal?: unknown }).Temporal;
  });

  afterEach(() => {
    (globalThis as unknown as { Temporal?: unknown }).Temporal = savedTemporal;
  });

  test('hasTemporal() returns false', () => {
    expect(hasTemporal()).toBe(false);
  });

  describe.each(ENTRIES)('%s', (_name, entry) => {
    test('default export is identity-equal to real moment', async () => {
      // In the fallback branch the default export must BE real moment.
      expect(await load(entry)).toBe(realMoment);
    });

    test('fallback exposes moment-timezone extensions on the returned function', async () => {
      const pkg = await load(entry);
      // moment-timezone extends moment with .tz(), .tz.guess(), etc.
      expect(typeof pkg.tz).toBe('function');
      expect(typeof pkg.tz.guess).toBe('function');
      expect(typeof pkg.tz.names).toBe('function');
    });
  });
});

describe('detection — when Temporal is present', () => {
  test('hasTemporal() returns true with the polyfill installed by setup', () => {
    expect(hasTemporal()).toBe(true);
  });

  test.each(ENTRIES)('%s: default export is NOT the raw moment function', async (_name, entry) => {
    const pkg = await load(entry);
    expect(pkg).not.toBe(realMoment);
    expect(typeof pkg).toBe('function');
    expect(typeof pkg.isMoment).toBe('function');
    expect(pkg.backend).toBe('temporal');
  });
});
