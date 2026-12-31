import { expect, test } from '@playwright/test';
import { installWorkspaceFixtures } from './workspaceFixtures.js';

test.beforeEach(installWorkspaceFixtures);

const species = '/analysis/abundance?dataset=ad-nc-species&chart=species';
const openSearch = async page => {
  await page.keyboard.press('Control+k');
  const search = page.getByRole('combobox', { name: '搜索分析页面' });
  await expect(search).toBeFocused();
  return search;
};

test('jump uses the current workspace navigation and browser history across modules', async ({ page }) => {
  await page.goto(species);
  await expect(page.locator('.abundance-head')).toBeVisible();
  const search = await openSearch(page);
  await search.fill('不存在的图表');
  await expect(page.getByText(/没有匹配的页面/)).toBeVisible();
  await search.fill('热图');
  await search.press('ArrowDown');
  await expect(page.locator('.workspace-jump [aria-selected=true]')).toBeInViewport();
  await search.press('Escape');
  await expect(search).toBeHidden();
  for (const [term, selector, param] of [
    ['MAG 功能注释', '.mag-functional-settings', 'magView=function'],
    ['矩阵热图', '.app--joint .abundance-head', 'jointView=association-heatmap'],
    ['高丰度 KO', '.app--function .abundance-head', 'chart=koContribution'],
    ['旭日图', '.app--species .abundance-head', 'chart=sunburst'],
  ]) {
    await openSearch(page);
    await search.fill(term);
    await search.press('Enter');
    await expect(page).toHaveURL(new RegExp(param));
    await expect(page.locator(selector).first()).toBeVisible();
  }
  await expect(page.locator('.nav-item--child[aria-current=page]')).toContainText('旭日图');
  await page.goBack();
  await expect(page.locator('.app--function .nav-item[aria-current=page]')).toContainText('高丰度 KO');
});

test('touch navigation closes on selection, keeps the menu in view and respects non-navigation dialogs', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(species);
  const toggle = page.locator('.sidebar-toggle');
  await toggle.click();
  const main = page.locator('#analysis-results');
  await page.locator('.nav-item').filter({ hasText: '门级组成' }).click();
  await expect(page).toHaveURL(/chart=phylum/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(main).toBeInViewport();
  await page.getByRole('button', { name: '更多工作区操作' }).click();
  await expect(page.getByRole('link', { name: '外部队列参考' })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '筛选与合并明细' }).click();
  await page.keyboard.press('Control+k');
  await expect(page.locator('.workspace-jump')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '快速跳转' }).click();
  await page.getByRole('button', { name: 'MAG', exact: true }).click();
  const search = page.getByRole('combobox', { name: '搜索分析页面' });
  await search.fill('不存在的图表');
  await page.getByRole('button', { name: '清空搜索' }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await expect(page.locator('.workspace-jump [data-domain=mag]').first()).toBeVisible();
  await expect(page.locator('.workspace-jump [role=option]:not([data-domain=mag])')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '快速跳转' })).toBeFocused();
});

test('landscape tools fit below navigation and closing styles keeps chart actions accessible', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/analysis/abundance?dataset=ad-nc-species&chart=pca');
  const header = page.locator('.app-topbar');
  await expect(header).toBeVisible();
  const bar = await header.boundingBox();
  expect(bar.height).toBeLessThanOrEqual(60);
  const more = page.getByRole('button', { name: '更多工作区操作' });
  const jump = page.locator('.mobile-result-jump');
  const moreBox = await more.boundingBox();
  expect(moreBox.x + moreBox.width).toBeLessThan((await jump.boundingBox()).x);
  await more.click();
  await expect(page.getByRole('link', { name: '外部队列参考' })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '图表工具' }).click();
  await page.getByRole('button', { name: '更多设置' }).first().click();
  const panel = page.locator('.chart-style-toolbar__panel');
  await expect(panel).toBeInViewport({ ratio: 0.99 });
  expect((await panel.boundingBox()).y).toBeGreaterThanOrEqual(bar.y + bar.height);
  await expect.poll(() => panel.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + 16));
  })).toBe(true);
  await page.keyboard.press('Escape');
  await page.locator('.abundance-head__style-toggle').click();
  await expect(page.locator('.ordination-header-controls')).toBeHidden();
  await expect(page.getByRole('button', { name: '全屏', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '导出与复现' })).toBeVisible();
});

test('sidebar animation only changes the chart container width once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(species);
  await expect(page.locator('.abundance-head')).toBeVisible();
  const main = page.locator('#analysis-results');
  const changes = await main.evaluateHandle(el => {
    const widths = new Set([el.clientWidth]);
    const observer = new ResizeObserver(() => widths.add(el.clientWidth));
    observer.observe(el);
    return { widths, observer };
  });
  await page.locator('.sidebar-toggle').click();
  await expect(page.locator('.sidebar-region__content')).toBeHidden();
  expect(await changes.evaluate(({ widths, observer }) => {
    observer.disconnect();
    return widths.size;
  })).toBe(2);
  await changes.dispose();
});

test('MAG function toolbar keeps controls centred and advanced fields inside the form', async ({ page }) => {
  await page.goto('/analysis/abundance?domain=mag&magView=function');
  const form = page.locator('.mag-functional-settings');
  await expect(form).toBeVisible();
  for (const width of [2560, 1440, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 950 });
    await expect.poll(() => form.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    if (width === 2560) {
      const centres = await form.locator('button:visible, input:visible, summary:visible, [role=status]:visible').evaluateAll(nodes =>
        nodes.map(node => node.getBoundingClientRect()).filter(r => r.width > 5).map(r => r.top + r.height / 2));
      expect(Math.max(...centres) - Math.min(...centres)).toBeLessThan(1);
    }
    const advanced = form.locator('details > summary');
    await advanced.click();
    const fields = form.locator('.mag-heatmap-settings__advanced');
    await expect(fields).toBeVisible();
    const bounds = await form.boundingBox();
    const open = await fields.boundingBox();
    expect(Math.abs(open.x - bounds.x)).toBeLessThan(2);
    expect(open.width).toBeGreaterThan(bounds.width - 3);
    await advanced.click();
  }
});
