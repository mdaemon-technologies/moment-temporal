/**
 * Runs the Vitest suite once per host time zone.
 *
 * The wrapper's "local" mode follows the host zone, exactly like moment, so
 * conformance has to be checked under several zones: UTC hides every
 * local-time bug, and DST rules differ between hemispheres.
 *
 * Each zone gets its own Vitest process, started with TZ set, so the zone is
 * in place before anything reads it; the workers inherit it.
 *
 * Usage: node scripts/test-timezones.mjs [extra vitest args]
 * Override the zone list with TEST_TIMEZONES="UTC,Asia/Tokyo".
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const vitestPkg = require.resolve('vitest/package.json');
const vitestBin = resolve(dirname(vitestPkg), require(vitestPkg).bin.vitest);

const zones = (process.env.TEST_TIMEZONES ||
  'UTC,America/New_York,America/Chicago,Europe/London,Australia/Sydney,Asia/Kolkata,Pacific/Chatham')
  .split(',')
  .map((z) => z.trim())
  .filter(Boolean);

const failed = [];
for (const tz of zones) {
  console.log(`\n=== TZ=${tz} ===`);
  const res = spawnSync(process.execPath, [vitestBin, 'run', ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, TZ: tz },
  });
  if (res.status !== 0) failed.push(tz);
}

if (failed.length) {
  console.error(`\nFailed under: ${failed.join(', ')}`);
  process.exit(1);
}
console.log(`\nAll suites passed under: ${zones.join(', ')}`);
