/**
 * Unit normalization — moment's alias table, verbatim.
 *
 * Note that moment distinguishes `day`/`d` (day of WEEK) from `date`/`D`
 * (day of MONTH). `add(1, 'd')` adds a day, but `get('day')` returns the
 * weekday. This table preserves that exactly.
 */
export declare function normalizeUnits(units: any): string | undefined;
export declare function normalizeObjectUnits(inputObject: any): Record<string, any>;
export declare function getPrioritizedUnits(unitsObj: Record<string, any>): {
    unit: string;
    priority: number;
}[];
