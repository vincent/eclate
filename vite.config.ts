import { defineConfig } from 'vitest/config';
export default defineConfig({
  publicDir: 'machines',
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
