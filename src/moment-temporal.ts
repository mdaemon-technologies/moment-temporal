/**
 * @mdaemon/moment-temporal — CJS / UMD entry (eager moment load).
 *
 * Drop-in replacement for moment + moment-timezone. At load time we check
 * for a host Temporal global:
 *
 *   - present → the default export is a moment-compatible callable whose
 *     time-zone engine is Temporal. Behavior matches moment and
 *     moment-timezone; the short list of exceptions is in the README
 *     ("Known differences").
 *   - absent  → the default export IS the installed moment package
 *     (identity-equal), with moment-timezone loaded onto it.
 *
 * Consumers:
 *   const moment = require("@mdaemon/moment-temporal");
 *   moment().add(1, "day").format("YYYY-MM-DD");
 *
 * moment is already loaded here, so the Temporal path also borrows moment's
 * locale files: `moment.locale('fr')` produces moment's exact French output.
 */

import moment from 'moment';
import 'moment-timezone';

import { hasTemporal } from './detect';
import { createMomentTemporalFactory } from './wrapper/factory';

export type MomentTemporalStatic = typeof moment & {
  /** 'temporal' on the Temporal path; undefined when the export is raw moment. */
  backend?: 'temporal';
};

const api: MomentTemporalStatic = hasTemporal() ? createMomentTemporalFactory(moment) : moment;

export default api;

export type Moment = moment.Moment;
export type Duration = moment.Duration;
export type MomentInput = moment.MomentInput;
export type MomentFormatSpecification = moment.MomentFormatSpecification;
export type DurationInputArg1 = moment.DurationInputArg1;
export type DurationInputArg2 = moment.DurationInputArg2;
export type UnitOfTime = moment.unitOfTime.All;
export type LocaleSpecification = moment.LocaleSpecification;
export type Locale = moment.Locale;
