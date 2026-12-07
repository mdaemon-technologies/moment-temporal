/**
 * Build-artifact contract — asserts that the two builds' outputs differ in
 * the way the plan requires:
 *
 *   - dist/moment-temporal.mjs must contain dynamic `import("moment")`
 *     and `import("moment-timezone")` so that Vite / modern ESM bundlers
 *     split moment into its own chunk. Temporal-capable consumers never
 *     download moment.
 *
 *   - dist/moment-temporal.cjs must contain eager `require("moment")`
 *     because CJS has no top-level await and no code-splitting semantics.
 *     CJS consumers pay the eager load cost.
 *
 * These tests are skipped if dist/ hasn't been built — CI runs
 * `npm run build` before `npm test` so the artifacts are present.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const testDir = fileURLToPath(new URL('.', import.meta.url));

const distDir = resolve(testDir, '..', '..', 'dist');
const mjsPath = resolve(distDir, 'moment-temporal.mjs');
const cjsPath = resolve(distDir, 'moment-temporal.cjs');
const umdPath = resolve(distDir, 'moment-temporal.umd.js');

const describeIfBuilt = [mjsPath, cjsPath, umdPath].every((p) => existsSync(p)) ? describe : describe.skip;

describeIfBuilt('build artifacts — lazy-vs-eager contract', () => {
  test('dist/moment-temporal.mjs contains dynamic import("moment")', () => {
    const src = readFileSync(mjsPath, 'utf8');
    expect(src).toMatch(/import\(['"`]moment['"`]\)/);
  });

  test('dist/moment-temporal.mjs contains dynamic import("moment-timezone")', () => {
    const src = readFileSync(mjsPath, 'utf8');
    expect(src).toMatch(/import\(['"`]moment-timezone['"`]\)/);
  });

  test('dist/moment-temporal.mjs uses top-level await', () => {
    const src = readFileSync(mjsPath, 'utf8');
    // The minifier may rename locals but the `await` keyword survives.
    expect(src).toMatch(/await\s+import\(/);
  });

  test('dist/moment-temporal.cjs contains eager require("moment")', () => {
    const src = readFileSync(cjsPath, 'utf8');
    expect(src).toMatch(/require\(['"`]moment['"`]\)/);
  });

  test('dist/moment-temporal.cjs does NOT contain a dynamic import()', () => {
    const src = readFileSync(cjsPath, 'utf8');
    // A true dynamic import in CJS output would be something like
    //   Promise.resolve().then(function(){return require("moment")})
    // or a preserved `import(...)` expression. Either signals the
    // lazy path accidentally leaked into the CJS build.
    expect(src).not.toMatch(/\bimport\(/);
  });
});

/**
 * Detection contract, exercised against the real build in a child Node
 * process: the point is how Node's own module loaders evaluate it.
 *
 * Detection runs when the module is evaluated. ES imports are hoisted, so a
 * polyfill assigned in the same module as the import is installed too late
 * and the export is raw moment. The polyfill must be installed by a module
 * imported first. These tests pin both behaviors so the README stays honest.
 */

// Resolved through the polyfill's package exports (its `import` and `require`
// conditions), so the tests don't depend on its internal file layout. The
// child scripts live in a temp dir, where a bare specifier would not resolve.
const require = createRequire(import.meta.url);
const polyfillUrl = import.meta.resolve('@js-temporal/polyfill');
const polyfillCjs = require.resolve('@js-temporal/polyfill');
// The child processes load moment from this same install.
const installedMomentVersion: string = require('moment').version;

describeIfBuilt('build artifacts — detection in real module loaders', () => {
  let dir: string;
  let noTemporal: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'moment-temporal-'));
    // Each scenario decides for itself whether Temporal exists, so remove a
    // native one (Node 26+) before the scenario's own modules run.
    noTemporal = join(dir, 'no-native-temporal.cjs');
    writeFileSync(noTemporal, 'delete globalThis.Temporal;\n');
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function runNode(file: string, source: string): string {
    const path = join(dir, file);
    writeFileSync(path, source);
    // No color: with FORCE_COLOR inherited (VS Code, many terminals), Node's
    // console.log wraps non-string values in ANSI codes the test diff hides.
    const env: NodeJS.ProcessEnv = { ...process.env, TZ: 'UTC', NO_COLOR: '1' };
    delete env.FORCE_COLOR;
    return execFileSync(process.execPath, ['--require', noTemporal, path], { encoding: 'utf8', env }).trim();
  }

  test('ESM: polyfill installed by a module imported first → Temporal path', () => {
    writeFileSync(join(dir, 'install-temporal.mjs'), `import { Temporal } from ${JSON.stringify(polyfillUrl)};\nglobalThis.Temporal = Temporal;\n`);
    const out = runNode('good.mjs', [
      `import './install-temporal.mjs';`,
      `import moment from ${JSON.stringify(pathToFileURL(mjsPath).href)};`,
      `console.log(moment.backend, moment.tz('2023-06-15T12:00', 'America/New_York').format());`,
    ].join('\n'));
    expect(out).toBe('temporal 2023-06-15T12:00:00-04:00');
  });

  test('ESM: polyfill assigned in the importing module runs too late → raw moment', () => {
    const out = runNode('hoisted.mjs', [
      `import { Temporal } from ${JSON.stringify(polyfillUrl)};`,
      `globalThis.Temporal = Temporal;`,
      `import moment from ${JSON.stringify(pathToFileURL(mjsPath).href)};`,
      `console.log(String(moment.backend), moment.version);`,
    ].join('\n'));
    expect(out).toBe(`undefined ${installedMomentVersion}`);
  });

  test('CJS: polyfill assigned before require → Temporal path', () => {
    const out = runNode('good.cjs', [
      `globalThis.Temporal = require(${JSON.stringify(polyfillCjs)}).Temporal;`,
      `const moment = require(${JSON.stringify(cjsPath)});`,
      `console.log(moment.backend, typeof moment, moment('2023-06-15T12:00:00Z').utc().format());`,
    ].join('\n'));
    expect(out).toBe('temporal function 2023-06-15T12:00:00Z');
  });

  test('CJS: no Temporal → the export is the installed moment module', () => {
    const out = runNode('fallback.cjs', [
      `const moment = require(${JSON.stringify(cjsPath)});`,
      `console.log(String(moment === require(require.resolve('moment', { paths: [${JSON.stringify(distDir)}] }))), typeof moment.tz);`,
    ].join('\n'));
    expect(out).toBe('true function');
  });

  test('UMD: exposes window.MomentTemporal', () => {
    expect(readFileSync(umdPath, 'utf8')).toMatch(/MomentTemporal/);
  });
});
