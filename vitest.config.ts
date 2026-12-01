import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.test.{js,ts}'],
    exclude: ['node_modules', 'dist'],
    setupFiles: ['./tests/setup.ts'],
    // Seam-1 files share one Postgres database and each re-applies
    // db/schema.sql on startup; running them concurrently races on that DDL
    // (e.g. "tuple concurrently updated" from Postgres).
    fileParallelism: false,
  },
});
