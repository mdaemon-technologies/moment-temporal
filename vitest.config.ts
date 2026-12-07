import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/__tests__/**/*.test.ts'],
    // Nothing under test touches the DOM. The wrapper only needs Intl and Date,
    // which Node has, and a browser-like environment would only slow the suite.
    environment: 'node',
    // Installs the Temporal polyfill so the wrapper path is the default under
    // test; fallback.test.ts removes it to exercise the raw-moment path.
    setupFiles: ['src/__tests__/setup-temporal.ts'],
  },
});
