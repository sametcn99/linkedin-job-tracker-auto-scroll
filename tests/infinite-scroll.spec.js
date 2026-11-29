import { expect, test as base } from '@playwright/test';
import { resolve } from 'node:path';
import { fixture } from './tracker.fixture.js';

const LINKEDIN = 'https://www.linkedin.com';
const DIST = resolve('dist/chrome');
const HISTORY = '[data-jta-job]';
const LIVE_ROWS = '#results .native-job:not([data-jta-job])';
const FOOTER = '[data-jta-ui="footer"]';

const test = base.extend({
  trackerPage: async ({ playwright, browser, browserName }, use) => {
    const nativeExtension = browserName === 'chromium';
    const context = nativeExtension
      ? await playwright.chromium.launchPersistentContext('', {
        channel: 'chromium',
        headless: true,
        args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`]
      })
      : await browser.newContext();

    try {
      const page = context.pages()[0] ?? await context.newPage();
      await use(async (options, path = '/jobs-tracker/?stage=applied') => {
        await context.route('**/*', route => {
          if (route.request().isNavigationRequest()) {
            return route.fulfill({ contentType: 'text/html; charset=utf-8', body: fixture(options) });
          }
          return route.abort();
        });

        await page.goto(LINKEDIN + path);
        // Chromium uses ordinary MV3 injection. Other projects exercise the
        // packaged content code in the engine without installing a native add-on.
        if (!nativeExtension) {
          await page.addStyleTag({ path: resolve(DIST, 'content_scripts/content-0.css') });
          await page.addScriptTag({ path: resolve(DIST, 'content_scripts/content-0.js') });
        }
        return page;
      });
    } finally {
      await context.close();
    }
  }
});

async function scrollToEnd(page, nested = false) {
  await page.evaluate(nested => {
    const viewport = nested ? document.querySelector('#tracker') : document.scrollingElement;
    viewport.scrollTop = viewport.scrollHeight;
  }, nested);
}

test('loads two more pages on downward scrolling and preserves the reading boundary', async ({ trackerPage }) => {
  const page = await trackerPage();
  await expect(page.getByRole('button', { name: 'Load next page' })).toBeVisible();
  expect(await page.evaluate(() => window.fixture.clicks())).toBe(0);

  await scrollToEnd(page);
  await expect(page.getByRole('status')).toHaveText('Loading the next page…');
  await expect(page.locator(HISTORY)).toHaveCount(20);
  await expect(page.locator(LIVE_ROWS).first()).toContainText('Engineer 120');
  const previousBottom = await page.locator(LIVE_ROWS).first().evaluate(el => el.getBoundingClientRect().top);
  const viewport = await page.evaluate(() => document.documentElement.clientHeight);
  expect(previousBottom).toBeGreaterThan(0);
  expect(previousBottom).toBeLessThan(viewport);
  expect(await page.evaluate(() => window.fixture.clicks())).toBe(1);

  await scrollToEnd(page);
  await expect(page.getByRole('status')).toHaveText('You’ve reached the last page.');
  await expect(page.locator(HISTORY)).toHaveCount(40);
  await expect(page.locator(LIVE_ROWS).last()).toContainText('Engineer 159');
  await expect(page.locator(HISTORY).getByRole('link', { name: 'Engineer 100' })).toHaveAttribute('href', '/jobs/view/100/');
  expect(await page.evaluate(() => window.fixture.clicks())).toBe(2);
});

test('retains native rows in both responsive layouts, including on a single-row last page', async ({ trackerPage }) => {
  const page = await trackerPage({ responsive: true });
  const compact = page.locator('#compact-list');
  const wide = page.locator('#wide-list');
  await page.setViewportSize({ width: 1000, height: 720 });
  await expect(page.getByRole('button', { name: 'Load next page' })).toBeAttached();

  await scrollToEnd(page);
  await expect(wide.locator(':scope > [data-jta-job]')).toHaveCount(20);
  await expect(compact.locator(':scope > [data-jta-job]')).toHaveCount(20);
  const firstWide = wide.locator(':scope > article').first();
  const liveWide = wide.locator(':scope > article:not([data-jta-job])').first();
  await expect(firstWide).toHaveClass(await liveWide.getAttribute('class'));
  await expect(firstWide).toHaveCSS('display', 'flex');
  await expect(wide.locator(':scope > [data-jta-job]').last()).toHaveCSS('border-bottom-width', '1px');
  await expect(firstWide).toHaveCSS('padding-top', await liveWide.evaluate(row => getComputedStyle(row).paddingTop));
  await expect(wide.locator('[data-jta-job] + article:not([data-jta-job])')).toContainText('Engineer 120');
  await expect(page.getByText('Job | Notes', { exact: true })).toHaveCount(1);
  await expect(firstWide.locator('button')).toHaveAttribute('inert', '');
  await expect(liveWide.locator('button')).not.toHaveAttribute('inert');
  const retainedCheckbox = firstWide.locator('input');
  const id = await retainedCheckbox.getAttribute('id');
  expect(id).not.toBe('select-100-1');
  await expect(firstWide.locator('label')).toHaveAttribute('for', id);

  await page.evaluate(() => window.fixture.redraw());
  await expect(wide.locator(':scope > [data-jta-job]')).toHaveCount(20);

  await page.setViewportSize({ width: 500, height: 720 });
  await expect(wide).toBeHidden();
  await expect(compact).toBeVisible();
  await expect(compact.locator('article').first()).toHaveCSS('display', 'grid');
  await expect(compact.locator('[data-jta-job] + article:not([data-jta-job])')).toContainText('Engineer 120');

  await scrollToEnd(page);
  await expect(page.getByRole('status')).toHaveText('You’ve reached the last page.');
  await expect(compact.locator(':scope > [data-jta-job]')).toHaveCount(40);
  await expect(wide.locator(':scope > [data-jta-job]')).toHaveCount(40);
  await expect(compact.locator(':scope > article').last()).toContainText('Engineer 140');
});

test('works in a nested scroll container and keeps a single copy of overlapping jobs', async ({ trackerPage }) => {
  const page = await trackerPage({ nested: true, duplicate: true });
  await expect(page.getByRole('button', { name: 'Load next page' })).toBeAttached();

  await scrollToEnd(page, true);
  await expect(page.locator(HISTORY)).toHaveCount(19);
  await expect(page.locator('a[href^="/jobs/view/100/"]')).toHaveCount(1);
  await expect(page.locator('#results').getByRole('link', { name: 'Engineer 100' })).toBeVisible();
  expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBe(0);

  await scrollToEnd(page, true);
  await expect(page.locator(HISTORY)).toHaveCount(38);
  await expect(page.locator('a[href^="/jobs/view/100/"]')).toHaveCount(1);
});

test('keeps native pagination and clears prior results when the stage changes', async ({ trackerPage }) => {
  const page = await trackerPage();
  const next = page.getByRole('button', { name: 'Load next page' });
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(HISTORY)).toHaveCount(20);
  await expect(page.locator(LIVE_ROWS + ' a').first()).toBeFocused();

  await page.getByRole('button', { name: 'Previous', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(HISTORY)).toHaveCount(0);
  await expect(page.locator(LIVE_ROWS).first()).toContainText('Engineer 100');
  await next.click();
  await expect(page.locator(HISTORY)).toHaveCount(20);

  await page.evaluate(() => window.fixture.stage('saved'));
  await expect(page.locator(HISTORY)).toHaveCount(0);
  await expect(page.locator(LIVE_ROWS).first()).toContainText('Engineer 1100');

  await page.evaluate(() => window.fixture.leave());
  await expect(page.locator(FOOTER)).toHaveCount(0);
});

test('loads more jobs while an unrelated tracker preference is checked', async ({ trackerPage }) => {
  const page = await trackerPage({ checkedPreference: true });
  const next = page.getByRole('button', { name: 'Load next page' });
  const preference = page.getByRole('checkbox', { name: 'Show archived jobs' });
  await expect(next).toBeAttached();
  await expect(preference).toBeChecked();

  await scrollToEnd(page);
  await expect(page.locator(HISTORY)).toHaveCount(20);
  await expect(page.locator(LIVE_ROWS).first()).toContainText('Engineer 120');

  await next.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(HISTORY)).toHaveCount(40);
  await expect(page.locator(LIVE_ROWS).first()).toContainText('Engineer 140');
  await expect(preference).toBeChecked();
  expect(await page.evaluate(() => window.fixture.clicks())).toBe(2);
});

test('does not advance while jobs are selected for a native action', async ({ trackerPage }) => {
  const page = await trackerPage();
  const checkbox = page.getByRole('checkbox').first();
  await checkbox.check();
  await scrollToEnd(page);
  await page.getByRole('button', { name: 'Load next page' }).click();
  await expect(page.getByRole('status')).toContainText('Finish managing the selected jobs');
  expect(await page.evaluate(() => window.fixture.clicks())).toBe(0);
  await expect(checkbox).toBeChecked();
});

test('stops issuing requests on a stalled page and lets the user retry', async ({ trackerPage, browserName }) => {
  test.skip(browserName !== 'chromium', 'One native extension timeout run is sufficient.');
  const page = await trackerPage({ stalled: true });
  await expect(page.getByRole('button', { name: 'Load next page' })).toBeAttached();
  await scrollToEnd(page);
  const retry = page.getByRole('button', { name: 'Retry loading' });
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('pagination-controls-next-button-visible')).toBeEnabled();
  await expect(page.locator(HISTORY)).toHaveCount(0);
  expect(await page.evaluate(() => window.fixture.clicks())).toBe(1);
  await page.evaluate(() => window.fixture.unstall());
  await retry.click();
  await expect(page.locator(HISTORY)).toHaveCount(20);
  expect(await page.evaluate(() => window.fixture.clicks())).toBe(2);
});

test('only adds controls after entering the Job Tracker route', async ({ trackerPage }) => {
  const page = await trackerPage({}, '/feed/');
  await expect(page.locator(FOOTER)).toHaveCount(0);
  await page.evaluate(() => window.fixture.stage('applied'));
  await expect(page.getByRole('button', { name: 'Load next page' })).toBeAttached();
  expect(await page.evaluate(() => window.fixture.clicks())).toBe(0);
});
