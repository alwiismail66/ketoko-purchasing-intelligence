import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:8010';
const phpBin = process.env.PHP_BIN || '/home/linuxbrew/.linuxbrew/bin/php';

export default defineConfig({
    testDir: './tests/e2e',
    timeout: 30_000,
    expect: {
        timeout: 5_000,
    },
    fullyParallel: false,
    retries: 0,
    reporter: [['list']],
    use: {
        baseURL,
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        actionTimeout: 8_000,
    },
    projects: [
        {
            name: 'chromium',
            use: {
                ...devices['Desktop Chrome'],
                viewport: { width: 1440, height: 900 },
            },
        },
    ],
    webServer: {
        command: `${phpBin} artisan serve --host=127.0.0.1 --port=8010`,
        url: `${baseURL}/planning`,
        reuseExistingServer: true,
        timeout: 30_000,
    },
});
