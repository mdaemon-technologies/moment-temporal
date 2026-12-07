/**
 * Builds dist/: type declarations, then the two Vite library builds.
 *
 * The package has two entries (see vite.config.ts), so Vite runs once per
 * mode. tsc runs first: Vite only strips types, so tsc is also the type
 * check, and a type error stops the build before any bundle is written.
 * tsc emits ES module declarations only; the CommonJS bundle's declarations
 * are hand-written (src/moment-temporal.d.cts, type-checked by the same tsc
 * run: tsconfig.build.json turns skipLibCheck off for it) and copied next to
 * them. In watch mode the copy is redone whenever that file changes, since
 * neither tsc nor Vite writes it.
 *
 * Usage: node scripts/build.mjs [--watch]
 */
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, watch as watchFs } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
// TypeScript 7's "exports" map does not export bin/tsc, so find it from
// package.json (which it does export). Not node_modules/.bin/tsc: the
// TypeScript 6 package the type tests use has a tsc bin too, and either one
// can end up linked there.
const tsc = join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');
const tscArgs = [tsc, '-p', 'tsconfig.build.json'];
const watch = process.argv.includes('--watch');
const CTS_SOURCE = 'src/moment-temporal.d.cts';
const CTS_TARGET = 'dist/moment-temporal.d.cts';

process.chdir(root);

// Everything in dist/ is built or copied from src/, so start clean: a removed
// source file must not leave its old declaration behind.
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
copyFileSync(CTS_SOURCE, CTS_TARGET);

if (watch) {
  // Watch the directory, not the file: editors that save by writing a temp
  // file and renaming it replace the file, which a file watcher can lose.
  watchFs('src', (_event, name) => {
    if (name !== 'moment-temporal.d.cts') return;
    try {
      copyFileSync(CTS_SOURCE, CTS_TARGET);
      console.log(`copied ${CTS_SOURCE} -> ${CTS_TARGET}`);
    } catch (e) {
      // Mid-save the file can be briefly missing; the rename that completes
      // the save fires another event, which copies it.
      if (e.code !== 'ENOENT') console.error(`could not copy ${CTS_SOURCE}: ${e.message}`);
    }
  });
  spawn(process.execPath, [...tscArgs, '--watch', '--preserveWatchOutput'], { stdio: 'inherit' });
} else {
  const res = spawnSync(process.execPath, tscArgs, { stdio: 'inherit' });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

for (const mode of ['esm', 'legacy']) {
  await build({ mode, build: { watch: watch ? {} : null } });
}
