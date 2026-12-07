/**
 * moment.tz — moment-timezone's static surface, backed by Temporal.
 *
 * `moment.tz(input..., zone)` keeps moment-timezone's semantics: inputs that
 * carry no offset are read as wall-clock time IN the zone; inputs with an
 * offset (or instants such as numbers and Dates) are converted to it.
 *
 * Zone data comes from the host's IANA database via Temporal, so
 * `tz.add()`, `tz.link()` and `tz.load()` cannot add zones; they warn once
 * and do nothing. That is one of the documented differences.
 */
export declare function createTz(): any;
