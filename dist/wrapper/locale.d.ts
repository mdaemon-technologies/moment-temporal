/**
 * Locales — a port of moment 2.30.1's Locale class and registry.
 *
 * Because the Locale API is moment's own, `moment.defineLocale(name, cfg)`
 * and `moment.updateLocale(name, cfg)` accept the same config objects that
 * moment's locale files use, and produce identical output.
 *
 * Resolution order for a locale key that is not registered yet:
 *   1. moment's locale registry, through the optional bridge installed by
 *      the CJS/UMD entry (raw moment is already loaded there). In Node this
 *      also auto-loads `moment/locale/<name>`, exactly as moment does, so the
 *      output is byte-identical.
 *   2. moment's substring fallback ('en-us' → 'en').
 *   3. A locale synthesized from Intl (month/weekday names, long date
 *      formats, week rules, relative time). This is the documented
 *      difference: Intl's strings, not moment's locale file.
 *   4. The global locale.
 */
export declare const defaultLocaleMonths: string[];
export declare const defaultLocaleMonthsShort: string[];
export declare const defaultLocaleWeekdays: string[];
export declare const defaultLocaleWeekdaysShort: string[];
export declare const matchWord: RegExp;
export declare class Locale {
    [key: string]: any;
    constructor(config?: any);
    set(config: any): void;
    calendar(key: string, mom: any, now: any): any;
    longDateFormat(key: string): string;
    invalidDate(): string;
    ordinal(number: any, _token?: string): string;
    preparse(string: string): string;
    postformat(string: string): string;
    relativeTime(number: number, withoutSuffix: boolean, string: string, isFuture: boolean): string;
    pastFuture(diff: number, output: string): string;
    months(m?: any, format?: string): any;
    monthsShort(m?: any, format?: string): any;
    private _handleStrictMonthParse;
    monthsParse(monthName: string, format?: string, strict?: boolean): number | null | undefined;
    private _computeMonthsParse;
    monthsShortRegex(isStrict: boolean): RegExp;
    monthsRegex(isStrict: boolean): RegExp;
    week(mom: any): number;
    firstDayOfWeek(): number;
    firstDayOfYear(): number;
    weekdays(m?: any, format?: string): any;
    weekdaysShort(m?: any, _format?: string): any;
    weekdaysMin(m?: any, _format?: string): any;
    private _handleStrictWeekdayParse;
    weekdaysParse(weekdayName: string, format?: string, strict?: boolean): number | null | undefined;
    private _computeWeekdaysParse;
    weekdaysRegex(isStrict: boolean): RegExp;
    weekdaysShortRegex(isStrict: boolean): RegExp;
    weekdaysMinRegex(isStrict: boolean): RegExp;
    isPM(input: any): boolean;
    meridiem(hours: number, _minutes: number, isLower: boolean): string;
    eras(_m?: any, _format?: string): any[];
    erasParse(eraName: string, format: string, strict: boolean): any;
    erasConvertYear(era: any, year: number | undefined): number;
    private _computeErasParse;
    erasNameRegex(isStrict: boolean): RegExp;
    erasAbbrRegex(isStrict: boolean): RegExp;
    erasNarrowRegex(isStrict: boolean): RegExp;
}
export declare function setLocaleBridge(bridge: ((name: string) => any) | null): void;
export declare function getSetGlobalLocale(key?: any, values?: any): string;
export declare function defineLocale(name: string, config: any): Locale | null;
export declare function updateLocale(name: string, config: any): Locale | null | undefined;
export declare function getLocale(key?: any): Locale;
export declare function listLocales(): string[];
