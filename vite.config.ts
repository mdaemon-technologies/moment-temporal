import path from 'node:path';
import { defineConfig, type LibraryFormats } from 'vite';
import pkg from './package.json' with { type: 'json' };

const OUT_DIR = 'dist';

// moment and moment-timezone are external so consumers supply them. The
// Temporal global is expected from the host or a consumer-installed polyfill.
const EXTERNAL = ['moment', 'moment-timezone'];

// The bundle paths come from package.json, which consumers resolve them through.
const BUNDLES: Record<string, string> = {
  es: pkg.module,
  cjs: pkg.common,
  umd: pkg.browser,
};

// The package has two entries, and each one is built on its own: library mode
// cannot give each format a different entry, and UMD takes only one entry.
// scripts/build.mjs runs both modes; `vite build --mode esm` (or `legacy`)
// runs one.
const ENTRIES = {
  // ESM: lazy moment loading through top-level await + dynamic import.
  // Consumer bundlers (Vite, Rollup, Webpack 5+) split moment into its own
  // chunk and only fetch it on the fallback path, so Temporal-capable hosts
  // never load moment at all. ES2022 is the first target with top-level await.
  esm: { entry: 'src/moment-temporal.esm.ts', formats: ['es'], target: 'es2022' },
  // CJS + UMD: eager moment load, no top-level await. This is what Node CJS
  // consumers and legacy <script> tags resolve to.
  legacy: { entry: 'src/moment-temporal.ts', formats: ['umd', 'cjs'], target: 'es2020' },
} satisfies Record<string, { entry: string; formats: LibraryFormats[]; target: string }>;

export default defineConfig(({ mode }) => {
  if (!(mode in ENTRIES)) {
    throw new Error(`Build with \`npm run build\`, or pass --mode ${Object.keys(ENTRIES).join(' or --mode ')} (got "${mode}").`);
  }
  const { entry, formats, target } = ENTRIES[mode as keyof typeof ENTRIES];

  return {
    publicDir: false,
    build: {
      outDir: OUT_DIR,
      // scripts/build.mjs clears dist/ once; the second build and the
      // declarations must not wipe what the first one wrote.
      emptyOutDir: false,
      target,
      lib: {
        entry,
        name: 'MomentTemporal',
        formats,
        fileName: (format) => path.posix.relative(OUT_DIR, BUNDLES[format]),
      },
      rolldownOptions: {
        external: EXTERNAL,
        output: {
          // module.exports / window.MomentTemporal is the callable itself, so
          // the CJS fallback export stays identity-equal to moment.
          exports: 'default',
          // Library mode leaves ES output unminified; minify it like the CJS and UMD bundles.
          minify: true,
          // Keep the CJS and UMD bundles strict, as the TypeScript modules are,
          // with the directive where Rollup put it: first in the UMD factory,
          // so a script concatenated after the bundle stays sloppy. Rolldown's
          // own `strict: true` puts it before the UMD wrapper, at file level,
          // which makes the whole concatenated file strict. An intro goes
          // inside the wrapper (and at the top of the CJS file). ES modules
          // are always strict.
          ...(mode === 'legacy' ? { strict: false, intro: '"use strict";' } : {}),
          globals: {
            moment: 'moment',
            // moment-timezone augments the moment global rather than defining its own.
            'moment-timezone': 'moment',
          },
        },
      },
    },
  };
});
