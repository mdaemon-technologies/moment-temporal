/**
 * The shared `hooks` object — the callable that becomes the package's
 * default export on the Temporal path.
 *
 * In moment, `hooks` is both the public `moment` function and the place
 * where overridable behavior lives (`moment.now`, `moment.defaultFormat`,
 * `moment.suppressDeprecationWarnings`, `moment.parseTwoDigitYear`, ...).
 * Internal code reads those properties at call time, so a consumer that
 * overrides `moment.now` (for example to freeze time in tests) changes the
 * wrapper's behavior exactly as it would change moment's.
 *
 * This module has no imports so every other wrapper module can depend on it
 * without creating an evaluation-order cycle.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

let createLocalRef: ((...args: any[]) => any) | undefined;

/** Registered by parse.ts once the creation pipeline is defined. */
export function setCreateLocal(fn: (...args: any[]) => any): void {
  createLocalRef = fn;
}

export const hooks: any = function moment(...args: any[]): any {
  return (createLocalRef as (...a: any[]) => any)(...args);
};

hooks.now = function now(): number {
  return Date.now();
};

hooks.suppressDeprecationWarnings = false;
hooks.deprecationHandler = null;

hooks.defaultFormat = 'YYYY-MM-DDTHH:mm:ssZ';
hooks.defaultFormatUtc = 'YYYY-MM-DDTHH:mm:ss[Z]';

// moment-timezone registers `_z` and `_a` so clones carry the zone and the
// parsed date array. Plugins may push further property names here.
hooks.momentProperties = ['_z', '_a'];

// moment-timezone's default zone (moment.tz.setDefault). A Zone object or null.
hooks.defaultZone = null;
