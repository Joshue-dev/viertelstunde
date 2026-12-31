import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { Decimal } from 'decimal.js';

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });

test.describe('bill screen', () => {
  test('shows a bill that reconciles', async ({ page }) => {
    await page.goto('/demos/berlin');
    await expect(heading(page, 'The invoice matches')).toBeVisible();
    await expect(page.getByText('Berlin household, synthetic data')).toBeVisible();
    await expect(page.getByText('2,980 quarter-hours')).toBeVisible();
    await expect(page.locator('dl')).toContainText('€0.00');
    await expect(page.getByText('Missing')).toHaveCount(0);
  });

  test('does not present an incomplete bill as complete', async ({ page }) => {
    await page.goto('/demos/munich');
    await expect(heading(page, 'The invoice cannot be fully checked')).toBeVisible();
    await expect(page.getByText('Recomputed total, known part only').first()).toBeVisible();
    await expect(page.getByText('20 quarter-hours, usage unknown')).toBeVisible();
    await expect(page.getByText('Partly missing').filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText('Incomplete', { exact: true })).toBeVisible();
  });

  test('shows reasons that add up to the displayed change', async ({ page }) => {
    await page.goto('/demos/berlin');
    const table = page.getByRole('region', { name: 'Reasons for the change' });
    await expect(table.locator('tbody tr')).toHaveCount(5);
    const cells = await table.locator('tbody tr td:last-child').allTextContents();
    const total = await table.locator('tfoot td:last-child').textContent();
    const parse = (text: string) => new Decimal(text.replace('−', '-').replace(/[€+,]/g, ''));
    expect(cells).toHaveLength(5);
    expect(cells.map(parse).reduce((sum, value) => sum.plus(value)).toFixed(2)).toBe(
      parse(total ?? '').toFixed(2),
    );
    await expect(page.getByText(/fixed order by convention/).first()).toBeVisible();
  });

  test('switches the billing period, and has nothing to compare the first bill with', async ({ page }) => {
    await page.goto('/demos/munich');
    await page.getByLabel('Billing period').selectOption({ label: 'September 2026' });
    await expect(heading(page, 'The invoice does not match')).toBeVisible();
    await expect(page.getByText('There is no earlier bill to compare this one with.')).toBeVisible();
    await expect(page.locator('title')).toHaveCount(1);
    await expect(page).toHaveTitle(/September 2026 bill, Munich household \| Viertelstunde/);
  });

  for (const width of [360, 1280]) {
    test(`lines up every amount at ${width} pixels`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/demos/munich');
      const table = page.getByRole('table').filter({ hasText: 'Grid usage' });
      await expect(table).toBeVisible();
      const edges = await table
        .locator('tr > :last-child')
        .evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().right)));
      expect(edges.length).toBeGreaterThan(15);
      expect(new Set(edges).size).toBe(1);
    });
  }

  test('links each tariff to its source', async ({ page }) => {
    await page.goto('/demos/berlin');
    const row = page.getByRole('row', { name: /^Grid usage/ });
    await expect(row.getByRole('link')).toHaveAttribute('href', /^https:\/\/www\.stromnetz\.berlin\/.*\.pdf$/);
    await expect(page.getByRole('row', { name: /^Supplier markup/ })).toContainText('Synthetic tariff');
  });
});

test.describe('quarter-hour screen', () => {
  test('opens on the first day with a gap and never shows it as zero', async ({ page }) => {
    await page.goto('/demos/munich/intervals');
    await expect(heading(page, 'Wednesday, 14 October 2026')).toBeVisible();
    await page.getByLabel('Show evidence').selectOption('Missing');
    await expect(page.getByText('16 of 96 quarter-hours')).toBeVisible();
    const row = page.getByRole('row', { name: /^10:00 CEST/ });
    await expect(row).toContainText('Missing');
    await expect(row.getByRole('cell', { name: 'Unknown' })).toHaveCount(2);
  });

  test('shows the repeated hour on the day with 100 quarter-hours', async ({ page }) => {
    await page.goto('/demos/munich/intervals?day=2026-10-25');
    await expect(page.getByText(/this day has 100 quarter-hours/)).toBeVisible();
    await expect(page.getByRole('row', { name: /^02:00 CEST Final/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /^02:00 CET Missing/ })).toBeVisible();
  });

  test('marks preliminary readings and handles an empty filter', async ({ page }) => {
    await page.goto('/demos/munich/intervals?day=2026-10-31');
    await expect(page.getByText('96 preliminary', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next day' })).toBeDisabled();
    await page.getByLabel('Show evidence').selectOption('Final');
    await expect(page.getByText('No quarter-hours on this day have this status.')).toBeVisible();
  });

  test('shows the exact values on hover', async ({ page }) => {
    await page.goto('/demos/berlin/intervals?day=2026-10-10');
    await page.getByRole('region', { name: 'Usage chart' }).hover();
    await expect(page.getByText(/^[\d.]+ kWh$/).first()).toBeVisible();
  });
});

test('works with the keyboard alone', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.getByRole('link', { name: /Munich household/ }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('link', { name: 'See every quarter-hour' }).focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Wednesday, 14 October 2026')).toBeVisible();
  await page.getByRole('button', { name: 'Next day' }).focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Thursday, 15 October 2026')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next day' })).toBeFocused();
});

test.describe('states', () => {
  const contracts = '**/api/v1/demos/berlin/contracts';

  test('loading, then an error that can be retried', async ({ page }) => {
    let isBroken = true;
    await page.route(contracts, async (route) => {
      if (!isBroken) return route.continue();
      await new Promise((resolve) => setTimeout(resolve, 300));
      return route.fulfill({ status: 500, json: { error: { code: 'INTERNAL_ERROR', message: 'Safe message.' } } });
    });
    await page.goto('/demos/berlin');
    await expect(page.getByText('Loading the bills')).toBeVisible();
    const alert = page.getByRole('alert').filter({ hasText: 'The bills could not be loaded' });
    await expect(alert).toContainText('Safe message.');
    isBroken = false;
    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect(heading(page, 'The invoice matches')).toBeVisible();
  });

  test('says why a sleeping demo takes long', async ({ page }) => {
    await page.route(contracts, () => undefined);
    await page.goto('/demos/berlin');
    await expect(page.getByText('Loading the bills')).toBeVisible();
    await expect(page.getByText('The demo sleeps')).toBeHidden();
    await expect(page.getByText('The demo sleeps')).toBeVisible({ timeout: 10_000 });
  });

  test('empty', async ({ page }) => {
    await page.route(contracts, (route) => route.fulfill({ json: { data: [] } }));
    await page.goto('/demos/berlin');
    await expect(heading(page, 'No bills yet')).toBeVisible();
  });

  test('unknown demo, bill and day', async ({ page }) => {
    await page.goto('/demos/unknown');
    await expect(page.getByText('Demo not found.')).toBeVisible();
    await page.goto('/demos/berlin?statement=unknown');
    await expect(heading(page, 'Bill not found')).toBeVisible();
    await page.goto('/demos/berlin/intervals?day=2020-01-01');
    await expect(heading(page, 'Day not found')).toBeVisible();
  });
});

test('the legal pages are one click away, and the site stores nothing', async ({ page, context }) => {
  await page.goto('/demos/berlin');
  await expect(heading(page, 'The invoice matches')).toBeVisible();
  await page.getByRole('link', { name: 'Legal notice (Impressum)' }).click();
  await expect(heading(page, 'Legal notice (Impressum)')).toBeVisible();
  await page.getByRole('link', { name: 'Privacy notice (Datenschutz)' }).click();
  await expect(heading(page, 'Privacy notice (Datenschutz)')).toBeVisible();
  // The privacy notice promises this.
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
});

for (const path of ['/', '/demos/munich', '/demos/munich/intervals', '/legal-notice', '/privacy']) {
  test.describe(`every page: ${path}`, () => {
    test('shows the disclosures and the price credit', async ({ page }) => {
      await page.goto(path);
      const footer = page.getByRole('contentinfo');
      for (const text of [
        'Meter readings are synthetic.',
        'Only selected grid operators are covered.',
        'Tax rules are simplified.',
        'No supplier has validated the results.',
        'independent and not affiliated with any company named',
        'Bundesnetzagentur | SMARD.de',
      ]) {
        await expect(footer).toContainText(text);
      }
    });

    for (const colorScheme of ['light', 'dark'] as const) {
      test(`passes the accessibility scan and fits a phone, ${colorScheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await page.setViewportSize({ width: 360, height: 740 });
        await page.goto(path);
        await expect(page.getByRole('contentinfo')).toContainText('SMARD.de');
        await page.waitForLoadState('networkidle');
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html.slice(0, 160))])).toEqual([]);
      });
    }
  });
}
