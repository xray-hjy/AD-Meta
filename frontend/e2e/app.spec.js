import { downloadImage, openImageExport } from './chartExports';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { HOME_MOTION } from '../src/pages/home/motion/motionConfig.js';

const SPECIES_DATASET = 'ad-nc-species';
const KO_DATASET = 'ad-nc-ko-abundance';

test('species abundance export stays accessible when the viewport narrows', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species`);
  const panel = await openImageExport(page, '导出图像');
  await page.setViewportSize({ width: 390, height: 740 });
  await expect(panel.getByRole('button', { name: /^PNG / })).toBeInViewport();
  await panel.getByRole('button', { name: /^PNG / }).click();
  await panel.getByRole('combobox', { name: '导出尺寸' }).click();
  await page.getByRole('option', { name: '自定义尺寸', exact: true }).click();
  await panel.getByRole('spinbutton', { name: '宽度（px）' }).fill('860');
  await panel.getByRole('spinbutton', { name: '高度（px）' }).fill('550');
  const event = page.waitForEvent('download');
  await panel.getByRole('button', { name: '下载 PNG 图像', exact: true }).click();
  expect((await event).suggestedFilename()).toMatch(/\.png$/);
});

// Accessibility checks inspect settled content, rather than a translucent frame
// in the scroll/intro animation. Motion-specific cases opt back in below.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('species abundance applies an object outside Top N and restores ranked display', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species&topN=1`);
  const rankedTitle = page.getByRole('heading', { name: 'Top N 物种丰度对比', level: 2 });
  await expect(rankedTitle).toBeVisible();
  const workspace = page.getByRole('complementary', { name: '研究对象工作区' });
  const rankedChart = workspace.getByText(/对象池 \d+ 个 · 当前图表 1 个/);
  await expect(rankedChart).toBeVisible();

  await page.getByRole('button', { name: '查找物种', exact: true }).click();
  const lookup = page.getByRole('dialog', { name: '查找物种', exact: true });
  await lookup.getByRole('combobox', { name: '展示状态', exact: true }).click();
  await page.getByRole('option', { name: '未展示', exact: true }).click();
  const row = lookup.getByRole('listitem').first();
  await expect(row.getByText('未展示', { exact: true })).toBeVisible();
  const name = await row.locator('strong').innerText();
  await row.getByRole('button', { name: `快捷加入对象池 ${name}` }).click();
  await lookup.getByRole('button', { name: '关闭物种查询' }).click();
  await expect(rankedChart).toBeVisible();

  const selectedProjection = page.waitForResponse(response => response.ok()
    && response.url().endsWith('/projections/abundance')
    && response.request().postDataJSON().selection?.mode === 'explicit');
  await page.getByRole('button', { name: '应用选择', exact: true }).click();
  const projection = await (await selectedProjection).json();
  expect(projection.items).toHaveLength(2);
  expect(projection.items.some(item => item.feature === name || item.feature.endsWith(`s__${name}`))).toBe(true);
  await expect(page.getByRole('heading', { name: '自选物种丰度对比', level: 2 })).toBeVisible();
  await expect(workspace.getByText(/对象池 \d+ 个 · 当前图表 2 个/)).toBeVisible();

  await page.getByRole('button', { name: 'Top N 物种', exact: true }).click();
  const topN = page.getByRole('dialog', { name: '物种显示数量' });
  await topN.getByRole('textbox', { name: '自定义 Top N 物种' }).fill('1');
  await topN.getByRole('button', { name: '应用', exact: true }).click();
  await expect(rankedTitle).toBeVisible();
  await expect(rankedChart).toBeVisible();
  await expect(workspace.getByRole('listitem').filter({ hasText: name })).toBeVisible();
});

test('ranked browsing synchronizes toolbar and research panel and preserves global ranks', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species&topN=1`);
  const toolbar = page.getByRole('button', { name: 'Top N 物种', exact: true });
  const sidebar = page.getByRole('button', { name: '对象面板 Top N 物种', exact: true });
  await expect(sidebar).toHaveText(/Top 1/);
  await toolbar.click();
  const settings = page.getByRole('dialog', { name: '物种显示数量' });
  await settings.getByRole('button', { name: '全部匹配' }).click();
  await settings.getByRole('button', { name: '应用', exact: true }).click();
  await expect(sidebar).toHaveText(/全部匹配/);
  await expect(page.getByText(/全部匹配 · 当前显示第 1–\d+ 项/)).toBeVisible();

  await page.getByRole('button', { name: '查找物种', exact: true }).click();
  const lookup = page.getByRole('dialog', { name: '查找物种', exact: true });
  const ranked = lookup.getByRole('listitem').filter({ has: page.getByText('Top 2', { exact: true }) });
  await expect(ranked).toBeVisible();
  const name = await ranked.locator('strong').innerText();
  const search = page.waitForResponse(response => response.ok() && response.url().endsWith('/features/query')
    && response.request().postDataJSON()?.query === name);
  await lookup.getByRole('searchbox', { name: '搜索物种' }).fill(name);
  const results = await (await search).json();
  expect(results.items[0]).toMatchObject({ shortName: name, rank: 2 });
  await expect(ranked).toBeVisible();
  await lookup.getByRole('button', { name: '关闭物种查询' }).click();

  await sidebar.click();
  await settings.getByRole('button', { name: 'Top N', exact: true }).click();
  await settings.getByRole('textbox', { name: '自定义 Top N 物种' }).fill('1');
  await settings.getByRole('button', { name: '应用', exact: true }).click();
  await expect(toolbar).toHaveText(/Top 1/);
  await expect(page.getByRole('heading', { name: 'Top N 物种丰度对比', level: 2 })).toBeVisible();
});

async function expectNoBlockingAccessibilityViolations(page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  const blocking = results.violations.filter(({ impact }) =>
    impact === 'moderate' || impact === 'serious' || impact === 'critical'
  );
  expect(blocking.map(({ id, impact, nodes }) => ({
    id,
    impact,
    nodes: nodes.map(node => ({
      target: node.target,
      data: node.any.find(check => check.data)?.data ?? null,
    })),
  }))).toEqual([]);
}

test('home page opens the analysis workspace and passes the accessibility gate', async ({ page }) => {
  const runtimeErrors = [];
  page.on('pageerror', error => runtimeErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') runtimeErrors.push(message.text()); });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /从菌群组成，\s*追溯到功能证据。/, level: 1 })).toBeVisible();
  await expectNoBlockingAccessibilityViolations(page);
  await page.screenshot({ path: test.info().outputPath('home-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoBlockingAccessibilityViolations(page);
  await page.locator('#home-function').scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('home-function-mobile.png') });

  await page.getByRole('link', { name: '进入工作区', exact: true }).click();
  await expect(page).toHaveURL(/\/analysis\/abundance/);
  await expect(page.getByRole('heading', { name: /Top N (物种|KO)丰度对比/, level: 2 })).toBeVisible();
  await expectNoBlockingAccessibilityViolations(page);
  expect(runtimeErrors).toEqual([]);
});

test('skipping the intro preserves the slow hero background cycle', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const home = page.locator('.admeta-home');
  await expect(home).toHaveAttribute('data-intro', 'full');
  const tracks = page.locator('.hero-chart-backdrop__track');
  const durations = () => tracks.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationDuration));
  const before = await durations();
  expect(before).toHaveLength(6);
  // Guard against the former 1ms intro override without fixing the design speed.
  expect(before.every(duration => parseFloat(duration) >= 10)).toBe(true);
  await page.getByRole('button', { name: '重播微脑智库 Logo 拼装动画' }).click();
  await expect(home).toHaveAttribute('data-intro-skipped', 'true');
  await expect.poll(durations).toEqual(before);
});

test('home sections settle at reading stops without interrupting gallery browsing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.locator('.admeta-home')).toHaveAttribute('data-intro', 'full');
  await page.getByRole('button', { name: '重播微脑智库 Logo 拼装动画' }).click();
  await expect(page.locator('[data-home-section]')).toHaveCount(3);
  const firstStop = await page.evaluate(hold => {
    const pageElement = document.querySelector('.admeta-home');
    const track = pageElement.querySelector('.chapter-track');
    return track.getBoundingClientRect().top + scrollY - parseFloat(pageElement.style.getPropertyValue('--stage-top')) + hold;
  }, HOME_MOTION.chapterHold);
  await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), firstStop - 180);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(firstStop, 0);
  await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), firstStop + 1300);
  // Wait beyond the settle and animation windows to detect unsolicited snapping.
  await page.waitForTimeout(HOME_MOTION.snap.idleDelay + HOME_MOTION.snap.duration + 150);
  expect(await page.evaluate(() => scrollY)).toBeCloseTo(firstStop + 1300, 0);
  const before = await page.locator('.slide-count').textContent();
  await page.mouse.move(700, 450); await page.mouse.wheel(0, 120);
  await expect(page.locator('.slide-count')).not.toHaveText(before);
  await page.getByRole('link', { name: '数据与方法', exact: true }).click();
  await expect(page.locator('[data-home-section="foundation"]')).toHaveAttribute('data-home-active', 'true');
  await expect(page.getByRole('link', { name: '查看 MAG 结果' })).toBeVisible();
});

test('deep links restore all taxonomy modes and dataset switching', async ({ page }) => {
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=sunburst`);
  await expect(page.getByRole('heading', { name: '分类层级旭日图', level: 2 })).toBeVisible();

  const modes = [
    ['矩形树图', 'treemap', '分类层级矩形树图'],
    ['桑基图', 'sankey', '分类层级桑基图'],
    ['放射树图', 'radialtree', '分类层级放射树图'],
    ['旭日图', 'sunburst', '分类层级旭日图'],
  ];
  for (const [label, chart, title] of modes) {
    await page.getByRole('button', { name: new RegExp(`^${label}`) }).click();
    await expect(page).toHaveURL(new RegExp(`chart=${chart}`));
    await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();
    await expect(page.locator('.taxonomy-chart-surface')).toBeVisible();
  }

  await page.getByRole('button', { name: '群落功能 切换数据域' }).click();
  await expect(page).toHaveURL(new RegExp(`dataset=${KO_DATASET}.*chart=species`));
  await expect(page.getByRole('heading', { name: /Top N KO丰度对比/, level: 2 })).toBeVisible();
  await expectNoBlockingAccessibilityViolations(page);
});

test('heatmap reports the current result and supports interaction when candidates exist', async ({ page }) => {
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=heatmap`);
  await expect(page.getByRole('heading', { name: '差异丰度热图', level: 2 })).toBeVisible();
  await expectNoBlockingAccessibilityViolations(page);

  const firstCanvas = page.getByRole('img', { name: 'AD 组丰度热图' });
  const emptyState = page.getByText('本次统计筛选为零候选，丰度数据仍可查看');
  await expect(firstCanvas.or(emptyState).first()).toBeVisible();
  if (await emptyState.isVisible()) {
    await expect(page.getByText(/不等于不存在生物学差异/)).toBeVisible();
    await page.getByRole('button', { name: '查看探索性丰度热图', exact: true }).click();
    await expect(page.getByText('探索性丰度热图 · 不代表显著差异')).toBeVisible();
    await expect(firstCanvas).toBeVisible();
  }
  await firstCanvas.hover();
  const tooltip = page.locator('[data-chart-tooltip][style*="opacity: 1"]');
  await expect(tooltip).toContainText('样本:');
  await expect(tooltip).toContainText('log10(存储丰度 + 1)');

  const firstHeatmap = page.getByRole('button', { name: /^AD 组丰度热图，按回车放大/ });
  await firstHeatmap.press('Enter');
  await expect(page.getByRole('dialog', { name: /AD 组丰度热图 放大预览/ })).toBeVisible();
  const lightboxViewport = page.getByTestId('heatmap-lightbox-viewport');
  const viewportBox = await lightboxViewport.boundingBox();
  await page.mouse.move(
    viewportBox.x + viewportBox.width / 2,
    viewportBox.y + viewportBox.height / 2
  );
  await page.mouse.wheel(0, -100);
  await expect(page.getByLabel('当前缩放比例')).toHaveText('120%');
  await page.getByRole('button', { name: '关闭' }).click();

  const downloadPromise = downloadImage(page, '导出AD 组丰度热图', 'PNG', page);
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^heatmap_AD-abundance_.*\.png$/);
});

test('expanded abundance tables and filters stay inside the chart frame', async ({ page }) => {
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species`);
  const audit = page.locator('details.projection-audit');
  await audit.locator('summary').click();
  await expect(audit.locator('.projection-audit__filter-form')).toBeVisible();
  await expect(audit.locator('.data-query-table__bar').first()).toBeVisible();
  for (const width of [1440, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await expect.poll(() => audit.evaluate(element => {
      const frame = element.closest('.chart-frame');
      const controls = element.querySelectorAll('.projection-audit__toolbar, .data-query-table__bar, .data-query-table__handles');
      return [frame, element, ...controls].every(node => node.scrollWidth <= node.clientWidth + 1);
    })).toBe(true);
  }
});

test('chart data and projection audit details stack without overlap', async ({ page }) => {
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=pcoa`);
  await expect(page.getByRole('heading', { name: 'β多样性 PCoA', level: 2 })).toBeVisible();

  const resources = page.getByRole('region', { name: '排序分析解释资源' });
  const resourceTable = resources.locator('details').first();
  const projectionAudit = page.locator('details.projection-audit');
  await resourceTable.locator('summary').click();
  await projectionAudit.locator('summary').click();
  await expect(resourceTable).toHaveAttribute('open', '');
  await expect(projectionAudit).toHaveAttribute('open', '');
  await expectNoBlockingAccessibilityViolations(page);

  const tableBox = await resources.boundingBox();
  const auditBox = await projectionAudit.boundingBox();
  expect(tableBox).not.toBeNull();
  expect(auditBox).not.toBeNull();
  expect(tableBox.y + tableBox.height).toBeLessThanOrEqual(auditBox.y);
});

test('mobile navigation provides a direct jump to the current result', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species`);
  const jump = page.getByRole('link', { name: '跳到当前分析结果' });
  await expect(jump).toBeVisible();
  await jump.click();
  await expect(page).toHaveURL(/#analysis-results$/);
  await expect(page.locator('main#analysis-results')).toBeInViewport();
  await expectNoBlockingAccessibilityViolations(page);
});
