const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
    testDir: './e2e',
    forbidOnly: !!process.env.CI,
    timeout: 30000,
    use: { baseURL: 'http://localhost:5100', trace: 'retain-on-failure' },
    webServer: {
        command: 'node scripts/test-server.js',
        url: 'http://localhost:5100/api/health',
        timeout: 180000
    },
    projects: [
        { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
        { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } }
    ]
});
