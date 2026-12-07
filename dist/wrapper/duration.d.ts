/**
 * Durations — a port of moment 2.30.1's Duration.
 *
 * moment durations are context-free arithmetic: milliseconds, days and
 * months are stored separately and "bubbled" into years/months/days/hours/
 * minutes/seconds with moment's fixed 146097-days-per-400-years ratio. No
 * time zone or calendar is involved, so the port is plain arithmetic and
 * matches moment exactly (including `as('months')`, `humanize()` thresholds
 * and `toISOString()`).
 */
export declare class Duration {
    [key: string]: any;
    constructor(duration: any);
    isValid(): boolean;
    abs(): this;
    add(input: any, value?: any): this;
    subtract(input: any, value?: any): this;
    _bubble(): this;
    as(units: any): number;
    asMilliseconds(): number;
    asSeconds(): number;
    asMinutes(): number;
    asHours(): number;
    asDays(): number;
    asWeeks(): number;
    asMonths(): number;
    asQuarters(): number;
    asYears(): number;
    valueOf(): number;
    clone(): Duration;
    get(units: any): number;
    milliseconds(): number;
    seconds(): number;
    minutes(): number;
    hours(): number;
    days(): number;
    months(): number;
    years(): number;
    weeks(): number;
    humanize(argWithSuffix?: any, argThresholds?: any): string;
    toISOString(): string;
    toString(): string;
    toJSON(): string;
    locale(key?: any): any;
    localeData(): any;
}
export declare function getSetRelativeTimeRounding(roundingFunction?: any): any;
export declare function getSetRelativeTimeThreshold(threshold: string, limit?: any): any;
export declare function isDuration(obj: any): boolean;
export declare function createDuration(input?: any, key?: any): Duration;
export declare function createInvalidDuration(): Duration;
