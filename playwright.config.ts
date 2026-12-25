import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './tests',
  projects: [
    { name: 'e2e', testMatch: '**/e2e/**/*.spec.ts' },
    { name: 'visual', testMatch: '**/visual/**/*.spec.ts' },
  ],
  // Software WebGL shares CPU with the test runner. Avoid concurrent render loops.
  workers: 1,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
    toMatchSnapshot: { threshold: 0.1, maxDiffPixels: 40 },
  },
  updateSnapshots: 'none',
  snapshotPathTemplate: '{testDir}/{testFileDir}/baselines/{testFileName}/{arg}{ext}',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    browserName: 'chromium',
    viewport: { width: 1580, height: 950 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    { command: 'pnpm dev:remote', port: 4788, reuseExistingServer: false },
    {
      command:
        'pnpm exec turbo run build --filter=@traceroom/web && pnpm --filter @traceroom/web preview --host 127.0.0.1 --strictPort',
      url: baseURL,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
})
