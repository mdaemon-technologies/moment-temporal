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
/** Registered by parse.ts once the creation pipeline is defined. */
export declare function setCreateLocal(fn: (...args: any[]) => any): void;
export declare const hooks: any;
