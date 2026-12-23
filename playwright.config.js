import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

const hasEdge =
  process.platform === 'darwin'
    ? fs.existsSync('/Applications/Microsoft Edge.app')
    : process.platform === 'win32'
      ? fs.existsSync('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe') ||
        fs.existsSync('C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe')
      : Boolean(process.env.CI);

const desktopEdgeUse = {
  ...devices['Desktop Edge'],
  viewport: { width: 1440, height: 900 },
};
if (hasEdge) {
  desktopEdgeUse.channel = 'msedge';
}

// Environment detection for testing targets
const target = process.env.TEST_TARGET || 'local';
const baseURLs = {
  local: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4000',
  vercel: 'https://mangeshrautarchive.vercel.app',
  github: 'https://mangeshraut712.github.io/mangeshrautarchive/',
  dev: 'http://127.0.0.1:4000', // npm run dev port (local-server default)
};

const baseURL = process.env.PLAYWRIGHT_BASE_URL || baseURLs[target] || baseURLs.local;
const useManagedWebServer = !process.env.PLAYWRIGHT_BASE_URL && target === 'local';
const browserChannel = process.env.PLAYWRIGHT_BROWSER_CHANNEL || undefined;
const videoMode = process.env.PLAYWRIGHT_ENABLE_VIDEO === '1' ? 'retain-on-failure' : 'off';

// Visual testing config
const isVisualTesting = process.env.VISUAL_TESTING === '1';
const updateSnapshots = process.env.UPDATE_SNAPSHOTS === '1';

const expectConfig = { timeout: 10_000 };
if (isVisualTesting) {
  expectConfig.toHaveScreenshot = {
    maxDiffPixels: 100,
    threshold: 0.2,
  };
}

const useConfig = {
  baseURL,
  serviceWorkers: process.env.PORTFOLIO_LOCAL_ONLY === '1' ? 'block' : 'allow',
  trace: process.env.PLAYWRIGHT_TRACE === '1' ? 'retain-on-failure' : 'off',
  screenshot: isVisualTesting ? 'on' : 'only-on-failure',
  video: videoMode,
};
if (browserChannel) {
  useConfig.channel = browserChannel;
}
if (isVisualTesting) {
  useConfig.viewport = { width: 1440, height: 900 };
}

const config = defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: expectConfig,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'artifacts/playwright-report', open: 'never' }],
    ...(process.env.CI ? [['github']] : []),
  ],
  use: useConfig,
  snapshotDir: './tests/e2e/__snapshots__',
  updateSnapshots: updateSnapshots ? 'all' : 'missing',
  webServer: useManagedWebServer
    ? {
        command: 'npm run dev',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      }
    : undefined,
  projects: [
    // Desktop Browsers
    {
      name: 'Desktop Chrome',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'Desktop Safari',
      use: {
        ...devices['Desktop Safari'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'Desktop Firefox',
      use: {
        ...devices['Desktop Firefox'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'Desktop Edge',
      use: desktopEdgeUse,
    },

    // Mobile Devices - Android
    {
      name: 'Pixel 7 Chrome',
      use: {
        ...devices['Pixel 7'],
        channel: 'chrome',
      },
    },
    {
      name: 'Pixel 7 Pro Chrome',
      use: {
        ...devices['Pixel 7 Pro'],
        channel: 'chrome',
      },
    },
    {
      name: 'Samsung Galaxy S23',
      use: {
        ...devices['Samsung Galaxy S23'],
        channel: 'chrome',
      },
    },
    {
      // Matches Galaxy S22 Ultra CSS width (~384px) + Android Chrome / WhatsApp WebView UA
      name: 'Samsung Galaxy S22 Ultra Chrome',
      use: {
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; SM-S908U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
        viewport: { width: 384, height: 824 },
        deviceScaleFactor: 3.5,
        isMobile: true,
        hasTouch: true,
        channel: 'chrome',
      },
    },

    // Mobile Devices - iOS (Safari)
    {
      name: 'iPhone 14 Safari',
      use: {
        ...devices['iPhone 14'],
      },
    },
    {
      name: 'iPhone 14 Pro Max Safari',
      use: {
        ...devices['iPhone 14 Pro Max'],
      },
    },
    {
      name: 'iPhone 17 Pro Max Chrome',
      use: {
        viewport: { width: 440, height: 956 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        channel: 'chrome',
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
      },
    },
    {
      name: 'iPhone 17 Pro Max Safari',
      use: {
        viewport: { width: 440, height: 956 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1',
      },
    },
    {
      name: 'iPad Pro Safari',
      use: {
        ...devices['iPad Pro 11'],
      },
    },

    // Responsive Viewports
    {
      name: 'Mobile Small',
      use: {
        viewport: { width: 375, height: 667 }, // iPhone SE
      },
    },
    {
      name: 'Tablet',
      use: {
        viewport: { width: 768, height: 1024 }, // iPad
      },
    },
    {
      name: 'Desktop Large',
      use: {
        viewport: { width: 1920, height: 1080 },
      },
    },
  ],
});

if (process.env.CI && process.env.TEST_SUITE === 'quick') {
  config.projects = [
    {
      name: 'Desktop Chrome',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'Pixel 7 Chrome', use: { ...devices['Pixel 7'] } },
    { name: 'iPhone 14 Safari', use: { ...devices['iPhone 14'] } },
  ];
} else if (process.env.CI && process.env.TEST_SUITE === 'full') {
  config.projects = [
    {
      name: 'Desktop Chrome',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'Desktop Safari',
      use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'Desktop Firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'Desktop Edge',
      use: desktopEdgeUse,
    },
    { name: 'Pixel 7 Chrome', use: { ...devices['Pixel 7'], channel: 'chrome' } },
    { name: 'iPhone 14 Safari', use: { ...devices['iPhone 14'] } },
    { name: 'iPad Pro Safari', use: { ...devices['iPad Pro 11'] } },
  ];
}

export default config;
