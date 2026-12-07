/**
 * Known differences — the complete allow-list of places where the Temporal
 * path deliberately does NOT match moment + moment-timezone. Everything else
 * must match (see conformance.test.ts).
 *
 * Each difference exists because the data moment-timezone bundles is not
 * available through Temporal/Intl, not because of a semantic choice. If you
 * close one of these gaps, move its cases into the conformance harness and
 * update the README's "Known differences" section in the same change.
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import momentTimezone from 'moment-timezone';
import wrapper from '../moment-temporal';
import { createMomentTemporalFactory } from '../wrapper/factory';
import { setLocaleBridge } from '../wrapper/locale';

const raw: any = momentTimezone;
const W: any = wrapper;

describe('known difference 1 — zone abbreviations come from Intl', () => {
  test('zones with an English Intl abbreviation match moment-timezone', () => {
    for (const [zone, ts] of [
      ['America/New_York', '2023-06-15T12:00Z'],
      ['Europe/Paris', '2023-01-15T12:00Z'],
      ['Australia/Sydney', '2023-06-15T12:00Z'],
      ['Asia/Kolkata', '2023-06-15T12:00Z'],
    ]) {
      expect(W.tz(ts, zone).format('z')).toBe(raw.tz(ts, zone).format('z'));
    }
  });

  test('zones Intl never abbreviates in English print a tzdata-style numeric offset', () => {
    expect(raw.tz('2023-06-15T12:00Z', 'Asia/Tokyo').format('z')).toBe('JST');
    expect(W.tz('2023-06-15T12:00Z', 'Asia/Tokyo').format('z')).toBe('+09');
  });

  test('zoneAbbr() of an invalid zoned moment is empty (moment-timezone returns an arbitrary period abbreviation)', () => {
    expect(W.tz('nope', 'America/New_York').zoneAbbr()).toBe('');
  });
});

describe('known difference 2 — zone data is the host IANA database', () => {
  test('tz.add / tz.link / tz.load are no-ops that warn once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      W.tz.add('Custom/Zone|CST|60|0|');
      W.tz.link('Custom/Zone|Custom/Alias');
      W.tz.load({ zones: [], links: [], version: 'x' });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(W.tz.zone('Custom/Zone')).toBeNull();
    } finally {
      warn.mockRestore();
    }
  });

  test('tz.names() lists the host canonical zones (plus UTC), sorted', () => {
    const names: string[] = W.tz.names();
    expect(names).toContain('America/New_York');
    expect(names).toContain('UTC');
    expect([...names].sort()).toEqual(names);
  });

  test('Zone objects have no packed tzdata arrays', () => {
    const zone = W.tz.zone('America/New_York');
    expect(zone.untils).toBeUndefined();
    expect(zone.offsets).toBeUndefined();
    expect(typeof zone.utcOffset(Date.UTC(2023, 0, 1))).toBe('number');
  });
});

describe('known difference 3 — locales when moment itself is not loaded', () => {
  // The CJS/UMD entries load moment anyway, so they adopt moment's locale
  // files and match exactly (covered by conformance). The ESM entry on a
  // Temporal-capable host never loads moment; there, locales other than 'en'
  // are built from Intl unless the app calls moment.defineLocale().
  afterEach(() => {
    createMomentTemporalFactory(raw); // reinstall the bridge
    W.locale('en');
  });

  test('without moment, an unregistered locale is synthesized from Intl', () => {
    setLocaleBridge(null);
    const m = W.utc('2023-06-15T15:04:05Z').locale('sv');
    expect(m.locale()).toBe('sv');
    expect(m.format('MMMM')).toBe(new Intl.DateTimeFormat('sv', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 5, 15))));
    expect(m.format('dddd')).toBe(new Intl.DateTimeFormat('sv', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 5, 15))));
    // Week rules come from Intl.Locale weekInfo where the runtime supports it.
    expect(m.localeData().firstDayOfWeek()).toBe(1);
  });

  test('without moment, defineLocale with moment locale config gives moment output', () => {
    setLocaleBridge(null);
    const cfg = raw.localeData('nb')._config;
    W.defineLocale('nb-test', { ...cfg });
    raw.defineLocale('nb-test', { ...cfg });
    try {
      const fn = (M: any) => M.utc('2023-06-15T15:04:05Z').locale('nb-test').format('LLLL dddd Do MMMM');
      expect(fn(W)).toBe(fn(raw));
    } finally {
      W.defineLocale('nb-test', null);
      raw.defineLocale('nb-test', null);
      raw.locale('en');
    }
  });
});

describe('additions (not in moment)', () => {
  test('moment.backend reports the Temporal path', () => {
    expect(W.backend).toBe('temporal');
    expect(raw.backend).toBeUndefined();
  });

  test('toTemporal() exposes the underlying Temporal.ZonedDateTime', () => {
    const zdt = W.tz('2023-06-15T12:00:00', 'America/New_York').toTemporal();
    expect(zdt.toString()).toBe('2023-06-15T12:00:00-04:00[America/New_York]');
    expect(W.utc('2023-06-15T12:00:00Z').toTemporal().timeZoneId).toBe('UTC');
    expect(W.invalid().toTemporal()).toBeNull();
  });
});
