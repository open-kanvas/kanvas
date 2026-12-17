import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

// One worker for each four cores, from 2 to 16. Each worker runs the full server
// and holds PostgreSQL connections, so the upper limit protects the test database.
// On a small host, pass --maxWorkers=2 or lower.
const workers = Math.max(2, Math.min(16, Math.floor(availableParallelism() / 4)));

export default defineConfig({
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    maxWorkers: workers,
    minWorkers: 1,
    // Ceilings for a busy host. A passing test does not wait for them.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
