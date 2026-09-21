# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-05-18

### Added

- `exports` field in `package.json` mapping `import` to
  `./dist/moment-temporal.mjs`, `require` to `./dist/moment-temporal.cjs`, and
  `default` to `./dist/moment-temporal.umd.js`, to improve module resolution for
  ESM and CommonJS consumers.

## [1.0.0] - 2026-04-14

### Added

- Initial release.

[1.0.1]: https://www.npmjs.com/package/@mdaemon/moment-temporal/v/1.0.1
[1.0.0]: https://www.npmjs.com/package/@mdaemon/moment-temporal/v/1.0.0
