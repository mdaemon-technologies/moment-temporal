/**
 * Week-of-year math, ported from moment 2.30.1.
 *
 * `dow` is the first day of the week (0 = Sunday) and `doy` determines
 * which week is week 1 (the week containing January (7 + dow - doy)).
 * moment's English locale uses dow 0 / doy 6 (Sunday start, the week
 * containing Jan 1). ISO 8601 is dow 1 / doy 4.
 */
/** UTC epoch for a calendar date without Date.UTC's 0-99 year remapping. */
export declare function utcDateMs(y: number, m?: number, d?: number, h?: number, mi?: number, s?: number, ms?: number): number;
export declare function utcDay(y: number, m: number, d: number): number;
export declare function firstWeekOffset(year: number, dow: number, doy: number): number;
export declare function dayOfYearFromWeeks(year: number, week: number, weekday: number, dow: number, doy: number): {
    year: number;
    dayOfYear: number;
};
export declare function weeksInYear(year: number, dow: number, doy: number): number;
export declare function weekOfYear(mom: any, dow: number, doy: number): {
    week: number;
    year: number;
};
