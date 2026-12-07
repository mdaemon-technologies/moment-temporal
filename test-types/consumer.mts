// An ES module consumer, resolved through package.json's "exports" -> "import"
// -> "types" (self-reference), as Node16/NodeNext and bundler resolution do.
// src/__tests__/types.test.ts compiles it; it is never run.
import moment from '@mdaemon/moment-temporal';
import type {
  Duration,
  DurationInputArg1,
  DurationInputArg2,
  Locale,
  LocaleSpecification,
  Moment,
  MomentFormatSpecification,
  MomentInput,
  MomentTemporalStatic,
  UnitOfTime,
} from '@mdaemon/moment-temporal';

const api: MomentTemporalStatic = moment;
export const backend: 'temporal' | undefined = api.backend;
const input: MomentInput = '2023-06-15T12:00';
const format: MomentFormatSpecification = 'YYYY-MM-DDTHH:mm';
export const parsed: Moment = moment(input, format);
// moment-timezone's augmentation is part of the export's type.
export const zoned: Moment = moment.tz('2023-06-15T12:00', 'America/New_York');
const amount: DurationInputArg1 = 90;
const unit: DurationInputArg2 = 'minutes';
export const duration: Duration = moment.duration(amount, unit);
export const unitOfTime: UnitOfTime = 'day';
export const spec: LocaleSpecification = { weekdaysMin: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] };
export const locale: Locale = moment.localeData();

// @ts-expect-error -- not a moment API, so the export is not typed as any.
moment.notAMomentApi();
