/**
 * Factory — assembles moment's static surface on the shared `hooks`
 * callable (the Temporal path's default export). The property list mirrors
 * moment 2.30.1 plus moment-timezone's `moment.tz` namespace.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { hooks } from './hooks';
import { deprecate, isArray, isDate, isNumber } from './utils';
import { normalizeUnits } from './units';
import { MomentTemporal, isMoment } from './moment-temporal-class';
import {
  Duration, createDuration, createInvalidDuration, getSetRelativeTimeRounding,
  getSetRelativeTimeThreshold, isDuration,
} from './duration';
import {
  ISO_8601, RFC_2822, createInvalid, createLocal, createUTC,
} from './parse';
import {
  defineLocale, getLocale, getSetGlobalLocale, listLocales, setLocaleBridge, updateLocale,
} from './locale';
import { createTz } from './timezone';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type MomentLike = any;

function pickBy(fn: 'isBefore' | 'isAfter', moments: any[]): any {
  if (moments.length === 1 && isArray(moments[0])) moments = moments[0];
  if (!moments.length) return createLocal();
  let res = moments[0];
  for (let i = 1; i < moments.length; ++i) {
    if (!moments[i].isValid() || moments[i][fn](res)) res = moments[i];
  }
  return res;
}

function listGet(format: string, index: number, field: string, setter: string): any {
  const locale = getLocale();
  const utc = createUTC().set(setter, index);
  return (locale as any)[field](utc, format);
}

function listMonthsImpl(format: any, index: any, field: string): any {
  if (isNumber(format)) {
    index = format;
    format = undefined;
  }
  format = format || '';
  if (index != null) return listGet(format, index, field, 'month');
  const out = [];
  for (let i = 0; i < 12; i++) out[i] = listGet(format, i, field, 'month');
  return out;
}

function listWeekdaysImpl(localeSorted: any, format: any, index: any, field: string): any {
  if (typeof localeSorted === 'boolean') {
    if (isNumber(format)) {
      index = format;
      format = undefined;
    }
    format = format || '';
  } else {
    format = localeSorted;
    index = format;
    localeSorted = false;
    if (isNumber(format)) {
      index = format;
      format = undefined;
    }
    format = format || '';
  }
  const locale = getLocale();
  const shift = localeSorted ? locale._week.dow : 0;
  if (index != null) return listGet(format, (index + shift) % 7, field, 'day');
  const out = [];
  for (let i = 0; i < 7; i++) out[i] = listGet(format, (i + shift) % 7, field, 'day');
  return out;
}

let built = false;

/**
 * Returns the moment-shaped callable for the Temporal path.
 *
 * @param rawMoment Optional real moment module. When given (the CJS/UMD
 *   entries already load it), moment's own locale data is adopted on demand
 *   so non-English output matches moment exactly.
 */
export function createMomentTemporalFactory(rawMoment?: any): MomentLike {
  if (rawMoment) {
    setLocaleBridge((name: string) => {
      if (typeof rawMoment.localeData !== 'function') return null;
      const ld = rawMoment.localeData(name);
      return ld && ld._abbr === name ? ld._config : null;
    });
  }
  if (built) return hooks;
  built = true;

  const fn = hooks;

  fn.version = '2.30.1';
  fn.backend = 'temporal';

  fn.fn = MomentTemporal.prototype;
  fn.prototype = MomentTemporal.prototype;

  fn.utc = createUTC;
  fn.unix = (input: any) => createLocal(input * 1000);
  fn.parseZone = (...args: any[]) => createLocal(...args).parseZone();
  fn.invalid = createInvalid;
  fn.min = (...args: any[]) => pickBy('isBefore', args);
  fn.max = (...args: any[]) => pickBy('isAfter', args);

  fn.isMoment = isMoment;
  fn.isDate = isDate;
  fn.isDuration = isDuration;

  fn.duration = createDuration;
  fn.duration.fn = Duration.prototype;
  fn.duration.invalid = createInvalidDuration;

  fn.locale = getSetGlobalLocale;
  fn.localeData = getLocale;
  fn.defineLocale = defineLocale;
  fn.updateLocale = updateLocale;
  fn.locales = listLocales;
  fn.lang = deprecate('moment.lang is deprecated. Use moment.locale instead.', getSetGlobalLocale);
  fn.langData = deprecate('moment.langData is deprecated. Use moment.localeData instead.', getLocale);

  fn.months = (format?: any, index?: any) => listMonthsImpl(format, index, 'months');
  fn.monthsShort = (format?: any, index?: any) => listMonthsImpl(format, index, 'monthsShort');
  fn.weekdays = (localeSorted?: any, format?: any, index?: any) => listWeekdaysImpl(localeSorted, format, index, 'weekdays');
  fn.weekdaysShort = (localeSorted?: any, format?: any, index?: any) => listWeekdaysImpl(localeSorted, format, index, 'weekdaysShort');
  fn.weekdaysMin = (localeSorted?: any, format?: any, index?: any) => listWeekdaysImpl(localeSorted, format, index, 'weekdaysMin');

  fn.normalizeUnits = normalizeUnits;
  fn.relativeTimeRounding = getSetRelativeTimeRounding;
  fn.relativeTimeThreshold = getSetRelativeTimeThreshold;

  fn.ISO_8601 = ISO_8601;
  fn.RFC_2822 = RFC_2822;
  fn.HTML5_FMT = {
    DATETIME_LOCAL: 'YYYY-MM-DDTHH:mm',
    DATETIME_LOCAL_SECONDS: 'YYYY-MM-DDTHH:mm:ss',
    DATETIME_LOCAL_MS: 'YYYY-MM-DDTHH:mm:ss.SSS',
    DATE: 'YYYY-MM-DD',
    TIME: 'HH:mm',
    TIME_SECONDS: 'HH:mm:ss',
    TIME_MS: 'HH:mm:ss.SSS',
    WEEK: 'GGGG-[W]WW',
    MONTH: 'YYYY-MM',
  };

  // moment-timezone
  fn.tz = createTz();
  fn.updateOffset = (mom: any, keepTime?: boolean) => {
    if (mom && typeof mom._mtUpdateOffset === 'function') mom._mtUpdateOffset(keepTime);
  };

  return fn;
}
