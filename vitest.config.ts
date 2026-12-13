import { defineConfig, configDefaults } from 'vitest/config';

const decisions = 'tests/unit/{decision,linkedin}/**/*.test.ts';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'core', environment: 'node', include: [decisions] } },
      {
        test: {
          name: 'extension',
          environment: 'jsdom',
          globals: true,
          include: ['tests/**/*.test.ts'],
          exclude: [...configDefaults.exclude, decisions],
          setupFiles: ['tests/vitest.setup.ts']
        }
      }
    ]
  }
});
