import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  workers: 2,
  projects: [
    { name: 'chromium-extension', use: { browserName: 'chromium' } },
    { name: 'firefox-engine', use: { browserName: 'firefox' } },
    { name: 'webkit-engine', use: { browserName: 'webkit' } }
  ]
});
