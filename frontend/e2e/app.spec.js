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

test('hover preview stays open across the gap and a click pins it without resizing the plot', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1304 });
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species`);
  const dock = page.locator('.chart-navigation-dock');
  const orb = dock.locator('.chart-navigation-orb');
  const panel = dock.locator('.chart-navigation-content');
  const pin = dock.getByRole('button', { name: '固定全局预览', exact: true });
  const plot = () => page.locator('.grouped-bar-native-surface clipPath rect').evaluate(rect =>
    ['x', 'y', 'width', 'height'].map(key => rect.getAttribute(key)));
  await expect(orb).toBeVisible();
  const initial = await plot();
  await orb.hover();
  await expect(panel).toBeVisible();
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await panel.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
  const start = await orb.boundingBox();
  const end = await panel.boundingBox();
  expect(start.y - end.y - end.height).toBeGreaterThan(200);
  // Traversing the empty gap takes longer than the ordinary leave delay.
  const x = start.x + start.width - 20, y = start.y + start.height / 2;
  for (let step = 1; step <= 12; step++) {
    await page.mouse.move(x + (end.x + end.width / 2 - x) * step / 12, y + (end.y + end.height / 2 - y) * step / 12);
    await page.waitForTimeout(45);
  }
  await expect(panel).toHaveAttribute('aria-hidden', 'false');
  expect(await plot()).toEqual(initial);
  await page.mouse.move(20, 20);
  await expect(panel).toBeHidden();

  await orb.hover();
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await orb.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(20, 20);
  await page.waitForTimeout(400);
  await expect(panel).toBeVisible();
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await page.mouse.move(20, 20);
  await expect(panel).toBeHidden();
  expect(await plot()).toEqual(initial);
});

test('chart styles open below the right edge of the actions when the header wraps', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1600, height: 865 });
  await page.goto('/analysis/abundance?dataset=ad-nc-species&chart=species&rankedMode=all');
  const toolbar = page.locator('.abundance-head__style .chart-style-toolbar');
  const actions = page.locator('.abundance-head__tools');
  const toggle = actions.getByRole('button', { name: '图形样式', exact: true });
  await expect(toolbar).toBeVisible();
  const checkMoreSettings = async () => {
    const more = toolbar.getByRole('button', { name: '更多设置', exact: true });
    const panel = toolbar.locator('.chart-style-toolbar__panel');
    const bounds = () => Promise.all([toolbar.boundingBox(), more.boundingBox()]);
    const before = await bounds();
    await more.click();
    await expect(panel).toBeVisible();
    expect(await bounds()).toEqual(before);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    expect(await bounds()).toEqual(before);
  };
  const checkPlacement = async () => {
    const bar = await toolbar.boundingBox();
    const row = await actions.boundingBox();
    expect(bar.y).toBeGreaterThanOrEqual(row.y + row.height);
    expect(Math.abs(bar.x + bar.width - row.x - row.width)).toBeLessThan(1);
  };
  await checkPlacement();
  await checkMoreSettings();
  const palette = toolbar.locator('.chart-palette-select__trigger');
  const bounds = async () => Promise.all([toolbar.boundingBox(), palette.boundingBox()]);
  const initial = await bounds();
  await palette.click();
  await page.getByRole('option', { name: '石板灰 / 胭脂粉', exact: true }).click();
  await expect(palette).toContainText('石板灰');
  expect(await bounds()).toEqual(initial);
  await toggle.click();
  await expect(toolbar).toBeHidden();
  await toggle.click();
  await checkPlacement();
  await page.setViewportSize({ width: 2560, height: 1304 });
  await expect(async () => {
    const bar = await toolbar.boundingBox();
    const row = await actions.boundingBox();
    expect(bar.x + bar.width).toBeLessThanOrEqual(row.x);
    expect(bar.y + bar.height).toBeGreaterThan(row.y);
  }).toPass({ timeout: 5000 });
  await checkMoreSettings();
});

test('floating overview preserves space, active range, and orientation on desktop and mobile', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1304 });
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species`);
  const chart = page.locator('.grouped-bar-native-surface');
  const dock = page.locator('.chart-navigation-dock');
  const map = dock.locator('.chart-minimap svg');
  const panel = dock.locator('.chart-navigation-content');
  const range = () => chart.evaluate(el => [Number(el.dataset.rangeStart), Number(el.dataset.rangeEnd)]);
  const plot = () => chart.locator('clipPath rect').evaluate(rect => {
    const frame = rect.closest('svg').getBoundingClientRect();
    return { x: frame.x + rect.x.baseVal.value, y: frame.y + rect.y.baseVal.value,
      width: rect.width.baseVal.value, height: rect.height.baseVal.value };
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const open = () => button('展开全局预览').click();
  const close = () => button('收起全局预览').click();
  await expect(chart).toBeVisible();
  await expect(panel).toBeHidden();
  await expect(chart.locator('.chart-category-range__preview')).toHaveCount(0);
  await button('切换为折线图').click();
  // The line chart is shorter; wait for ResizeObserver to update the SVG before measuring.
  await expect.poll(() => chart.evaluate(el =>
    Number(el.querySelector('svg.grouped-bar-native-markers').getAttribute('height')) === el.clientHeight
  )).toBe(true);
  const full = await range();
  const initial = await plot();
  expect(initial.width).toBeGreaterThan((await chart.boundingBox()).width * .9);
  await expect(button('图形样式')).toHaveAttribute('aria-expanded', 'true');
  await button('图形样式').click();
  await expect(page.locator('.abundance-head__style .chart-style-toolbar')).toBeHidden();
  await button('图形样式').click();
  await expect(page.locator('.abundance-head__style .chart-style-toolbar')).toBeVisible();
  expect(await plot()).toEqual(initial);
  await open();
  await expect(map.locator('image')).toHaveCount(1);
  const overview = await panel.boundingBox();
  expect(overview.x + overview.width).toBeLessThanOrEqual(initial.x + initial.width);
  expect(overview.y + overview.height).toBeLessThan((await chart.locator('.chart-category-range').boundingBox()).y);
  expect(await plot()).toEqual(initial);
  await map.click({ position: { x: 60, y: 45 } });
  await expect.poll(async () => (await range())[1]).toBeLessThan(full[1]);
  const selected = await range();
  expect(selected[1] - selected[0]).toBeCloseTo(Math.ceil(full[1] / 2));
  await close();
  await expect(panel).toBeHidden();
  expect(await plot()).toEqual(initial);
  await open();
  expect(await range()).toEqual(selected);
  await expect(button('固定全局预览')).toHaveAttribute('aria-pressed', 'true');
  await button('交换横纵轴').click();
  await expect(chart).toHaveAttribute('data-transposed', 'false');
  await expect(dock).toHaveAttribute('data-axis', 'y');
  await expect(chart.locator('.chart-category-range')).toHaveAttribute('data-vertical', 'true');
  await expect(panel).toBeVisible();
  const swapped = await range();
  expect(swapped[0]).toBeCloseTo(selected[0]);
  expect(swapped[1]).toBeCloseTo(selected[1]);
  const bounds = await plot();
  const horizontalOverview = await panel.boundingBox();
  expect(horizontalOverview.x + horizontalOverview.width).toBeLessThan((await chart.locator('.chart-category-range').boundingBox()).x);
  const grip = await dock.locator('.chart-navigation-grip').boundingBox();
  await page.mouse.move(grip.x + 18, grip.y + 14);
  await page.mouse.down();
  await page.mouse.move(grip.x - 230, grip.y - 96, { steps: 10 });
  await page.mouse.up();
  expect((await panel.boundingBox()).x).toBeLessThan(grip.x - 150);
  expect(await plot()).toEqual(bounds);
  await button('显示全部区间').click();
  await expect.poll(range).toEqual(full);
  await button('固定全局预览').click();
  await button('图形样式').click();
  await expect(panel).toBeHidden();

  await page.setViewportSize({ width: 390, height: 844 });
  await dock.scrollIntoViewIfNeeded();
  const mobile = await plot();
  await open();
  const small = await panel.boundingBox();
  expect(small.x).toBeGreaterThanOrEqual(0);
  expect(small.x + small.width).toBeLessThanOrEqual(390);
  expect(small.height).toBeLessThan((await chart.boundingBox()).height);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  expect(await plot()).toEqual(mobile);
});

test('lookup batches span pages and only change the draft until applied', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  const items = Array.from({ length: 205 }, (_, index) => ({
    featureId: String(90000 + index), shortName: 'Item ' + index, fullName: 'Item ' + index, rank: index + 1,
  }));
  let hold = true;
  let release;
  const pause = new Promise(resolve => { release = resolve; });
  await page.route('**/features/query', async route => {
    const { query, limit, offset } = route.request().postDataJSON();
    if (limit === 200 && hold) await pause;
    const filtered = items.filter(item => item.shortName.includes(query));
    await route.fulfill({ json: { items: filtered.slice(offset, offset + limit), total: filtered.length } });
  });
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species&rankedMode=all`);
  await page.getByRole('button', { name: '查找物种', exact: true }).click();
  const lookup = page.getByRole('dialog', { name: '查找物种' });
  const bar = lookup.getByRole('group', { name: '批量选择' });
  const row = lookup.locator('.lookup-choice');
  await row.first().check();
  await row.nth(3).click({ modifiers: ['Shift'] });
  await expect(bar).toContainText('已选 4');
  await bar.getByText('全选匹配').click();
  await bar.getByText('取消读取').click();
  hold = false;
  release();
  await expect(bar).toContainText('已选 4');
  await bar.getByText('反选本页').click();
  await expect(bar).toContainText('已选 21');
  await lookup.getByRole('button', { name: '下一页', exact: true }).click();
  await expect(lookup.getByText('Item 25', { exact: true })).toBeVisible();
  await row.first().check();
  await expect(bar).toContainText('已选 22');
  await bar.getByText('反选匹配').click();
  await expect(bar).toContainText('已选 183');
  await bar.getByText('全选匹配').click();
  await expect(bar).toContainText('已选 205');
  await bar.getByText('清空勾选').click();
  await bar.getByText('全选本页').click();
  await bar.getByRole('button', { name: /加入对象池/ }).click();
  await expect(lookup).toContainText('对象池 25 个');
  await bar.getByText('全选本页').click();
  await bar.getByText('移出 25').click();
  await bar.getByText('取消', { exact: true }).click();
  await row.first().uncheck();
  await bar.getByText('移出 24').click();
  await bar.getByText('确认移出').click();
  await expect(lookup).toContainText('对象池 1 个');
  await page.keyboard.press('Escape');
  const drawer = page.getByRole('region', { name: '对象池编辑' });
  await expect(drawer.getByRole('listitem')).toHaveCount(1);
  await expect(drawer).toContainText('Item 25');
  await expect(drawer.getByRole('button', { name: '应用选择' })).toBeEnabled();
});

test('floating pool preserves chart and table bounds, drafts and lookup access', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species`);
  const anchor = page.getByRole('button', { name: '展开对象池' });
  const drawer = page.getByRole('region', { name: '对象池编辑' });
  const chart = page.locator('.grouped-bar-native-chart');
  await expect(chart).toBeVisible();
  const before = await chart.boundingBox();
  await anchor.click();
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('listitem').first()).toBeVisible();
  expect(await chart.boundingBox()).toEqual(before);
  expect((await drawer.boundingBox()).x).toBeGreaterThan(900);
  await drawer.getByRole('checkbox').first().uncheck();
  await expect(drawer.getByRole('button', { name: '应用选择' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  const tabs = page.getByRole('group', { name: '丰度展示方式' });
  await tabs.getByRole('button', { name: '数据表' }).click();
  const table = page.locator('.abundance-view table');
  await expect(table).toBeVisible();
  const original = await table.boundingBox();
  await anchor.click();
  await expect(drawer.getByRole('checkbox').first()).not.toBeChecked();
  expect(await table.boundingBox()).toEqual(original);
  await drawer.getByRole('button', { name: '添加物种' }).click();
  const lookup = page.getByRole('dialog', { name: '查找物种' });
  await expect(lookup).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lookup).toBeHidden();
  await expect(drawer).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => drawer.evaluate(el => el.getBoundingClientRect().right <= window.innerWidth
      && el.querySelector('.pool-drawer__content').scrollWidth <= el.clientWidth)).toBe(true);
  }
  await drawer.getByRole('button', { name: '关闭对象池' }).click();
  await expect(drawer).toBeHidden();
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
  await expect(page.getByRole('region', { name: '对象池编辑' }).getByRole('listitem').filter({ hasText: name })).toBeVisible();
});

test('ranked browsing synchronizes toolbar and research panel and preserves global ranks', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species&topN=1`);
  const toolbar = page.getByRole('button', { name: 'Top N 物种', exact: true });
  const sidebar = page.getByRole('button', { name: '对象面板 Top N 物种', exact: true });
  await page.getByRole('button', { name: '展开对象池', exact: true }).click();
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

test('species readout follows table selection and scope without losing chart context', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species`);
  const focus = page.getByRole('group', { name: '当前物种', exact: true });
  const plot = page.locator('.grouped-bar-native-chart');
  await expect(plot).toBeVisible();
  expect((await plot.boundingBox()).y).toBeLessThanOrEqual(320);
  const identity = await focus.locator('.abundance-focus__name').boundingBox();
  expect(identity.x - (await focus.boundingBox()).x).toBeLessThan(20);
  const tabs = focus.locator('.abundance-view__tabs');
  const highlightOffset = () => tabs.evaluate(group => {
    const highlight = group.querySelector('.sliding-highlight').getBoundingClientRect();
    const active = group.querySelector('[aria-pressed=true]').getBoundingClientRect();
    return Math.max(Math.abs(highlight.left - active.left), Math.abs(highlight.right - active.right));
  });
  await expect(tabs.locator('.sliding-highlight')).toBeVisible();
  await expect.poll(highlightOffset).toBeLessThan(1);
  await focus.hover();
  await focus.getByRole('button', { name: '下一个物种' }).click();
  const name = await focus.locator('.abundance-focus__name strong').innerText();
  await focus.getByRole('button', { name: '数据表' }).click();
  await expect(plot).toBeHidden();
  await expect.poll(highlightOffset).toBeLessThan(1);
  await expect(page.locator('tr[data-current=true]')).toContainText(name);
  await page.locator('.abundance-view__link').first().click();
  await expect(plot).toBeVisible();
  await expect.poll(highlightOffset).toBeLessThan(1);
  await expect(focus.locator('.abundance-focus__name strong')).not.toHaveText(name);
  await page.getByRole('group', { name: '分析范围', exact: true }).getByRole('button', { name: 'AD 组' }).click();
  await expect(page.getByRole('heading', { name: 'AD 组物种平均丰度' })).toBeVisible();
  await expect(focus.locator('.abundance-focus__value')).toHaveCount(1);
  const open = focus.getByRole('button', { name: '查看分布' });
  const distribution = page.waitForRequest(request => request.url().endsWith('/projections/boxplot')
    && request.postDataJSON().selection?.mode === 'explicit');
  await open.click();
  const { scope, selection } = (await distribution).postDataJSON();
  expect(scope).toMatchObject({ mode: 'group', groups: ['AD'] });
  expect(selection.featureIds).toHaveLength(1);
  const dialog = page.getByRole('dialog', { name: /箱线图大图/ });
  await expect(dialog).toContainText('当前范围 · 4 个样本');
  await expect(dialog).toContainText(`物种 ID ${selection.featureIds[0]}`);
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await page.goBack();
  await expect(focus.locator('.abundance-focus__value')).toHaveCount(2);
});

test('legacy analysis links keep invalid versions through recovery, back and refresh', async ({ page }) => {
  await page.goto(`/analysis?dataset=${SPECIES_DATASET}&run=expired-link&chart=species`);
  await expect(page.getByText('无法还原分析链接')).toBeVisible();
  await expect(page.locator('.grouped-bar-native-chart, .complete-results')).toHaveCount(0);
  await page.getByRole('button', { name: '打开可用版本' }).click();
  await expect(page.locator('.grouped-bar-native-chart')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/run=expired-link/);
  await page.reload();
  await expect(page.getByText('无法还原分析链接')).toBeVisible();
});

test('browsing all species lets the user add the focused item before applying a pool', async ({ page }) => {
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species&rankedMode=all`);
  const focus = page.getByRole('group', { name: '当前物种', exact: true });
  const add = focus.getByRole('button', { name: '加入对象池', exact: true });
  await expect(add).toBeEnabled();
  const name = await focus.locator('.abundance-focus__name strong').innerText();
  await add.click();
  const pool = page.getByRole('region', { name: '对象池编辑' });
  await expect(pool.getByRole('listitem').filter({ hasText: name })).toBeVisible();
  await expect(add).toHaveCount(0);
  await pool.getByRole('button', { name: '应用选择', exact: true }).click();
  await expect(page.locator('.grouped-bar-native-surface')).toHaveAttribute('data-total-items', '1');
  await expect(focus.locator('.abundance-focus__step')).toHaveCount(0);
  await expect(focus.locator('.abundance-focus__name strong')).toHaveText(name);
});

test('abundance results share the zoom row and keep filters inside the dialog at every width', async ({ page }) => {
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=species`);
  const footer = page.locator('.chart-frame__audit');
  const trigger = footer.getByRole('button', { name: '筛选与合并明细' });
  await page.setViewportSize({ width: 1600, height: 865 });
  await expect(footer.locator('.chart-zoom-toolbar')).toBeVisible();
  await expect(footer.getByRole('button', { name: '完整结果与下载' })).toBeVisible();
  expect((await footer.boundingBox()).height).toBeLessThan(55);
  await trigger.click();
  const audit = page.getByRole('dialog', { name: '筛选与合并明细' });
  await expect(audit.locator('.projection-audit__filter-form')).toBeVisible();
  await expect(audit.getByRole('region', { name: '筛选与合并明细数据，可滚动' })).toBeVisible();
  // A one-page table without a resize handle hides its empty toolbar.
  await expect(audit.locator('.data-query-table__bar').first()).toBeHidden();
  for (const width of [2560, 1440, 1024, 390, 320]) {
    const height = width === 2560 ? 1304 : 850;
    await page.setViewportSize({ width, height });
    await expect(async () => {
      const bounds = await audit.boundingBox();
      expect(bounds.width).toBeGreaterThanOrEqual(width * .93);
      expect(bounds.height).toBeGreaterThanOrEqual(height * .91);
      expect(Math.abs(bounds.x * 2 + bounds.width - width)).toBeLessThan(2);
    }).toPass({ timeout: 5000 });
    await expect.poll(() => audit.evaluate(element => {
      const frame = element.closest('.chart-frame');
      const controls = element.querySelectorAll('.result-dialog__body, .projection-audit__toolbar, .data-query-table__bar, .data-query-table__handles');
      return [frame, element, ...controls].every(node => node.scrollWidth <= node.clientWidth + 1);
    })).toBe(true);
  }
});

test('ordination resources and audit dialogs restore focus and remain independently accessible', async ({ page }) => {
  await page.goto(`/analysis/abundance?dataset=${SPECIES_DATASET}&chart=pcoa`);
  await expect(page.getByRole('heading', { name: 'β多样性 PCoA', level: 2 })).toBeVisible();

  const resources = page.getByRole('button', { name: /^样本到组质心的距离/ });
  const resourceTable = page.getByRole('dialog', { name: /^样本到组质心的距离/ });
  const trigger = page.getByRole('button', { name: '筛选与合并明细' });
  const projectionAudit = page.getByRole('dialog', { name: '筛选与合并明细' });
  await resources.click();
  await expect(resourceTable.getByRole('table')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(resources).toBeFocused();
  await trigger.click();
  await expect(resourceTable).toHaveCount(0);
  await expect(projectionAudit).toHaveAttribute('open', '');
  await expectNoBlockingAccessibilityViolations(page);

  await page.keyboard.press('Escape');
  await expect(projectionAudit).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await resources.click();
  await expect(resourceTable.getByRole('row')).toHaveCount(9);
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

test('KO comparison keeps the selected item across table and orientation changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/analysis/abundance?dataset=ad-nc-ko-abundance&chart=species');
  const focus = page.getByRole('group', { name: '当前KO', exact: true });
  const surface = page.locator('.grouped-bar-native-surface');
  await expect(focus).toBeVisible();
  await expect(focus.getByRole('button', { name: '查看分布' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '图形样式', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await focus.getByRole('button', { name: '下一个KO' }).click();
  const label = await focus.locator('.abundance-focus__name strong').innerText();
  await focus.getByRole('button', { name: '数据表' }).click();
  await expect(surface).toBeHidden();
  await page.locator('.abundance-view tr[data-current=true] button').click();
  await expect(surface).toBeVisible();
  await page.getByRole('button', { name: '交换横纵轴' }).click();
  await expect(surface).toHaveAttribute('data-transposed', 'false');
  await expect(focus.locator('.abundance-focus__name strong')).toHaveText(label);
  await expect(page.getByRole('button', { name: '展开全局预览' })).toHaveCount(1);
});
