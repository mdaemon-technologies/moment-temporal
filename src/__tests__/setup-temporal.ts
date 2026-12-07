/**
 * Vitest setup — installs the Temporal polyfill onto globalThis so the
 * Temporal-backed wrapper path is exercised by default.
 *
 * Tests that specifically want to exercise the fallback path (raw moment)
 * must delete globalThis.Temporal and then import the package afresh. See
 * fallback.test.ts.
 */

// The polyfill exposes its own `Temporal` namespace. Consumers install
// whichever polyfill they prefer; we bind it to the global for the test
// run so the wrapper can find it via globalThis.Temporal. It replaces a
// native Temporal too (Node 26+), so every Node version tests the same
// implementation; the smoke tests cover the native one.
import { Temporal } from '@js-temporal/polyfill';

(globalThis as any).Temporal = Temporal;
