/**
 * Factory — assembles moment's static surface on the shared `hooks`
 * callable (the Temporal path's default export). The property list mirrors
 * moment 2.30.1 plus moment-timezone's `moment.tz` namespace.
 */
export type MomentLike = any;
/**
 * Returns the moment-shaped callable for the Temporal path.
 *
 * @param rawMoment Optional real moment module. When given (the CJS/UMD
 *   entries already load it), moment's own locale data is adopted on demand
 *   so non-English output matches moment exactly.
 */
export declare function createMomentTemporalFactory(rawMoment?: any): MomentLike;
