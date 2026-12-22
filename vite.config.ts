import { defineConfig } from 'vitest/config';
import { generatePlugin } from './scripts/generate/vite-plugin.ts';
import { machinesPlugin } from './scripts/machines-index.ts';

export default defineConfig({
  base: './', // relative URLs: the build works at any path, e.g. GitHub Pages /eclate/
  publicDir: 'machines',
  plugins: [machinesPlugin(), generatePlugin()], // generatePlugin: dev server only (apply: 'serve')
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
