/**
 * Declarations for the CommonJS bundle, dist/moment-temporal.cjs, which
 * package.json's "exports" -> "require" -> "types" points at. That bundle's
 * `module.exports` is the moment-compatible callable itself (raw moment on the
 * fallback path), so this file says `export =`, not `export default`.
 *
 * Hand-written, because tsc emits ES module declarations only; scripts/build.mjs
 * copies it to dist/. Keep the type exports in step with moment-temporal.ts:
 * test-types/ compiles one consumer per module system against both files, using
 * every exported type.
 */
import moment = require('moment');
import 'moment-timezone';

declare namespace momentTemporal {
  type MomentTemporalStatic = typeof moment & {
    /** 'temporal' on the Temporal path; undefined when the export is raw moment. */
    backend?: 'temporal';
  };
  type Moment = moment.Moment;
  type Duration = moment.Duration;
  type MomentInput = moment.MomentInput;
  type MomentFormatSpecification = moment.MomentFormatSpecification;
  type DurationInputArg1 = moment.DurationInputArg1;
  type DurationInputArg2 = moment.DurationInputArg2;
  type UnitOfTime = moment.unitOfTime.All;
  type LocaleSpecification = moment.LocaleSpecification;
  type Locale = moment.Locale;
}

declare const momentTemporal: momentTemporal.MomentTemporalStatic;

export = momentTemporal;
