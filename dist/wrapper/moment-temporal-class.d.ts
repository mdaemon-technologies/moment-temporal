/**
 * MomentTemporal — the moment instance type used on the Temporal path.
 *
 * Behavior is moment 2.30.1 + moment-timezone 0.5, method for method. What
 * changes is the engine underneath:
 *
 *   moment stores a `Date` (`_d`) and asks the host `Date` or moment-timezone's
 *   tzdata for offsets. MomentTemporal stores the instant as epoch
 *   milliseconds (`_t`) and asks Temporal (zone.ts) for every offset and every
 *   wall-clock → instant resolution.
 *
 * The instance fields moment exposes (`_isUTC`, `_offset`, `_z`, `_a`, `_i`,
 * `_f`, `_pf`, `_locale`, `_isAMomentObject`, and a read-only `_d`) keep
 * moment's meaning, so moment plugins (`moment.fn.foo = ...`) and code that
 * peeks at them keep working, and raw moment accepts these instances too.
 *
 * Modes (same as moment):
 *   local        _isUTC false            host zone, via Temporal.Now.timeZoneId()
 *   fixed offset _isUTC true, _z null    utc(), utcOffset(n), parseZone()
 *   zone         _isUTC true, _z = Zone  .tz(name), moment.tz(...), tz.setDefault
 */
export declare function isMoment(obj: any): boolean;
/**
 * moment's addSubtract: months and days move the wall clock, milliseconds
 * move the instant. In zone mode the offset is re-resolved afterwards, keeping
 * the wall clock when days or months changed (moment-timezone semantics).
 */
export declare function addSubtract(mom: MomentTemporal, duration: any, isAdding: number, updateOffset?: boolean): void;
export declare class MomentTemporal {
    [key: string]: any;
    _t: number;
    _isUTC: boolean;
    _offset: number;
    _z: any;
    constructor(config: any);
    /** Convert a moment instance from the real moment package. */
    static _fromForeign(raw: any): MomentTemporal;
    /** Current offset in ms east of UTC. */
    _offsetMs(): number;
    /** Wall-clock time as a UTC-encoded epoch (moment's "shifted" date). */
    _wallMs(): number;
    _wall(): Date;
    /** Store a new wall-clock time without re-resolving the zone offset. */
    _storeWall(wallMs: number): void;
    /** moment's get(mom, unit). */
    _get(unit: string): number;
    /** moment's set$1(mom, unit, value). */
    _setRaw(unit: string, value: any): void;
    /** moment's setMonth(mom, value). */
    _setMonthRaw(value: any): void;
    /**
     * Internal utcOffset setter: moment's getSetOffset. With keepLocalTime the
     * wall clock is kept and the instant moves; otherwise the instant is kept.
     *
     * moment's getSetOffset re-runs updateOffset after a keepLocalTime change,
     * but moment-timezone clears `_z` for the duration of that call, so the
     * re-run never changes anything. Not re-running reproduces that exactly
     * (including moment-timezone's wall times inside DST gaps after add/set).
     */
    _setOffsetCore(input: number, keepLocalTime?: boolean): void;
    /**
     * moment-timezone's updateOffset hook: applies tz.setDefault to freshly
     * parsed instances and keeps `_offset` in sync with the zone after every
     * change. The offset itself comes from Temporal.
     */
    _mtUpdateOffset(keepTime?: boolean): void;
    isValid(): boolean;
    parsingFlags(): any;
    invalidAt(): number;
    creationData(): any;
    clone(): MomentTemporal;
    /** Read-only view of moment's `_d` (shifted in UTC/offset/zone mode, as in moment). */
    get _d(): Date;
    get(units: any): any;
    set(units: any, value?: any): any;
    year(value?: any): any;
    month(value?: any): any;
    date(value?: any): any;
    hour(value?: any): any;
    minute(value?: any): any;
    second(value?: any): any;
    millisecond(value?: any): any;
    day(input?: any): any;
    weekday(input?: any): any;
    isoWeekday(input?: any): any;
    dayOfYear(input?: any): any;
    quarter(input?: any): any;
    week(input?: any): any;
    isoWeek(input?: any): any;
    private _getSetWeekYearHelper;
    weekYear(input?: any): any;
    isoWeekYear(input?: any): any;
    weeksInYear(): number;
    weeksInWeekYear(): number;
    isoWeeksInYear(): number;
    isoWeeksInISOWeekYear(): number;
    daysInMonth(): number;
    isLeapYear(): boolean;
    private _eraFind;
    eraName(): string;
    eraNarrow(): string;
    eraAbbr(): string;
    eraYear(): number;
    startOf(units: any): this;
    endOf(units: any): this;
    utcOffset(input?: any, keepLocalTime?: boolean, keepMinutes?: boolean): any;
    zone(input?: any, keepLocalTime?: boolean): any;
    utc(keepLocalTime?: boolean): this;
    local(keepLocalTime?: boolean): this;
    parseZone(): this;
    tz(name?: any, keepTime?: boolean): any;
    hasAlignedHourOffset(input?: any): boolean;
    isDST(): boolean;
    isLocal(): boolean;
    isUtcOffset(): boolean;
    isUtc(): boolean;
    isUTC(): boolean;
    zoneAbbr(): string;
    zoneName(): string;
    isAfter(input?: any, units?: any): boolean;
    isBefore(input?: any, units?: any): boolean;
    isBetween(from: any, to: any, units?: any, inclusivity?: string): boolean;
    isSame(input?: any, units?: any): boolean;
    isSameOrAfter(input?: any, units?: any): boolean;
    isSameOrBefore(input?: any, units?: any): boolean;
    diff(input: any, units?: any, asFloat?: boolean): number;
    format(inputString?: string): string;
    from(time: any, withoutSuffix?: boolean): string;
    fromNow(withoutSuffix?: boolean): string;
    to(time: any, withoutSuffix?: boolean): string;
    toNow(withoutSuffix?: boolean): string;
    calendar(time?: any, formats?: any): string;
    locale(key?: any): any;
    localeData(): any;
    valueOf(): number;
    unix(): number;
    toDate(): Date;
    toArray(): number[];
    toObject(): any;
    toJSON(): string | null;
    toISOString(keepOffset?: boolean): string | null;
    toString(): string;
    inspect(): string;
    /** Access to the underlying Temporal.ZonedDateTime (not part of moment's API). */
    toTemporal(): any;
}
