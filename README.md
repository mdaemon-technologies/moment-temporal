# @mdaemon/moment-temporal

[![npm](https://img.shields.io/npm/v/@mdaemon/moment-temporal?color=blue)](https://www.npmjs.com/package/@mdaemon/moment-temporal)
[![license](https://img.shields.io/npm/l/@mdaemon/moment-temporal?color=green)](LICENSE)
[![node](https://img.shields.io/node/v/@mdaemon/moment-temporal)](https://nodejs.org)
[![install size](https://img.shields.io/npm/unpacked-size/@mdaemon/moment-temporal)](https://packagephobia.com/result?p=@mdaemon/moment-temporal)
[![CI](https://github.com/mdaemon-technologies/moment-temporal/actions/workflows/node.js.yml/badge.svg)](https://github.com/mdaemon-technologies/moment-temporal/actions/workflows/node.js.yml)

Drop-in replacement for [moment](https://momentjs.com/) and [moment-timezone](https://momentjs.com/timezone/) that runs on the [TC39 Temporal API](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal) when the host provides it, and is the installed moment otherwise.

Your moment code does not change, and neither does its output: parsing, formatting, locales, week numbering, durations, `diff`, DST handling and `moment.tz` behave as moment and moment-timezone do. The only exceptions are listed under [Known differences](#known-differences). A conformance suite runs every case against real moment + moment-timezone under several host time zones on each CI run.

## How it works

At load time the library checks `globalThis.Temporal`:

- **Temporal present**: the default export is a moment-compatible function. moment's algorithms (parsing, formatting, locales, durations, week math) are ported as-is. Every time-zone decision (offsets, wall clock → instant, DST gaps and folds, zone lookup) is made by Temporal instead of moment's `Date` handling and moment-timezone's bundled tzdata. On ESM bundles, moment is never downloaded.
- **Temporal absent**: the default export **is** the installed `moment` module (`momentTemporal === moment`), with moment-timezone loaded onto it.

Detection happens once, when the module is evaluated. To see which path you got, check `moment.backend`: it is `'temporal'` on the Temporal path and `undefined` on raw moment.

## Install

```bash
npm install @mdaemon/moment-temporal
```

## Usage

### ES modules

```ts
import moment from "@mdaemon/moment-temporal";

const m = moment("2023-06-15T12:00:00Z");
m.add(1, "month").subtract(3, "days");
console.log(m.format("dddd, MMMM Do YYYY"));
moment.tz("2023-06-15 12:00", "America/New_York").format("LLLL z");
```

### CommonJS

```js
const moment = require("@mdaemon/moment-temporal");

moment().add(1, "day").format("YYYY-MM-DD");
moment.tz("2023-06-15T12:00:00Z", "America/New_York").format("LLLL");
```

### Browser (UMD)

```html
<script src="https://cdn.jsdelivr.net/npm/@js-temporal/polyfill@0.4.4/dist/index.umd.js"></script>
<script>if (!globalThis.Temporal) globalThis.Temporal = temporal.Temporal;</script>
<script src="https://cdn.jsdelivr.net/npm/moment@2.30.1/moment.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/moment-timezone@0.5.45/builds/moment-timezone-with-data.min.js"></script>
<script src="/path_to_modules/dist/moment-temporal.umd.js"></script>
<script>
  // Exposed as window.MomentTemporal
  MomentTemporal().format("YYYY-MM-DD");
</script>
```

### TypeScript

The typings are moment's own (`typeof moment`, plus moment-timezone's `moment.tz`). The common moment types are re-exported:

```ts
import moment, { type Moment, type Duration } from "@mdaemon/moment-temporal";
```

The declarations work under every `moduleResolution` mode: `bundler`, `node16` and `nodenext` through the `exports` map, and the older `node` (`node10`, TypeScript 6 and earlier; TypeScript 7 removed it) through `typings`. They are tested with TypeScript 6 and 7. CommonJS code is typed as what `require` returns, the callable itself:

```ts
import moment = require("@mdaemon/moment-temporal");   // or: const moment = require(...)
const m: moment.Moment = moment();
```

A default import (`import moment from ...`) in a CommonJS project, or under `node` resolution, needs `esModuleInterop`, as it does for moment itself. TypeScript 6 turns it on by default, and 7 always has it on.

## Temporal polyfill

Native `Temporal` is not yet available in every runtime. To use the Temporal path everywhere, install a polyfill ([`@js-temporal/polyfill`](https://www.npmjs.com/package/@js-temporal/polyfill) or [`temporal-polyfill`](https://www.npmjs.com/package/temporal-polyfill)). The package does not bundle one.

**The polyfill must be installed by a module that is imported before this package.** ES `import` statements are hoisted: they all run before any other code in the importing module. So this common pattern does **not** work, and you silently get raw moment:

```js
// ❌ Too late: moment-temporal has already been evaluated when this assignment runs.
import { Temporal } from "@js-temporal/polyfill";
globalThis.Temporal = Temporal;
import moment from "@mdaemon/moment-temporal";   // moment.backend === undefined
```

Put the assignment in its own module and import that first:

```js
// install-temporal.js
import { Temporal } from "@js-temporal/polyfill";
if (!globalThis.Temporal) globalThis.Temporal = Temporal;
```

```js
// app entry
import "./install-temporal.js";                    // ✅ runs first
import moment from "@mdaemon/moment-temporal";     // moment.backend === 'temporal'
```

(`temporal-polyfill/global` is such a module already: `import "temporal-polyfill/global";`.)

In CommonJS, `require` runs in order, so assigning `globalThis.Temporal` before `require("@mdaemon/moment-temporal")` is enough.

## Bundle size: lazy moment loading under ESM bundlers

The ESM build (`dist/moment-temporal.mjs`) loads `moment` and `moment-timezone` with a **dynamic `import()` behind top-level await**. Bundlers that support code splitting (Vite, Rollup, Webpack 5+) put moment in a separate chunk that is only fetched on the fallback path.

- **Temporal available** (native, or a polyfill installed first as shown above): moment is never requested.
- **Temporal not available**: one extra async fetch for the moment chunk, then the export is raw moment.

Polyfill sizes for reference: `temporal-polyfill` is about 20 KB gzipped, versus 70 KB+ for moment + moment-timezone with data.

**CJS and UMD** builds load moment eagerly: CJS has no top-level await, and UMD expects synchronous `<script>` loading. Because moment is loaded there anyway, the Temporal path reuses moment's locale files, so `moment.locale('fr')` gives exactly moment's French output.

## Locales

- **English** is built in and identical to moment's.
- **CJS / UMD**: other locales come from moment's own locale files (auto-loaded in Node, or loaded with `<script>` tags in the browser), so output is identical to moment.
- **ESM on the Temporal path** (moment not loaded): register locales with `moment.defineLocale(name, config)`, which accepts the same config objects as moment's locale files. A locale that has not been registered is built from `Intl` (month and weekday names, long date formats, week rules, relative time). See [Known differences](#known-differences).

## API

The complete public API of moment 2.30 and moment-timezone 0.5, including `moment.fn` plugins, `defineLocale`/`updateLocale`, `relativeTimeThreshold`, `parseZone`, `HTML5_FMT`, `ISO_8601`/`RFC_2822`, format-string parsing (strict and forgiving), durations, and `moment.tz(...)`/`.tz()`/`tz.setDefault()`/`tz.zone()`.

Instances also accept, and are accepted by, the real moment package. `moment(rawMomentInstance)`, `isBefore(rawMomentInstance)` and similar calls work in both directions, which matters when third-party libraries depend on `moment` directly.

Additions on the Temporal path:

| | |
|---|---|
| `moment.backend` | `'temporal'` (and `undefined` on raw moment) |
| `m.toTemporal()` | the instance as a `Temporal.ZonedDateTime` (`null` if invalid) |

## Known differences

These are the only places where the Temporal path does not match moment + moment-timezone. They are pinned by `src/__tests__/known-differences.test.ts`, and everything else is checked against real moment by `src/__tests__/conformance.test.ts`.

1. **Zone abbreviations (`z`, `zz`, `zoneAbbr()`)** come from `Intl`. US, European, Indian and Australian zones match tzdata (`EDT`, `CEST`, `IST`, `AEST`, `LMT`, ...). Zones that `Intl` never abbreviates in English print tzdata's numeric form instead: `Asia/Tokyo` gives `+09` where moment-timezone gives `JST`.
2. **Zone data is the host's IANA database** (through Temporal), not moment-timezone's bundled data:
   - `moment.tz.add()`, `tz.link()` and `tz.load()` are no-ops and warn once.
   - `tz.names()` lists the host's canonical zones plus `UTC`.
   - `tz.zone()` objects have `name`, `abbr()`, `utcOffset()`, `offset()` and `parse()`, but not the packed `untils`/`offsets`/`abbrs` arrays.
   - Where the host's tzdata version and moment-timezone's bundled version disagree (recent rule changes, historic offsets), the host wins.
3. **Locales on the ESM Temporal path** (moment not loaded): locales that have not been registered with `defineLocale` are built from `Intl`, so their strings are the platform's, not moment's locale file. CJS and UMD are not affected.

## Versioning

Semantic Versioning. A change to anything in the conformance harness or the known-differences list is a breaking change.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

Published under the [LGPL-2.1](LICENSE) license. Portions are ported from [moment](https://github.com/moment/moment) and [moment-timezone](https://github.com/moment/moment-timezone) (MIT, © JS Foundation and other contributors); their license notices are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), which ships with the package.

Published by **MDaemon Technologies, Ltd.**  
Simple Secure Email  
[https://www.mdaemon.com](https://www.mdaemon.com)
