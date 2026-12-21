import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e',
  workers: 1, // the generate API runs one job at a time; desktop and mobile projects share the dev server
  webServer: [
    { command: 'npm run build && npm run preview', url: 'http://localhost:4173', reuseExistingServer: true, timeout: 120000 },
    {
      // dev server for the dev-only "Generate machine" dialog, with a fake claude (tests/generate/fake-claude.mjs)
      command: 'npx vite --port 4174 --strictPort --bypass-lock',
      url: 'http://localhost:4174',
      reuseExistingServer: false,
      env: {
        CLAUDE_BIN: join(import.meta.dirname, 'tests/generate/fake-claude.mjs'),
        FAKE_SRC: join(import.meta.dirname, 'machines/drain-pump'),
        FAKE_DELAY_MS: '150',
        PARTLAB_SKIP_BLENDER_CHECK: '1',
      },
    },
  ],
  use: { baseURL: 'http://localhost:4173', launchOptions: { args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 5'] } },
  ],
});
