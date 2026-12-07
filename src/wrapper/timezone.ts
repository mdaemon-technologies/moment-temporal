/**
 * moment.tz — moment-timezone's static surface, backed by Temporal.
 *
 * `moment.tz(input..., zone)` keeps moment-timezone's semantics: inputs that
 * carry no offset are read as wall-clock time IN the zone; inputs with an
 * offset (or instants such as numbers and Dates) are converted to it.
 *
 * Zone data comes from the host's IANA database via Temporal, so
 * `tz.add()`, `tz.link()` and `tz.load()` cannot add zones; they warn once
 * and do nothing. That is one of the documented differences.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { hooks } from './hooks';
import { createUTC } from './parse';
import { isMoment } from './moment-temporal-class';
import { TemporalZone, getZone } from './zone';
import { getTemporal } from '../detect';

let addWarningShown = false;

function warnNoOp(fnName: string): void {
  if (addWarningShown) return;
  addWarningShown = true;
  if (typeof console !== 'undefined' && console.warn) {
    console.warn(
      '[@mdaemon/moment-temporal] moment.tz.' + fnName + '() is a no-op: time zone data comes from the ' +
        "host's IANA database through Temporal and cannot be extended at runtime.",
    );
  }
}

function needsOffset(m: any): boolean {
  const isUnixTimestamp = m._f === 'X' || m._f === 'x';
  return !!(m._a && m._tzm === undefined && !isUnixTimestamp);
}

let zoneExistsWarned = false;

export function createTz(): any {
  const tz: any = function tz(...args: any[]): any {
    const input = args[0];
    const name = args[args.length - 1];
    const out = createUTC(...args.slice(0, -1));
    let zone: TemporalZone | null;
    if (!isMoment(input) && needsOffset(out) && (zone = getZone(name))) {
      out.add(zone.parse(out), 'minutes');
    }
    out.tz(name);
    return out;
  };

  tz.version = '0.5.45';
  tz.dataVersion = '';
  tz.moveInvalidForward = true;
  tz.moveAmbiguousForward = false;
  tz.Zone = TemporalZone;
  tz.needsOffset = needsOffset;

  tz.zone = (name: string): TemporalZone | null => getZone(name);

  tz.zoneExists = (name: string): boolean => {
    if (!zoneExistsWarned) {
      zoneExistsWarned = true;
      if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error("moment.tz.zoneExists('" + name + "') has been deprecated in favor of !moment.tz.zone('" + name + "')");
      }
    }
    return !!getZone(name);
  };

  tz.guess = (_ignoreCache?: boolean): string => getTemporal().Now.timeZoneId();

  tz.names = (): string[] => {
    const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
    const names: string[] = typeof intl.supportedValuesOf === 'function' ? intl.supportedValuesOf('timeZone').slice() : [tz.guess()];
    if (names.indexOf('UTC') === -1) names.push('UTC');
    return names.sort();
  };

  tz.countries = (): string[] => [];
  tz.zonesForCountry = (): null => null;

  tz.setDefault = (name?: string): any => {
    hooks.defaultZone = name ? getZone(name) : null;
    return hooks;
  };

  tz.add = (): void => warnNoOp('add');
  tz.link = (): void => warnNoOp('link');
  tz.load = (): void => warnNoOp('load');

  return tz;
}
