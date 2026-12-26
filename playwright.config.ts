import { defineConfig } from '@playwright/test';

const chromium = process.env.CHROMIUM_PATH;

export default defineConfig({
  testDir: 'tests/browser',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1440, height: 900 },
    locale: 'en-GB',
    ...(chromium ? { launchOptions: { executablePath: chromium } } : {}),
  },
  webServer: { command: 'npm run preview -- --port 4173 --host 127.0.0.1', port: 4173, reuseExistingServer: true },
});
