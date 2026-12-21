import { defineConfig } from 'vitest/config';
import { generatePlugin } from './scripts/generate/vite-plugin.ts';

export default defineConfig({
  publicDir: 'machines',
  plugins: [generatePlugin()], // dev server only (apply: 'serve')
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
