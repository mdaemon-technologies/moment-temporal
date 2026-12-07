/**
 * Checks the published type declarations the way consumers resolve them:
 * through package.json's "exports" (the fixtures in test-types/ import the
 * package by its own name), as a CommonJS (.cts) and an ES module (.mts)
 * consumer under Node16 resolution, as an ES module consumer under bundler
 * resolution, and as both under the older node10 resolution, which ignores
 * "exports" and reads "typings". The declaration files are not skipped
 * (skipLibCheck is off), so an error inside them fails too.
 *
 * Consumers are on TypeScript 7 and on 6 or older, so the "exports" checks run
 * under both:
 * - TypeScript 7 through its tsc command line. 7.0 has no compiler API.
 * - TypeScript 6 (@typescript/typescript6, the last JavaScript compiler)
 *   through its API.
 * The node10 checks and the comparison of exported types run on TypeScript 6
 * only: TypeScript 7 removed node10 resolution (consumers on 6 or older still
 * use it), and the comparison needs a type checker API.
 *
 * Reads dist/, so it is skipped until `npm run build` has run; run the build
 * again after changing src/moment-temporal.d.cts or the type exports.
 */

import { spawnSync } from 'child_process';
import { existsSync } from 'fs';
import { createRequire } from 'module';
import { dirname, join, resolve, sep } from 'path';
import { fileURLToPath } from 'url';
import ts from '@typescript/typescript6';
import { describe, expect, test } from 'vitest';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const dist = join(root, 'dist');
const DECLARATIONS = { esm: join(dist, 'moment-temporal.d.ts'), cjs: join(dist, 'moment-temporal.d.cts') };
// Not node_modules/.bin/tsc, which can be TypeScript 6's: see scripts/build.mjs.
const TSC7 = join(dirname(createRequire(import.meta.url).resolve('typescript/package.json')), 'bin', 'tsc');

const describeIfBuilt = Object.values(DECLARATIONS).every((p) => existsSync(p)) ? describe : describe.skip;

const base: ts.CompilerOptions = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2020, types: [] };
const node16: ts.CompilerOptions = { ...base, module: ts.ModuleKind.Node16, moduleResolution: ts.ModuleResolutionKind.Node16 };
const bundler: ts.CompilerOptions = { ...base, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler };
// node10 with esModuleInterop, which moment's own typings (export =) need for
// a default import too. node10 is deprecated in TypeScript 6 (an error unless
// the deprecation is acknowledged) and gone in 7.
const node10: ts.CompilerOptions = {
  ...base,
  module: ts.ModuleKind.CommonJS,
  moduleResolution: ts.ModuleResolutionKind.Node10,
  esModuleInterop: true,
  ignoreDeprecations: '6.0',
};

// The same settings as base, node16 and bundler, as tsc arguments.
// --ignoreConfig: TypeScript 7 refuses files named on the command line when a
// tsconfig.json is present, rather than ignoring the tsconfig.json.
const TSC7_BASE = ['--ignoreConfig', '--pretty', 'false', '--strict', '--noEmit', '--target', 'es2020', '--types', ''];
const TSC7_NODE16 = ['--module', 'node16', '--moduleResolution', 'node16'];
const TSC7_BUNDLER = ['--module', 'esnext', '--moduleResolution', 'bundler'];

/**
 * A compiler host on which the package appears installed at
 * test-types/node_modules/@mdaemon/moment-temporal. node10 resolution cannot
 * import a package by its own name, so this is how the fixtures reach it
 * there. Nothing is written to disk.
 */
function hostWithPackageInstalled(options: ts.CompilerOptions): ts.CompilerHost {
  const host = ts.createCompilerHost(options);
  const mount = join(root, 'test-types', 'node_modules', '@mdaemon', 'moment-temporal');
  const toReal = (p: string) => {
    const abs = resolve(p);
    return abs === mount || abs.startsWith(mount + sep) ? root + abs.slice(mount.length) : p;
  };
  // Called below with .call(host, ...), so they never lose their `this`.
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const { fileExists, readFile, directoryExists, realpath } = host;
  host.fileExists = (p) => fileExists.call(host, toReal(p));
  host.readFile = (p) => readFile.call(host, toReal(p));
  host.directoryExists = (p) => mount.startsWith(resolve(p) + sep) || !!directoryExists?.call(host, toReal(p));
  host.realpath = (p) => (realpath ? realpath.call(host, toReal(p)) : toReal(p));
  return host;
}

/** TypeScript 6's diagnostics for a fixture, one string each. */
function typeCheck6(fixture: string, options: ts.CompilerOptions, host?: ts.CompilerHost): string[] {
  const program = ts.createProgram([join(root, 'test-types', fixture)], options, host);
  return ts.getPreEmitDiagnostics(program).map((d) => {
    const where = d.file ? `${d.file.fileName.slice(root.length + 1)}: ` : '';
    return where + ts.flattenDiagnosticMessageText(d.messageText, '\n');
  });
}

/** TypeScript 7's diagnostics for a fixture: tsc's output lines. */
function typeCheck7(fixture: string, args: string[]): string[] {
  const res = spawnSync(process.execPath, [TSC7, ...TSC7_BASE, ...args, join('test-types', fixture)], {
    cwd: root,
    encoding: 'utf8',
  });
  if (res.error) throw res.error;
  const lines = `${res.stdout}${res.stderr}`.split(/\r?\n/).filter((l) => l.trim() !== '');
  // A failed run always explains itself; never let an empty report pass for one.
  return res.status === 0 ? lines : [...lines, `tsc exited with ${res.status ?? res.signal}`];
}

/** The names of the type aliases a declaration file exports. */
function exportedTypes(file: string): string[] {
  const program = ts.createProgram([file], node16);
  const checker = program.getTypeChecker();
  const moduleSymbol = checker.getSymbolAtLocation(program.getSourceFile(file)!)!;
  return checker
    .getExportsOfModule(moduleSymbol)
    .filter((s) => (s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s).flags & ts.SymbolFlags.TypeAlias)
    .map((s) => s.name)
    .sort();
}

// The consumers that resolve through "exports", each checked by both compilers.
const EXPORTS_CASES = [
  {
    name: 'a CommonJS consumer (Node16: "require" → moment-temporal.d.cts)',
    fixture: 'consumer.cts',
    ts6: node16,
    ts7: TSC7_NODE16,
  },
  {
    name: 'an ES module consumer (Node16: "import" → moment-temporal.d.ts)',
    fixture: 'consumer.mts',
    ts6: node16,
    ts7: TSC7_NODE16,
  },
  { name: 'an ES module consumer (bundler resolution)', fixture: 'consumer.mts', ts6: bundler, ts7: TSC7_BUNDLER },
];

describeIfBuilt('published type declarations', () => {
  test('the TypeScript 7 check is TypeScript 7 and reports errors', () => {
    const version = spawnSync(process.execPath, [TSC7, '--version'], { encoding: 'utf8' }).stdout;
    expect(version).toMatch(/^Version 7\./);
    // The fixtures pass by having no output, so make sure a type error does
    // produce some: a fixture that is not there is reported like any error.
    expect(typeCheck7('missing.mts', TSC7_NODE16).join('\n')).toMatch(/error TS\d+/);
  }, 30000);

  describe.each(EXPORTS_CASES)('type-check for $name', ({ fixture, ts6, ts7 }) => {
    test('TypeScript 7', () => {
      expect(typeCheck7(fixture, ts7)).toEqual([]);
    }, 30000);

    test('TypeScript 6', () => {
      expect(typeCheck6(fixture, ts6)).toEqual([]);
    }, 30000);
  });

  test('type-check for a CommonJS consumer (node10: "typings" → moment-temporal.d.cts, TypeScript 6)', () => {
    expect(typeCheck6('consumer.cts', node10, hostWithPackageInstalled(node10))).toEqual([]);
  }, 30000);

  test('type-check for an ES module consumer (node10, esModuleInterop, TypeScript 6)', () => {
    expect(typeCheck6('consumer.mts', node10, hostWithPackageInstalled(node10))).toEqual([]);
  }, 30000);

  test('the CommonJS and ES module declarations export the same types', () => {
    const esm = exportedTypes(DECLARATIONS.esm);
    expect(esm).toContain('Moment');
    expect(exportedTypes(DECLARATIONS.cjs)).toEqual(esm);
  }, 30000);
});
