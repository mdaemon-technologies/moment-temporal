# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-07

The Temporal path is now a true drop-in for moment + moment-timezone: moment's
behavior is the specification and Temporal is the time-zone engine. Before this
release, existing moment code could throw or produce different output on the
Temporal path. Code written against 1.x that relied on the old Temporal-first
behavior (ISO weeks, strict parsing, Intl formats) needs review; see below.

### Changed (breaking)

- Behavior now matches moment 2.30 and moment-timezone 0.5 on the Temporal
  path. The former "Temporal-first semantics" are gone:
  - Weeks follow the locale (`en`: Sunday start), as in moment. Use
    `isoWeek`/`W` for ISO weeks.
  - Parsing is moment's: format strings (`moment(str, 'DD/MM/YYYY')`, arrays
    of formats, strict mode), all of moment's ISO 8601 forms, RFC 2822,
    ASP.NET dates, and moment's `Date` fallback with its deprecation warning.
    RFC 9557 `[Zone]` annotations are not moment syntax and are now invalid.
  - Strings with an offset are converted to local time (use `parseZone` to
    keep the offset), and `moment.tz(naive, zone)` reads the wall time in
    that zone.
  - Localized output (`L`, `LLLL`, `dd`, ordinals, `calendar`, relative time)
    is moment's, not `Intl`'s.
  - `diff` uses moment's month/year algorithm, and durations use moment's
    model (balancing, `as()`, `humanize()` thresholds, ISO output).
  - `moment.version` reports the moment version it is compatible with (`2.30.1`).
- Typings are moment's own (`typeof moment`) instead of `any`, and common
  types (`Moment`, `Duration`, ...) are re-exported.

### Fixed

- TypeScript consumers using `moduleResolution` `bundler`, `node16` or
  `nodenext` now get the package's types: the `exports` map had no `types`
  condition, so those modes found no declarations (TS7016) and typed the
  import as `any`. CommonJS code gets its own declarations
  (`dist/moment-temporal.d.cts`, `export =`), so `require()` and
  `import x = require()` are typed as the callable itself rather than a
  module object with a `default` property. `typings`, which the older
  `node` (`node10`) resolution reads, now points at them too, matching
  `main`; a default import there needs `esModuleInterop`, as it already did.
- Calls that threw on the Temporal path now work: comparing or diffing
  against strings, Dates or raw moment objects, `fromNow()` beyond a month,
  fractional `add`, `add(duration)`, `duration(1, 'day')`, `duration('01:30:00')`,
  `utcOffset(n)`, the `tz()` getter, and more.
- Invalid instances behave like moment (`valueOf()` is `NaN`, `toISOString()`
  is `null`, comparisons are `false`).
- Setters overflow like moment (`date(32)` rolls into the next month).
- `moment.locale(x)` applies to new instances; `format('lll')` and `llll`
  render correctly.
- Missing API added: `quarter`, `dayOfYear`, `week`/`isoWeek`/`weekday`/
  `isoWeekday`, week-year getters/setters, plural aliases, `parseZone`,
  `min`/`max`, `moment.fn` (plugins), `defineLocale`/`updateLocale`,
  `relativeTimeThreshold`, `HTML5_FMT`, `duration.add`/`subtract`/`as`/`get`, and more.
- The browser example now uses the Temporal path (it was reading the wrong
  global and demoing raw moment).

### Added

- `THIRD-PARTY-NOTICES.md`, shipped in the package, with the MIT license
  notices of moment and moment-timezone, whose code the Temporal path ports.
- `moment.backend` (`'temporal'` on the Temporal path) to check which path
  was taken, and `m.toTemporal()` returning a `Temporal.ZonedDateTime`.
- On CJS/UMD, moment's own locale files are reused on the Temporal path, so
  non-English output matches moment exactly. On ESM without moment, locales
  that are not registered are built from `Intl`.
- Conformance suite that compares the wrapper against real moment +
  moment-timezone; `npm run test:timezones` runs the suite under several host
  time zones (CI does this on every push).
- `npm run test:smoke`: `node:test` checks that load each built bundle (CJS,
  ESM, UMD as a script and under a CommonJS loader), with and without
  Temporal, and compare it against moment-timezone. They need no build
  tools, so CI runs them on Node 18 and 20 against the bundles built on 24.

### Build

- The bundles are built with Vite (library mode, two builds: the lazy ESM
  entry and the eager CJS/UMD entry) instead of Rollup; `tsc` emits the
  declarations and type-checks the build, including the hand-written
  CommonJS declarations. The bundle file names and their runtime module
  contracts are unchanged (the declaration changes are under Fixed).
- The tests run on Vitest instead of Jest (`node` environment instead of
  jsdom). The fallback tests now also cover the ESM entry, which Jest could
  not load. `npm run typecheck` type-checks the source, the tests and the
  configs, which ts-jest used to do for the tests.
- The declarations are built and type-checked with TypeScript 7 (the native
  compiler) instead of 5; the emitted `.d.ts` files are unchanged. The
  declaration tests check the consumer fixtures with both TypeScript 7 (its
  `tsc` command line; 7.0 has no compiler API) and TypeScript 6
  (`@typescript/typescript6`, through its API). node10 resolution, which
  TypeScript 7 removed, and the CommonJS/ES module type parity check stay on
  TypeScript 6.
- The dev toolchain needs Node 22.12+ (Vitest 5, Vite 8). The package still
  supports Node 18: CI runs the full suite on Node 22, 24 and 26, and the
  smoke tests on 18 and 20.
- The publish workflow builds and fully tests on Node 24, smoke-tests that
  build on Node 18 and 20, and stages exactly that `dist/` on npm. Only the
  publish job can request an npm token.
- The build-artifact tests clear a native `Temporal` (Node 26+) in their
  child processes, so each scenario controls whether Temporal exists.
- `npm run lint` lints the source, tests, smoke tests and scripts with Oxlint,
  including type-aware rules (`oxlint-tsgolint`, built on TypeScript 7;
  typescript-eslint does not support TypeScript 7). CI and the publish
  workflow fail on any finding.

### Documentation

- README: the polyfill must be installed by a module imported before this
  package (assigning `globalThis.Temporal` in the same module as the import
  runs too late, so the export is raw moment). Added "Known differences".

## [1.0.2] - 2026-09-21

### Added

- `engines` field: Node 18 or later.

### Documentation

- README reorganized: the examples import the package by name (through
  `exports`) instead of deep `dist/` paths. Added this changelog.

## [1.0.1] - 2026-05-18

### Added

- `exports` field in `package.json` mapping `import` to
  `./dist/moment-temporal.mjs`, `require` to `./dist/moment-temporal.cjs`, and
  `default` to `./dist/moment-temporal.umd.js`, to improve module resolution for
  ESM and CommonJS consumers.

## [1.0.0] - 2026-04-14

### Added

- Initial release.

[2.0.0]: https://www.npmjs.com/package/@mdaemon/moment-temporal/v/2.0.0
[1.0.2]: https://www.npmjs.com/package/@mdaemon/moment-temporal/v/1.0.2
[1.0.1]: https://www.npmjs.com/package/@mdaemon/moment-temporal/v/1.0.1
[1.0.0]: https://www.npmjs.com/package/@mdaemon/moment-temporal/v/1.0.0
