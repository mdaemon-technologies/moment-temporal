/**
 * Formatting — moment 2.30.1's token table and formatter, verbatim.
 *
 * Each token reads a getter on the instance (`this.year()`, `this.week()`,
 * `this.utcOffset()`, ...) or asks the instance's Locale for a localized
 * string, so `format()` output matches moment byte for byte for any locale
 * whose data matches.
 */
export declare const formattingTokens: RegExp;
export declare const formatTokenFunctions: Record<string, (this: any, format?: string) => any>;
export declare function addFormatToken(token: string | 0, padded: [string, number, boolean?] | 0, ordinal: string | 0, callback: string | ((this: any, format?: string) => any)): void;
export declare function expandFormat(format: string, locale: any): string;
export declare function formatMoment(m: any, format: string): string;
