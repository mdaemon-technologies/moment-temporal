/**
 * Small helpers ported from moment 2.30.1 (MIT, https://momentjs.com).
 * Kept behavior-identical so the code that depends on them matches moment.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { hooks } from './hooks';

export function isArray(input: any): input is any[] {
  return input instanceof Array || Object.prototype.toString.call(input) === '[object Array]';
}

export function isObject(input: any): boolean {
  return input != null && Object.prototype.toString.call(input) === '[object Object]';
}

export function hasOwnProp(a: any, b: string): boolean {
  return Object.prototype.hasOwnProperty.call(a, b);
}

export function isObjectEmpty(obj: any): boolean {
  return Object.getOwnPropertyNames(obj).length === 0;
}

export function isUndefined(input: any): boolean {
  return input === void 0;
}

export function isNumber(input: any): boolean {
  return typeof input === 'number' || Object.prototype.toString.call(input) === '[object Number]';
}

export function isDate(input: any): boolean {
  return input instanceof Date || Object.prototype.toString.call(input) === '[object Date]';
}

export function isString(input: any): boolean {
  return typeof input === 'string' || input instanceof String;
}

export function isFunction(input: any): boolean {
  return (
    (typeof Function !== 'undefined' && input instanceof Function) ||
    Object.prototype.toString.call(input) === '[object Function]'
  );
}

export function map<T, R>(arr: T[], fn: (v: T, i: number) => R): R[] {
  const res: R[] = [];
  for (let i = 0; i < arr.length; ++i) res.push(fn(arr[i], i));
  return res;
}

export function extend(a: any, b: any): any {
  for (const i in b) {
    if (hasOwnProp(b, i)) a[i] = b[i];
  }
  if (hasOwnProp(b, 'toString')) a.toString = b.toString;
  if (hasOwnProp(b, 'valueOf')) a.valueOf = b.valueOf;
  return a;
}

export function zeroFill(number: number, targetLength: number, forceSign?: boolean): string {
  const absNumber = '' + Math.abs(number);
  const zerosToFill = targetLength - absNumber.length;
  const sign = number >= 0;
  return (
    (sign ? (forceSign ? '+' : '') : '-') +
    Math.pow(10, Math.max(0, zerosToFill)).toString().substr(1) +
    absNumber
  );
}

export function absFloor(number: number): number {
  if (number < 0) {
    // -0 -> 0
    return Math.ceil(number) || 0;
  }
  return Math.floor(number);
}

export function absCeil(number: number): number {
  return number < 0 ? Math.floor(number) : Math.ceil(number);
}

export function absRound(number: number): number {
  return number < 0 ? Math.round(-1 * number) * -1 : Math.round(number);
}

export function toInt(argumentForCoercion: any): number {
  const coercedNumber = +argumentForCoercion;
  let value = 0;
  if (coercedNumber !== 0 && isFinite(coercedNumber)) value = absFloor(coercedNumber);
  return value;
}

export function mod(n: number, x: number): number {
  return ((n % x) + x) % x;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

export function daysInMonth(year: number, month: number): number {
  if (isNaN(year) || isNaN(month)) return NaN;
  const modMonth = mod(month, 12);
  year += (month - modMonth) / 12;
  return modMonth === 1 ? (isLeapYear(year) ? 29 : 28) : 31 - ((modMonth % 7) % 2);
}

export function compareArrays(array1: any[], array2: any[], dontConvert?: boolean): number {
  const len = Math.min(array1.length, array2.length);
  const lengthDiff = Math.abs(array1.length - array2.length);
  let diffs = 0;
  for (let i = 0; i < len; i++) {
    if (
      (dontConvert && array1[i] !== array2[i]) ||
      (!dontConvert && toInt(array1[i]) !== toInt(array2[i]))
    ) {
      diffs++;
    }
  }
  return diffs + lengthDiff;
}

export function regexEscape(s: string): string {
  return s.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
}

// --- Deprecation warnings (same messages and switches as moment) ----------

export function warn(msg: string): void {
  if (hooks.suppressDeprecationWarnings === false && typeof console !== 'undefined' && console.warn) {
    console.warn('Deprecation warning: ' + msg);
  }
}

export function deprecate<F extends (...args: any[]) => any>(msg: string, fn: F): F {
  let firstTime = true;
  return extend(function (this: any, ...args: any[]) {
    if (hooks.deprecationHandler != null) hooks.deprecationHandler(null, msg);
    if (firstTime) {
      const parts: string[] = [];
      for (let i = 0; i < args.length; i++) {
        let arg = '';
        if (typeof args[i] === 'object') {
          arg += '\n[' + i + '] ';
          for (const key in args[0]) {
            if (hasOwnProp(args[0], key)) arg += key + ': ' + args[0][key] + ', ';
          }
          arg = arg.slice(0, -2);
        } else {
          arg = args[i];
        }
        parts.push(arg);
      }
      warn(msg + '\nArguments: ' + parts.join('') + '\n' + new Error().stack);
      firstTime = false;
    }
    return fn.apply(this, args);
  }, fn);
}

const deprecations: Record<string, boolean> = {};

export function deprecateSimple(name: string, msg: string): void {
  if (hooks.deprecationHandler != null) hooks.deprecationHandler(name, msg);
  if (!deprecations[name]) {
    warn(msg);
    deprecations[name] = true;
  }
}
