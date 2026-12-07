/**
 * Temporal engine — every time-zone decision the wrapper makes goes through
 * this module.
 *
 * moment answers time-zone questions with the host `Date` (local mode) or
 * with moment-timezone's bundled tzdata (tz mode). The wrapper answers them
 * with Temporal instead:
 *
 *   - offset of a zone at an instant          → Temporal.Instant#toZonedDateTimeISO
 *   - instant for a wall-clock time in a zone → Temporal.PlainDateTime#toZonedDateTime
 *                                              with disambiguation 'compatible',
 *                                              which is exactly how Date resolves
 *                                              DST gaps (move forward) and folds
 *                                              (earlier offset)
 *   - host zone                               → Temporal.Now.timeZoneId()
 *   - zone validation / name normalization    → Temporal
 *
 * Everything else (calendar arithmetic on wall-clock fields) is plain
 * arithmetic and does not depend on a time zone.
 */
/** IANA id of the host zone (what moment calls "local"). */
export declare function hostZone(): string;
/** Test hook — forget the cached host zone (e.g. after changing process.env.TZ). */
export declare function resetHostZoneCache(): void;
/** Offset (ms east of UTC) of `tz` at the instant `epochMs`. */
export declare function offsetMsAt(tz: string, epochMs: number): number;
/**
 * Instant for the wall-clock time `wallMs` (wall fields encoded as if UTC)
 * in zone `tz`, resolving DST gaps and folds the way `Date` does
 * (Temporal's disambiguation 'compatible').
 *
 * Fast path: with at most one transition within a day either side, the
 * candidates are `wall - offsetBefore` and `wall - offsetAfter`; a fold keeps
 * the earlier instant and a gap uses the offset before the transition. Any
 * case the fast path cannot verify goes to Temporal directly.
 */
export declare function wallToEpoch(tz: string, wallMs: number): number;
/**
 * Normalize a zone name, or return null if Temporal does not know it.
 * Keeps the caller's identifier (moment-timezone keeps link names such as
 * 'US/Eastern') but fixes its case when Temporal reports the same id.
 */
export declare function normalizeZoneName(name: string): string | null;
/**
 * Zone abbreviation in the style of tzdata (what moment-timezone prints for
 * the `z` token): 'EST', 'CEST', 'AEDT', or numeric '+09' / '+0530' when no
 * alphabetic abbreviation is in common use.
 *
 * Intl only exposes abbreviations per display locale, so English locales
 * whose region uses the zone are tried in turn. Zones that Intl never
 * abbreviates in English (e.g. Asia/Tokyo) fall back to the numeric form —
 * one of the documented differences from moment-timezone.
 */
export declare function zoneAbbr(tz: string, epochMs: number): string;
/**
 * Minimal stand-in for moment-timezone's `Zone`: `name`, `abbr`,
 * `utcOffset`/`offset` (minutes WEST of UTC, moment-timezone's convention)
 * and `parse` (offset for a wall-clock timestamp). Backed by Temporal
 * instead of packed tzdata, so `untils`/`offsets` arrays are not available.
 */
export declare class TemporalZone {
    name: string;
    constructor(name: string);
    abbr(mom: any): string;
    utcOffset(mom: any): number;
    offset(mom: any): number;
    /**
     * Offset (minutes west) to apply to a wall-clock timestamp. Like
     * moment-timezone, a wall time inside a DST gap is read with the offset in
     * force before the transition, and an ambiguous one with the earlier offset.
     */
    parse(timestamp: any): number;
}
export declare function getZone(name: any): TemporalZone | null;
/** Fixed-offset zone id Temporal accepts, e.g. 330 → '+05:30'. */
export declare function offsetId(offsetMinutes: number): string;
