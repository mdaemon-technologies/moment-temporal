/**
 * @mdaemon/moment-temporal — ESM entry with lazy moment loading.
 *
 * This file is the input for the `dist/moment-temporal.mjs` build.
 * It exists as a separate entry from `moment-temporal.ts` so modern ESM
 * bundlers (Vite, Rollup, Webpack 5+) can treat `moment` as a code-split
 * chunk that is only fetched when the fallback path actually runs.
 *
 * `await import('moment')` is a dynamic import; bundlers emit it as a
 * separate chunk. With top-level await, the default export is still a
 * synchronous value from the consumer's point of view.
 *
 * IMPORTANT — detection runs when this module is evaluated. ES imports are
 * hoisted, so a polyfill assignment written in the same file as the import
 * runs too late:
 *
 *   import { Temporal } from '@js-temporal/polyfill';
 *   globalThis.Temporal = Temporal;          // runs AFTER moment-temporal loaded
 *   import moment from '@mdaemon/moment-temporal';
 *
 * Install the polyfill from a separate module imported first (see README).
 *
 * CJS and UMD builds use `moment-temporal.ts`, which imports moment eagerly.
 */

import type moment from 'moment';
import { hasTemporal } from './detect';
import { createMomentTemporalFactory } from './wrapper/factory';

export type MomentTemporalStatic = typeof moment & {
  /** 'temporal' on the Temporal path; undefined when the export is raw moment. */
  backend?: 'temporal';
};

let api: MomentTemporalStatic;

if (hasTemporal()) {
  // Fast path — no moment, no moment-timezone, no dynamic import. If a page
  // already exposes moment as a global (script tags), reuse its locale data.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const globalMoment = (globalThis as any).moment;
  api = createMomentTemporalFactory(
    globalMoment && typeof globalMoment.localeData === 'function' ? globalMoment : undefined,
  );
} else {
  // Lazy path — moment-timezone must load after moment because it augments
  // moment as a side effect of being loaded.
  const momentModule = await import('moment');
  await import('moment-timezone');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  api = ((momentModule as any).default ?? momentModule) as MomentTemporalStatic;
}

export default api;
