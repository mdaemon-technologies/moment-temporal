/**
 * Small helpers ported from moment 2.30.1 (MIT, https://momentjs.com).
 * Kept behavior-identical so the code that depends on them matches moment.
 */
export declare function isArray(input: any): input is any[];
export declare function isObject(input: any): boolean;
export declare function hasOwnProp(a: any, b: string): boolean;
export declare function isObjectEmpty(obj: any): boolean;
export declare function isUndefined(input: any): boolean;
export declare function isNumber(input: any): boolean;
export declare function isDate(input: any): boolean;
export declare function isString(input: any): boolean;
export declare function isFunction(input: any): boolean;
export declare function map<T, R>(arr: T[], fn: (v: T, i: number) => R): R[];
export declare function extend(a: any, b: any): any;
export declare function zeroFill(number: number, targetLength: number, forceSign?: boolean): string;
export declare function absFloor(number: number): number;
export declare function absCeil(number: number): number;
export declare function absRound(number: number): number;
export declare function toInt(argumentForCoercion: any): number;
export declare function mod(n: number, x: number): number;
export declare function isLeapYear(year: number): boolean;
export declare function daysInYear(year: number): number;
export declare function daysInMonth(year: number, month: number): number;
export declare function compareArrays(array1: any[], array2: any[], dontConvert?: boolean): number;
export declare function regexEscape(s: string): string;
export declare function warn(msg: string): void;
export declare function deprecate<F extends (...args: any[]) => any>(msg: string, fn: F): F;
export declare function deprecateSimple(name: string, msg: string): void;
