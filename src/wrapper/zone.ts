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

/* eslint-disable @typescript-eslint/no-explicit-any */

import { getTemporal } from '../detect';
import { zeroFill } from './utils';

const MS_PER_MINUTE = 60000;

let hostZoneCache: string | undefined;

/** IANA id of the host zone (what moment calls "local"). */
export function hostZone(): string {
  if (hostZoneCache === undefined) hostZoneCache = getTemporal().Now.timeZoneId() as string;
  return hostZoneCache;
}

/** Test hook — forget the cached host zone (e.g. after changing process.env.TZ). */
export function resetHostZoneCache(): void {
  hostZoneCache = undefined;
}

function isFixedOffsetId(tz: string): boolean {
  return tz === 'UTC' || /^[+-]\d\d:\d\d$/.test(tz);
}

function fixedOffsetMs(tz: string): number {
  if (tz === 'UTC') return 0;
  const sign = tz[0] === '-' ? -1 : 1;
  return sign * (parseInt(tz.slice(1, 3), 10) * 60 + parseInt(tz.slice(4, 6), 10)) * MS_PER_MINUTE;
}

// --- Offset lookup with a per-zone transition-segment cache -----------------
//
// A zone's offset is constant between two transitions. Asking Temporal for
// the transitions around an instant once lets every later lookup in the same
// interval skip Temporal entirely. With the JavaScript polyfill this is the
// difference between ~20 µs and well under 1 µs per lookup; with native
// Temporal it simply avoids repeated object allocation.

interface Segment {
  start: number; // inclusive epoch ms
  end: number; // exclusive epoch ms
  offset: number; // ms east of UTC
}

const MAX_SEGMENTS_PER_ZONE = 2048;
const DAY_MS = 86400000;
// The JS polyfill's transition search looks back to 1847 and forward to
// about three years from now; beyond those horizons "no transition" only
// means "not searched", so segments are never extended past them.
const SEARCH_FLOOR = Date.UTC(1847, 0, 1);
const searchCeiling = (): number => Date.now() + 3 * 365 * DAY_MS;

const segmentCache = new Map<string, Segment[]>();
const tzObjectCache = new Map<string, any>();

function rawOffsetMs(tz: string, epochMs: number): number {
  return getTemporal().Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(tz).offsetNanoseconds / 1e6;
}

/** Transitions strictly before/after `epochMs` (null when none/unknown), or undefined if unsupported. */
function transitionsAround(tz: string, epochMs: number): { prev: number | null; next: number | null } | undefined {
  const T = getTemporal();
  const toMs = (x: any): number | null => (x ? Number(x.epochMilliseconds) : null);
  if (typeof T.ZonedDateTime.prototype.getTimeZoneTransition === 'function') {
    const next = T.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(tz).getTimeZoneTransition('next');
    const prev = T.Instant.fromEpochMilliseconds(epochMs + 1).toZonedDateTimeISO(tz).getTimeZoneTransition('previous');
    return { prev: toMs(prev), next: toMs(next) };
  }
  if (typeof T.TimeZone === 'function') {
    let tzObj = tzObjectCache.get(tz);
    if (!tzObj) {
      tzObj = T.TimeZone.from(tz);
      tzObjectCache.set(tz, tzObj);
    }
    const next = tzObj.getNextTransition(T.Instant.fromEpochMilliseconds(epochMs));
    const prev = tzObj.getPreviousTransition(T.Instant.fromEpochMilliseconds(epochMs + 1));
    return { prev: toMs(prev), next: toMs(next) };
  }
  return undefined;
}

function findSegment(segs: Segment[], epochMs: number): Segment | undefined {
  let lo = 0;
  let hi = segs.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = segs[mid];
    if (epochMs < s.start) hi = mid - 1;
    else if (epochMs >= s.end) lo = mid + 1;
    else return s;
  }
  return undefined;
}

function insertSegment(tz: string, seg: Segment): void {
  let segs = segmentCache.get(tz);
  if (!segs || segs.length >= MAX_SEGMENTS_PER_ZONE) {
    segs = [];
    segmentCache.set(tz, segs);
  }
  let i = 0;
  while (i < segs.length && segs[i].start < seg.start) i++;
  // Segments come from exact transition boundaries, so they never overlap;
  // guard anyway in case two lookups raced to the same interval.
  if ((i < segs.length && segs[i].start < seg.end) || (i > 0 && segs[i - 1].end > seg.start)) return;
  segs.splice(i, 0, seg);
}

/** Offset (ms east of UTC) of `tz` at the instant `epochMs`. */
export function offsetMsAt(tz: string, epochMs: number): number {
  if (isFixedOffsetId(tz)) return fixedOffsetMs(tz);
  if (!isFinite(epochMs)) return NaN;
  const segs = segmentCache.get(tz);
  if (segs) {
    const hit = findSegment(segs, epochMs);
    if (hit) return hit.offset;
  }
  let offset: number;
  try {
    offset = rawOffsetMs(tz, epochMs);
  } catch {
    return 0;
  }
  try {
    const around = transitionsAround(tz, epochMs);
    if (around) {
      const start = around.prev !== null ? around.prev : epochMs >= SEARCH_FLOOR ? SEARCH_FLOOR : epochMs;
      const ceiling = searchCeiling();
      const end = around.next !== null ? around.next : epochMs < ceiling ? ceiling : epochMs + 1;
      if (start <= epochMs && epochMs < end) insertSegment(tz, { start, end, offset });
    }
  } catch {
    /* no caching for this lookup */
  }
  return offset;
}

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
export function wallToEpoch(tz: string, wallMs: number): number {
  if (!isFinite(wallMs)) return NaN;
  if (isFixedOffsetId(tz)) return wallMs - fixedOffsetMs(tz);
  const before = offsetMsAt(tz, wallMs - DAY_MS);
  const after = offsetMsAt(tz, wallMs + DAY_MS);
  if (before === after) {
    const t = wallMs - before;
    if (offsetMsAt(tz, t) === before) return t;
  } else {
    const tEarly = wallMs - before;
    const tLate = wallMs - after;
    const earlyOk = offsetMsAt(tz, tEarly) === before;
    const lateOk = offsetMsAt(tz, tLate) === after;
    if (earlyOk && lateOk) return Math.min(tEarly, tLate);
    if (earlyOk) return tEarly;
    if (lateOk) return tLate;
  }
  return temporalWallToEpoch(tz, wallMs);
}

function temporalWallToEpoch(tz: string, wallMs: number): number {
  const T = getTemporal();
  const d = new Date(wallMs);
  try {
    const pdt = new T.PlainDateTime(
      d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(),
      d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds(),
    );
    return pdt.toZonedDateTime(tz, { disambiguation: 'compatible' }).epochMilliseconds;
  } catch {
    // Outside Temporal's representable range — fall back to the offset at
    // the nearest representable instant, which is what Date would do.
    return wallMs - offsetMsAt(tz, wallMs);
  }
}

/**
 * Normalize a zone name, or return null if Temporal does not know it.
 * Keeps the caller's identifier (moment-timezone keeps link names such as
 * 'US/Eastern') but fixes its case when Temporal reports the same id.
 */
export function normalizeZoneName(name: string): string | null {
  if (typeof name !== 'string' || !name) return null;
  try {
    const id: string = getTemporal().Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(name).timeZoneId;
    return id.toLowerCase() === name.toLowerCase() ? id : name;
  } catch {
    return null;
  }
}

// --- Abbreviations -----------------------------------------------------------

const dtfCache = new Map<string, Intl.DateTimeFormat>();

function shortZoneName(locale: string, tz: string, epochMs: number): string {
  const key = locale + '|' + tz;
  let f = dtfCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { timeZone: tz, timeZoneName: 'short' });
    dtfCache.set(key, f);
  }
  return f.formatToParts(new Date(epochMs)).find((p) => p.type === 'timeZoneName')?.value ?? '';
}

const GMT_OFFSET_RE = /^(?:GMT|UTC)([+-])(\d{1,2})(?::(\d\d))?$/;
// Offsets with a seconds component only occur for Local Mean Time, which
// tzdata abbreviates as 'LMT'.
const LMT_RE = /^(?:GMT|UTC)[+-]\d{1,2}:\d\d:\d\d$/;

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
export function zoneAbbr(tz: string, epochMs: number): string {
  if (!isFinite(epochMs)) return '';
  if (tz === 'UTC') return 'UTC';
  let last = '';
  for (const locale of ['en-US', 'en-GB', 'en-IN', 'en-AU', 'en-NZ']) {
    try {
      last = shortZoneName(locale, tz, epochMs);
    } catch {
      break;
    }
    if (LMT_RE.test(last)) return 'LMT';
    if (last && !GMT_OFFSET_RE.test(last)) return last;
  }
  const m = GMT_OFFSET_RE.exec(last);
  if (m) {
    const hh = zeroFill(parseInt(m[2], 10), 2);
    return m[1] + hh + (m[3] && m[3] !== '00' ? m[3] : '');
  }
  if (/^[+-]\d\d:\d\d$/.test(tz)) {
    return tz.slice(0, 3) + (tz.slice(4) !== '00' ? tz.slice(4) : '');
  }
  return last;
}

// --- moment-timezone compatible Zone objects -------------------------------

const zoneCache = new Map<string, TemporalZone>();

/**
 * Minimal stand-in for moment-timezone's `Zone`: `name`, `abbr`,
 * `utcOffset`/`offset` (minutes WEST of UTC, moment-timezone's convention)
 * and `parse` (offset for a wall-clock timestamp). Backed by Temporal
 * instead of packed tzdata, so `untils`/`offsets` arrays are not available.
 */
export class TemporalZone {
  name: string;

  constructor(name: string) {
    this.name = name;
  }

  abbr(mom: any): string {
    return zoneAbbr(this.name, +mom);
  }

  utcOffset(mom: any): number {
    return -offsetMsAt(this.name, +mom) / MS_PER_MINUTE;
  }

  offset(mom: any): number {
    return this.utcOffset(mom);
  }

  /**
   * Offset (minutes west) to apply to a wall-clock timestamp. Like
   * moment-timezone, a wall time inside a DST gap is read with the offset in
   * force before the transition, and an ambiguous one with the earlier offset.
   */
  parse(timestamp: any): number {
    const wall = +timestamp;
    return (wallToEpoch(this.name, wall) - wall) / MS_PER_MINUTE;
  }
}

export function getZone(name: any): TemporalZone | null {
  if (name instanceof TemporalZone) return name;
  if (name && typeof name === 'object' && typeof name.name === 'string') name = name.name;
  if (typeof name !== 'string') return null;
  const key = name.toLowerCase();
  let zone = zoneCache.get(key);
  if (zone) return zone;
  const normalized = normalizeZoneName(name);
  if (!normalized) return null;
  zone = new TemporalZone(normalized);
  zoneCache.set(key, zone);
  return zone;
}

/** Fixed-offset zone id Temporal accepts, e.g. 330 → '+05:30'. */
export function offsetId(offsetMinutes: number): string {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const abs = Math.abs(Math.round(offsetMinutes));
  return sign + zeroFill(Math.floor(abs / 60), 2) + ':' + zeroFill(abs % 60, 2);
}
