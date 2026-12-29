// Smoke tests run on every push (GitHub Actions) — a failure blocks deploy.
import { defineConfig, devices } from '@playwright/test'

const chromePath = process.env.CHROME_PATH // local runs can point at an installed Chrome

export default defineConfig({
  testDir: './tests',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173/',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: chromePath ? { executablePath: chromePath, args: ['--no-sandbox'] } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    { name: 'iphone', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
    // Safari engine (WebKit) — on in CI (WEBKIT=1); not real iOS Safari, but the same rendering/JS/IndexedDB/crypto engine
    ...(process.env.WEBKIT === '1' ? [
      { name: 'webkit-desktop', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 900 }, launchOptions: {} } },
      { name: 'webkit-iphone', use: { ...devices['iPhone 13'], launchOptions: {} } },
    ] : []),
  ],
  // serve the same build that gets deployed (dist-web)
  webServer: {
    command: 'npx vite preview --outDir dist-web --host localhost --port 4173 --strictPort',
    url: 'http://localhost:4173/',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
