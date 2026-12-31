import { expect, test } from '@playwright/test';
import { installWorkspaceFixtures } from './workspaceFixtures.js';

test.beforeEach(installWorkspaceFixtures);

test.use({ hasTouch: true, reducedMotion: 'reduce' });

test('phylum sample controls only take a column when expanded', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/analysis/abundance?dataset=ad-nc-species&chart=phylum');
  await page.getByRole('button', { name: '筛选与合并明细' }).click();
  const layout = page.locator('.composition-audit-columns');
  const samples = layout.locator('.projection-samples');
  const detail = layout.locator('.composition-audit-detail');
  await expect(detail).toBeVisible();
  const offset = () => layout.evaluate(el => el.lastElementChild.offsetWidth - el.clientWidth);
  await expect.poll(offset).toBe(0);
  await samples.locator('summary').click();
  await expect.poll(offset).toBeLessThan(-250);
  for (const width of [820, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(offset).toBe(0);
    const search = await samples.getByRole('searchbox').boundingBox();
    const group = await samples.getByRole('combobox').boundingBox();
    expect(Math.abs(search.y - group.y)).toBeLessThan(1);
    expect(group.height).toBe(search.height);
    expect(search.x + search.width).toBeLessThan(group.x);
  }
});

test('joint pool exposes the first row and draft actions on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/analysis/abundance?domain=joint&jointView=association-heatmap');
  await page.getByRole('button', { name: '展开对象池' }).click();
  const pool = page.locator('.pool-flyout[data-open=true]');
  const row = pool.getByRole('list', { name: '对象池列表' }).getByRole('listitem').first();
  await expect(row).toBeInViewport({ ratio: 0.99 });
  await row.getByRole('checkbox').first().uncheck();
  const undo = pool.getByRole('button', { name: '撤销未应用修改' });
  await undo.scrollIntoViewIfNeeded();
  await expect(pool.getByRole('button', { name: '应用选择', exact: true })).toBeInViewport({ ratio: 0.99 });
  await undo.click();
  await expect(undo).toBeDisabled();
});

test('short tables end at their last row, including when followed by a note', async ({ page }) => {
  for (const [view, name] of [['cohorts', '矩阵配对明细'], ['batch', '批次关联数据']]) {
    await page.goto(`/analysis/abundance?domain=joint&jointView=${view}`);
    await page.getByRole('button', { name, exact: true }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.locator('tbody tr').first()).toBeVisible();
    for (const width of [320, 820, 1920]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 1080 });
      await expect.poll(() => dialog.evaluate(el => {
        const body = el.querySelector('.result-dialog__body');
        const viewport = body.querySelector('.data-table-viewport');
        return Math.max(body.scrollWidth - body.clientWidth,
          viewport.clientHeight - viewport.querySelector('table').offsetHeight);
      })).toBeLessThan(3);
      await expect(dialog.getByRole('button', { name: '关闭面板' })).toBeInViewport();
    }
  }
});

test('long results keep paging local to the dialog on phones and short landscape screens', async ({ page }) => {
  const items = Array.from({ length: 300 }, (_, i) => ({
    sampleCode: 'S' + i, featureId: i, fullTaxonomy: 'taxonomy_'.repeat(20), abundance: 1,
  }));
  await page.route('**/artifacts/*/results?*', route => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    return route.fulfill({ json: {
      columns: ['sampleCode', 'featureId', 'fullTaxonomy', 'abundance'],
      items: offset === 9000 ? items.slice(0, 2) : items, total: 9002,
      datasetRevision: 'layout-fixture', abundanceScale: 'percent', normalization: 'none',
    } });
  });
  await page.goto('/analysis/abundance?dataset=ad-nc-species&chart=species');
  await page.getByRole('button', { name: '完整结果与下载' }).click();
  const body = page.locator('dialog[open] .result-dialog__body');
  const table = body.locator('.data-table-viewport');
  await expect(table).toBeVisible();
  for (const [width, height] of [[320, 568], [390, 844], [520, 360], [820, 1080], [1024, 1024]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => table.evaluate(el => el.offsetHeight)).toBeLessThan(height - 120);
    const previous = await body.getByRole('button', { name: '上一页' }).boundingBox();
    const next = await body.getByRole('button', { name: '下一页' }).boundingBox();
    expect(Math.abs(previous.y - next.y)).toBeLessThan(1);
    await body.getByRole('button', { name: '选择页码' }).first().click();
    const picker = body.getByRole('dialog', { name: '选择页码' });
    await expect(picker).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => body.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(picker).toBeHidden();
    await expect(body).toBeVisible();
  }
  await body.getByRole('button', { name: '选择页码' }).first().click();
  await body.getByLabel('跳至页码').fill('31');
  await body.getByRole('button', { name: '跳转', exact: true }).click();
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(body.locator('.data-query-table__resize')).toBeHidden();
  await expect(body.getByRole('button', { name: '上一页' })).toBeEnabled();
});
