/**
 * Creation and parsing — a port of moment 2.30.1's construction pipeline.
 *
 * Inputs flow exactly as in moment: ISO 8601 (all of moment's extended and
 * basic forms, week and ordinal dates), RFC 2822, ASP.NET JSON dates,
 * format strings (`moment(str, 'DD/MM/YYYY')`, format arrays, strict mode),
 * arrays, objects, Dates, numbers, other moments, and finally moment's
 * deprecated `Date`-constructor fallback.
 *
 * The parsers produce wall-clock fields (`config._a`) plus an optional
 * offset (`config._tzm`). Converting wall-clock fields to an instant is the
 * only time-zone-dependent step, and it goes through Temporal (zone.ts).
 */
import { MomentTemporal } from './moment-temporal-class';
/** ECMAScript TimeClip: what `new Date(x).getTime()` would hold. */
export declare function timeClip(t: number): number;
export declare const matchOffset: RegExp;
export declare const matchShortOffset: RegExp;
export declare function defaultParsingFlags(): any;
export declare function getParsingFlags(m: any): any;
/** moment's isValid(m) for both configs (epoch in `_d`) and instances (`_t`). */
export declare function isValidConfig(m: any): boolean;
export declare function offsetFromString(matcher: RegExp, string: any): number | null;
/** Wall-clock fields (Date-style overflow) → instant in the host zone. */
export declare function localWallToEpoch(wallMs: number): number;
export declare const ISO_8601: () => void;
export declare const RFC_2822: () => void;
export declare function configFromStringAndFormat(config: any): void;
export declare function prepareConfig(config: any): any;
export declare function createLocalOrUTC(input: any, format: any, locale: any, strict: any, isUTC: boolean): MomentTemporal;
export declare function createLocal(input?: any, format?: any, locale?: any, strict?: any): MomentTemporal;
export declare function createUTC(input?: any, format?: any, locale?: any, strict?: any): MomentTemporal;
export declare function createInvalid(flags?: any): MomentTemporal;
