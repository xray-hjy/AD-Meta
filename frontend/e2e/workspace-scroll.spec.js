import { expect, test } from '@playwright/test';
import { compactHeatmap, installWorkspaceFixtures } from './workspaceFixtures.js';

test.beforeEach(installWorkspaceFixtures);

const url = chart => `/analysis/abundance?dataset=ad-nc-species&chart=${chart}`;
const scrollTop = locator => locator.evaluate(el => el.scrollTop);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 760 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('association descriptions start at the scope label across filter layouts', async ({ page }) => {
  for (const view of ['heatmap', 'dots', 'slope']) {
    await page.goto(`/analysis/abundance?domain=joint&jointView=association-${view}`);
    const filters = page.locator('.abundance-head__filters');
    const summary = filters.locator('.joint-association-browser__summary');
    await expect(summary).toBeVisible();
    for (const width of [2560, 1366, 820, 390, 320]) {
      await page.setViewportSize({ width, height: 1304 });
      // On phones the scope label is hidden but its button group remains.
      await expect.poll(() => filters.evaluate(el => {
        const rect = selector => el.querySelector(selector).getBoundingClientRect();
        const scope = rect('.projection-controls__group');
        const text = rect('.joint-association-browser__summary span');
        const controls = rect('.joint-matrix-settings');
        return {
          aligned: Math.abs(text.x - scope.x) < 1,
          belowControls: text.top >= controls.bottom,
          fits: el.scrollWidth - el.clientWidth < 2,
        };
      }), { message: `${view} at ${width}px` }).toEqual({ aligned: true, belowControls: true, fits: true });
    }
  }
});

async function expectAligned(region, note, anchor) {
  await expect(region.locator(note)).toBeVisible();
  await expect.poll(() => region.evaluate((el, [note, anchor]) => {
    const left = selector => el.querySelector(selector).getBoundingClientRect().left;
    return Math.max(Math.abs(left(note) - left(anchor)), el.scrollWidth - el.clientWidth);
  }, [note, anchor])).toBeLessThan(1);
}

test('wrapped species and KO hints start at the scope, including advanced options', async ({ page }) => {
  for (const path of [url('heatmap'), '/analysis/abundance?dataset=ad-nc-ko-abundance&chart=differential_ko']) {
    await page.goto(path);
    const band = page.locator('.abundance-head__filters');
    for (const width of [1366, 820, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await expectAligned(band, '.projection-controls__hint', '.projection-controls__group');
    }
    if (path === url('heatmap')) {
      await band.getByRole('button', { name: '高级参数' }).click();
      await page.setViewportSize({ width: 2560, height: 1304 });
      await expectAligned(band, '.projection-controls__hint', '.projection-controls__group');
    }
  }
});

test('phone subset counts align with the search field in shared scope editors', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of [url('species'), '/analysis/abundance?domain=joint&jointView=summary']) {
    await page.goto(path);
    const band = page.locator('.abundance-head__filters');
    await band.getByRole('button', { name: '自定义子集' }).click();
    await expectAligned(band, '.projection-subset-picker__header [aria-live]', '#subset-sample-search');
  }
});

test('ordination guidance and subset warnings align in the expanded editor', async ({ page }) => {
  for (const view of ['pca', 'pcoa']) {
    await page.goto(url(view));
    const editor = page.locator('.ordination-filter__editor');
    await expect(page.locator('.ordination-chart__surface canvas')).toBeVisible();
    await page.getByRole('button', { name: '筛选与明细' }).click();
    await editor.getByText('怎样选择阈值', { exact: true }).click();
    await editor.getByRole('button', { name: '自定义子集' }).click();
    for (const width of [2560, 820, 390, 320]) {
      await page.setViewportSize({ width, height: 960 });
      await expectAligned(editor, '.ordination-filter__details details[open] p', '.ordination-filter__fields');
      await expectAligned(editor, '.ordination-filter__status[data-pending]', '.ordination-filter__fields');
    }
  }
});

test('expanded MAG filters keep the threshold on the left and the actions together', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1100 });
  await page.goto('/analysis/abundance?domain=mag');
  await page.locator('.mag-filter-panel__toggle').click();
  const fields = page.locator('.mag-filter-panel__fields');
  for (const width of [820, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expectAligned(fields, '.chart-context-bar__summary', 'label');
    const apply = await fields.getByRole('button', { name: '应用筛选' }).boundingBox();
    const reset = await fields.getByRole('button', { name: '重置' }).boundingBox();
    expect(Math.abs(apply.y - reset.y)).toBeLessThan(1);
  }
});

for (const [view, selector, minimum, ceiling] of [
  ['summary', '.joint-ordination__canvas', 338, 680],
  ['cohorts', '.joint-cohorts__chart-body', 182, 374],
]) {
  test(`${view} fills a tall workspace without stretching the plot or clipping short windows`, async ({ page }) => {
    const resize = height => page.setViewportSize({ width: 2560, height });
    await resize(1304);
    await page.goto(`/analysis/abundance?domain=joint&jointView=${view}`);
    const plot = page.locator(`${selector} > [role="img"]`).first();
    const card = page.locator('.workspace-sheet');
    const main = page.locator('.main-content');
    await expect(plot.locator('canvas, svg').first()).toBeVisible();
    for (const height of [1304, 1680]) {
      await resize(height);
      await expect.poll(() => card.evaluate(el => {
        const parent = el.closest('main');
        return Math.abs(parent.getBoundingClientRect().bottom - parseFloat(getComputedStyle(parent).paddingBottom)
          - el.getBoundingClientRect().bottom);
      })).toBeLessThan(2);
      const size = await plot.evaluate(el => el.clientHeight);
      expect(size).toBeGreaterThan(minimum);
      expect(size).toBeLessThanOrEqual(ceiling);
    }
    if (view === 'summary') {
      await page.getByRole('button', { name: '合图', exact: true }).click();
      await expect(page.locator('.joint-ordination__combined')).toBeVisible();
      await page.getByRole('button', { name: '分图', exact: true }).click();
      await expect(page.locator(selector)).toHaveCount(2);
    }
    await page.setViewportSize({ width: 1366, height: 400 });
    await expect.poll(() => main.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
    expect(await plot.evaluate(el => el.clientHeight)).toBeGreaterThanOrEqual(minimum);
    await expect.poll(() => plot.evaluate(el => Math.abs(el.querySelector('canvas, svg').getBoundingClientRect().height
      - el.clientHeight))).toBeLessThan(2);
    await main.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => card.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(400);
  });
}

// Measure between the surrounding controls, not relative to a wrapper that
// may itself be stuck at the top of a much taller card.
for (const [name, query, plot, above, below, ceiling] of [
  ['PCA', 'dataset=ad-nc-species&chart=pca', '.chart-viewport--ordination',
    '.abundance-head', '.chart-frame__audit', 780],
  ['KO overview', 'dataset=ad-nc-ko-abundance&chart=ditingOverview', '.research-chart-surface',
    '.diting-plot__header', '.diting-focused-summary', 680],
  ['association dots', 'domain=joint&jointView=association-dots', '.joint-rank-surface__layout',
    '.joint-rank-surface .chart-zoom-toolbar-row', '.workspace-sheet__footer', 600],
  ['correlation comparison', 'domain=joint&jointView=association-slope', '.joint-correlation-overview',
    '.joint-correlation-comparison__toolbar', '.workspace-sheet__footer', 800],
  ['MAG heatmap', 'domain=mag', '.mag-chart:has(> .heatmap-surface)',
    '.mag-heatmap-navigation', '.mag-heatmap-footer', 500],
]) {
  test(`${name} balances spare space without exceeding its plot height`, async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1304 });
    await page.goto(`/analysis/abundance?${query}`);
    if (name === 'MAG heatmap') await page.locator('button.nav-item').filter({ hasText: '样本丰度热图' }).click();
    const card = page.locator('.main-content .chart-frame--sectioned').first();
    await expect(card.locator(plot)).toBeVisible();
    await expect(card.locator(below)).toBeVisible();
    for (const height of [1304, 1680]) {
      await page.setViewportSize({ width: 2560, height });
      await expect.poll(() => card.evaluate((el, [plot, above, below]) => {
        const rect = selector => el.querySelector(selector).getBoundingClientRect();
        const { top, bottom } = rect(plot);
        return Math.abs((top - rect(above).bottom) - (rect(below).top - bottom));
      }, [plot, above, below])).toBeLessThan(16);
      expect(await card.locator(plot).evaluate(el => el.clientHeight)).toBeLessThanOrEqual(ceiling);
      if (name === 'correlation comparison') {
        expect(await card.locator(above).first().evaluate(el => el.clientHeight)).toBeLessThan(60);
      }
    }
  });
}

test('short MAG heatmaps stay compact on a wide display', async ({ page }) => {
  await page.route(/\/api\/mag\/heatmap(?:\?|$)/, route => route.fulfill({ json: compactHeatmap }));
  await page.setViewportSize({ width: 2560, height: 1304 });
  await page.goto('/analysis/abundance?domain=mag');
  await page.locator('button.nav-item').filter({ hasText: '样本丰度热图' }).click();
  const viewport = page.locator('.mag-chart .zoomable-chart__viewport');
  await expect(viewport).toBeVisible();
  await expect.poll(() => viewport.evaluate(el => el.clientHeight)).toBe(420);
});

for (const [domain, query, action] of [
  ['MAG', 'domain=mag', 'MAG 结果列表'],
  ['joint', 'domain=joint&jointView=association-dots', '关联指标与样本口径'],
]) {
  test(`${domain} keeps the action row at the card bottom across pool and viewport changes`, async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1304 });
    await page.goto(`/analysis/abundance?${query}`);
    const card = page.locator('.workspace-sheet');
    const footer = card.locator('.chart-frame__audit').filter({ hasText: action });
    const checkFooter = async () => {
      await expect(footer).toBeVisible();
      await expect.poll(() => footer.evaluate(el => {
        const sheet = el.closest('.workspace-sheet');
        const main = sheet.querySelector('.workspace-sheet__main');
        const bottom = sheet.getBoundingClientRect().bottom - parseFloat(getComputedStyle(sheet).borderBottomWidth)
          - parseFloat(getComputedStyle(main).paddingBottom);
        return Math.abs(bottom - el.getBoundingClientRect().bottom);
      })).toBeLessThan(2);
    };
    await checkFooter();
    await card.getByRole('button', { name: '展开对象池' }).click();
    await checkFooter();
    await card.getByRole('button', { name: '收起对象池' }).click();
    for (const width of [820, 390]) {
      await page.setViewportSize({ width, height: 760 });
      await checkFooter();
      await footer.scrollIntoViewIfNeeded();
      await expect(footer).toBeInViewport();
      expect(await footer.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
    }
  });
}

test('complete results hand scrolling to the dialog and keep the chart still', async ({ page }) => {
  const items = Array.from({ length: 300 }, (_, i) => ({ sampleCode: 'S' + i, featureId: i, abundance: 1 }));
  await page.route('**/artifacts/*/results?*', route => route.fulfill({ json: {
    columns: ['sampleCode', 'featureId', 'abundance'], items, total: items.length,
    datasetRevision: 'scroll-fixture', abundanceScale: 'percent', normalization: 'none',
  } }));
  await page.goto(url('species'));
  await expect(page.locator('.grouped-bar-native-chart')).toBeVisible();
  const trigger = page.getByRole('button', { name: '完整结果与下载' });
  await trigger.click();
  const chart = page.locator('.main-content');
  const before = await scrollTop(chart);
  const table = page.getByRole('region', { name: '完整分析结果', exact: true });
  const main = page.locator('.result-dialog__body');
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
  await page.getByRole('button', { name: '关闭面板' }).click();
  await expect(trigger).toBeFocused();
  expect(await scrollTop(chart)).toBe(before);
});

test('only the overview zooms and its full frame is a hard lower bound', async ({ page }) => {
  await page.goto(url('species'));
  const host = page.locator('.zoomable-chart__viewport').first();
  await host.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await host.getByRole('button', { name: '展开全局预览' }).click();
  const map = host.locator('.chart-minimap svg');
  const scale = async () => Number(await host.getAttribute('data-scale'));
  const full = await scale();
  const main = page.locator('.main-content');
  await map.hover();
  const start = await scrollTop(main);
  await page.mouse.wheel(0, -160);
  await expect.poll(scale).toBeGreaterThan(full);
  await page.mouse.wheel(0, 300);
  await expect.poll(scale).toBeCloseTo(full, 5);
  await page.mouse.wheel(0, 300);
  await expect(host.getByTestId('minimap-view')).toHaveAttribute('width', '174');
  expect(await scale()).toBeCloseTo(full, 5);
  expect(await scrollTop(main)).toBe(start);
});

test('applies separate limits to columns, lines and horizontal groups on a tall display', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1600 });
  // The four-item UI fixture hits the minimum. Supply enough categories to exercise the upper limit.
  await page.route('**/projections/abundance', async route => {
    const response = await route.fetch();
    const body = await response.json();
    const items = Array.from({ length: 30 }, (_, index) => ({
      ...body.items[index % body.items.length], featureId: String(index + 1),
      feature: 'Layout_' + index, fullName: 'Layout_' + index, rank: index + 1,
    }));
    await route.fulfill({ response, json: { ...body, items } });
  });
  await page.goto(url('species'));
  await expect(page.locator('.grouped-bar-native-surface')).toHaveAttribute('data-total-items', '30');
  const plot = page.locator('.grouped-bar-native-chart');
  await expect(plot.locator('canvas').first()).toBeVisible();
  const height = () => plot.evaluate(el => el.clientHeight);
  await expect.poll(height).toBe(820);
  await page.getByRole('button', { name: /折线图/ }).first().click();
  await expect.poll(height).toBe(680);
  await page.getByRole('button', { name: /柱状图/ }).first().click();
  await expect.poll(height).toBe(820);
  const swap = page.getByRole('button', { name: '交换横纵轴', exact: true });
  if (!await swap.isVisible()) await page.getByRole('button', { name: '图形样式', exact: true }).click();
  await swap.click();
  await expect.poll(height).toBe(860);
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect.poll(height).toBeLessThan(600);
});

test('DiTing facets fill the measured surface from the first paint through column changes', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1304 });
  await page.goto('/analysis/abundance?dataset=ad-nc-ko-abundance&chart=ditingDistribution');
  const host = page.locator('.research-chart-facet-surface [_echarts_instance_]');
  await expect(host.locator('svg').first()).toBeVisible();
  for (const width of [2560, 390, 1366]) {
    await page.setViewportSize({ width, height: 1304 });
    await expect.poll(() => host.evaluate(el => {
      const svg = el.querySelector('svg');
      return Math.max(Math.abs(el.clientWidth - svg.clientWidth), Math.abs(el.clientHeight - svg.clientHeight));
    })).toBeLessThan(2);
  }
});

test('limits the ordination plot separately from the outer card', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1600 });
  await page.goto(url('pcoa'));
  const plot = page.locator('.ordination-chart__surface');
  await expect(plot.locator('canvas').first()).toBeVisible();
  await expect.poll(() => plot.evaluate(el => el.clientHeight)).toBe(780);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => plot.evaluate(el => el.clientHeight)).toBeLessThan(600);
  await expect.poll(() => page.locator('.main-content').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
});

for (const [kind, selector] of [['species', '.grouped-bar-native-chart'], ['pcoa', '.ordination-chart__surface']]) {
  test(`${kind} leaves wheel gestures to page scrolling over the plot`, async ({ page }) => {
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
    await page.mouse.wheel(0, 100);
    await page.keyboard.up('Alt');
    await expect.poll(() => scrollTop(main)).toBeGreaterThan(scrolled);
    await expect(zoom).toHaveValue(scale);
  });
}
