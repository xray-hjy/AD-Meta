import { expect, test } from '@playwright/test';

const url = chart => `/analysis/abundance?dataset=ad-nc-species&chart=${chart}`;
const scrollTop = locator => locator.evaluate(el => el.scrollTop);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 760 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('complete results scroll internally, then hand off at both ends and when fully expanded', async ({ page }) => {
  const items = Array.from({ length: 300 }, (_, i) => ({ sampleCode: 'S' + i, featureId: i, abundance: 1 }));
  await page.route('**/artifacts/*/results?*', route => route.fulfill({ json: {
    columns: ['sampleCode', 'featureId', 'abundance'], items, total: items.length,
    datasetRevision: 'scroll-fixture', abundanceScale: 'percent', normalization: 'none',
  } }));
  await page.goto(url('species'));
  await expect(page.locator('.grouped-bar-native-chart')).toBeVisible();
  await page.locator('.complete-results summary').click();
  const table = page.getByRole('region', { name: '完整分析结果', exact: true });
  const main = page.locator('.main-content');
  await expect(table).toHaveAttribute('data-visible-rows', '20');
  await table.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await table.hover();
  const initial = await scrollTop(main);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => scrollTop(table)).toBeGreaterThan(0);
  expect(await scrollTop(main)).toBe(initial);

  await table.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.mouse.wheel(0, 80);
  await expect.poll(() => scrollTop(main)).toBeGreaterThan(initial);
  const lower = await scrollTop(main);
  await table.evaluate(el => { el.scrollTop = 0; });
  await page.mouse.wheel(0, -80);
  await expect.poll(() => scrollTop(main)).toBeLessThan(lower);

  await page.getByRole('button', { name: '展开至300行', exact: true }).click();
  await expect(table).toHaveAttribute('data-visible-rows', '300');
  await table.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await table.hover();
  const expanded = await scrollTop(main);
  await page.mouse.wheel(0, 120);
  await expect.poll(() => scrollTop(main)).toBeGreaterThan(expanded);
  await page.mouse.wheel(0, -160);
  await expect.poll(() => scrollTop(main)).toBeLessThan(expanded);
});

for (const [kind, selector] of [['species', '.grouped-bar-native-chart'], ['pcoa', '.ordination-chart__surface']]) {
  test(`${kind} lets the page scroll over the plot and reserves Alt + wheel for zoom`, async ({ page }) => {
    await page.goto(url(kind));
    const chart = page.locator(selector);
    await expect(chart.locator('canvas').first()).toBeVisible();
    await chart.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await chart.hover();
    const main = page.locator('.main-content');
    const initial = await scrollTop(main);
    const zoom = page.getByLabel('图形缩放比例', { exact: true });
    const scale = await zoom.inputValue();
    await page.mouse.wheel(0, -60);
    await expect.poll(() => scrollTop(main)).toBeLessThan(initial);
    const scrolled = await scrollTop(main);
    await expect(zoom).toHaveValue(scale);
    await page.keyboard.down('Alt');
    await page.mouse.wheel(0, -320);
    await page.keyboard.up('Alt');
    await expect(zoom).not.toHaveValue(scale);
    expect(await scrollTop(main)).toBe(scrolled);
  });
}
