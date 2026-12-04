const { test, expect } = require('@playwright/test');
const path = require('node:path');

test('registers, signs in, and edits a personal profile', async ({ page }, info) => {
    const email = 'browser-' + info.project.name + '@example.test';
    await page.goto('/');
    await page.getByRole('button', { name: 'Create an account' }).click();
    await page.getByLabel('Full name', { exact: true }).fill('Browser User');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('Browser test password 47');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('Browser test password 47');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'My account' })).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill('Updated Browser User');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Profile saved' })).toBeVisible();
});

test('opens the dashboard and searches the directory', async ({ page, isMobile }, info) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/');
    await page.getByLabel('Email address').fill('owner@example.test');
    await page.getByLabel('Password', { exact: true }).fill('Local fixture password 42');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Registrations', exact: true })).toBeVisible();
    if (process.env.CAPTURE_SCREENSHOTS === '1') {
        await page.screenshot({ path: path.join('docs', 'dashboard-' + info.project.name + '.png'), fullPage: true });
    }
    await page.getByRole('button', { name: 'Toggle color theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    if (isMobile) await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('button', { name: 'Users', exact: true }).click();
    await page.getByRole('textbox', { name: 'Search names and emails' }).fill('Jordan');
    await expect(page.getByRole('button', { name: /Jordan Example/ })).toBeVisible();
    await page.getByRole('button', { name: /Jordan Example/ }).click();
    await expect(page.getByRole('dialog', { name: 'User details' })).toBeVisible();
    await page.getByRole('button', { name: 'Close dialog' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(errors).toEqual([]);
});
