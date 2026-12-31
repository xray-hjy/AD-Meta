import { downloadImage } from './chartExports';
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const URL = mode => `/analysis/abundance?dataset=ad-nc-species&chart=${mode}`;

function radialNodeLayouts(surface) {
  return surface.evaluate(element => {
    let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))], chart;
    while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
    if (!chart || chart.isDisposed()) return [];
    const data = chart.getModel()?.getSeriesByIndex(0)?.getData();
    const root = data?.tree.root.children[0];
    if (!root) return [];
    const points = [];
    root.eachNode(node => {
      const point = node.getLayout();
      if (!point) return;
      const symbol = data.getItemGraphicEl(node.dataIndex)?.getSymbolPath();
      const label = symbol?.getTextContent();
      const labelVisible = !!label?.style.text && !label.ignore;
      const [x, y] = labelVisible ? symbol.transformCoordToGlobal(0, 0) : [0, 0];
      points.push({ id: node.getId(), name: node.name, x: point.x, y: point.y,
        hover: symbol?.hoverState ?? 0, labelOffset: labelVisible ? [label.x - x, label.y - y] : null });
    });
    return points;
  });
}

async function radialNodePoint(surface, name) {
  await surface.scrollIntoViewIfNeeded();
  return surface.evaluate((element, nodeName) => {
    let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))], chart;
    while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
    const data = chart.getModel().getSeriesByIndex(0).getData();
    const graphic = data.getItemGraphicEl(data.indexOfName(nodeName));
    const [x, y] = graphic.transformCoordToGlobal(0, 0);
    const target = chart.getZr().handler;
    // Other can occupy part of a nearby node's hit area in a dense topology.
    const offsets = [[0, 0], [0, -3], [0, 3], [-3, 0], [3, 0], [0, -5], [0, 5], [-5, 0], [5, 0]];
    const [dx, dy] = offsets.find(([dx, dy]) => target.findHover(x + dx, y + dy).target === graphic.getSymbolPath()) || [0, 0];
    const rect = element.getBoundingClientRect();
    return { x: rect.left + (x + dx) * rect.width / chart.getWidth(), y: rect.top + (y + dy) * rect.height / chart.getHeight() };
  }, name);
}

async function clickRadialNode(page, surface, name) {
  const point = await radialNodePoint(surface, name);
  await page.mouse.click(point.x, point.y);
}

async function expectSectionOrder(page) {
  const chart = page.getByRole('region', { name: '分类图形', exact: true });
  await expect(chart).toBeVisible();
  const bounds = await chart.boundingBox();
  const location = await page.getByRole('region', { name: '分类定位', exact: true }).boundingBox();
  const settings = await page.getByRole('region', { name: '图形操作与显示设置', exact: true }).boundingBox();
  const scope = await page.locator('.chart-frame__settings').boundingBox();
  const setup = await page.locator('.taxonomy-explorer__setup').boundingBox();
  expect(setup.y - scope.y - scope.height).toBeGreaterThanOrEqual(15);
  if (setup.width >= 850) {
    expect(location.x + location.width).toBeLessThan(settings.x);
    expect(location.y).toBeCloseTo(settings.y, 0);
    expect(location.height).toBeCloseTo(settings.height, 0);
    expect(settings.width).toBeGreaterThan(location.width);
  } else {
    expect(location.y + location.height).toBeLessThan(settings.y);
  }
  expect(settings.y + settings.height).toBeLessThan(bounds.y);
  const toolbar = page.getByRole('toolbar', { name: '分类层级图操作' });
  await expect(toolbar).toHaveClass(/chart-zoom-toolbar/);
  expect(await toolbar.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  const search = await page.getByRole('searchbox', { name: '查找分类名称或路径' }).boundingBox();
  const path = await page.getByRole('navigation', { name: '当前分类路径' }).boundingBox();
  expect(search.y + search.height).toBeLessThan(path.y);
  const guide = await page.getByRole('button', { name: '图表解读与聚合规则' }).boundingBox();
  expect(guide.y).toBeGreaterThan(bounds.y + bounds.height);
}

test('treemap fills wide canvas and supports exact-path focus, back, sizes and scoped SVG', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.setViewportSize({ width: 2300, height: 1200 });
  await page.goto(URL('treemap'));
  await expect(page.locator('.taxonomy-chart-surface canvas')).toBeVisible();
  await expectSectionOrder(page);
  const units = page.getByRole('button', { name: '图表解读与聚合规则' });
  await expect(units).toHaveAttribute('title', /样本相对丰度之和|源丰度之和/);
  const size = await page.locator('.taxonomy-treemap-panel').evaluate(element => ({ width: element.clientWidth, available: element.parentElement.clientWidth }));
  expect(size.width / size.available).toBeGreaterThan(.96);
  await page.locator('.taxonomy-explorer').screenshot({ path: test.info().outputPath('opt004-treemap-wide.png') });
  await page.locator('.taxonomy-chart-surface canvas').first().click({ position: { x: 150, y: 150 } });
  await expect(page.getByRole('region', { name: '分类节点详情' })).toBeVisible();
  await page.getByRole('button', { name: '恢复全图', exact: true }).click();
  await page.getByRole('searchbox', { name: '查找分类名称或路径' }).fill('Firmicutes');
  const results = page.getByRole('region', { name: '分类查找结果' });
  await results.getByRole('button', { name: /^Firmicutes ·/ }).click();
  await expect(page.getByRole('navigation', { name: '当前分类路径' })).toContainText('Firmicutes');
  await expect(page.getByRole('region', { name: '分类节点详情' })).toContainText('占完整范围总和');
  await page.getByRole('searchbox', { name: '查找分类名称或路径' }).fill('');
  const downloadEvent = downloadImage(page, '导出图形', 'SVG', page);
  const svg = await readFile(await (await downloadEvent).path(), 'utf8');
  expect(svg).toContain('<svg');
  expect(svg).toContain('Firmicutes');
  expect(svg).toContain('当前导出范围');
  await page.getByRole('button', { name: '返回上一级', exact: true }).click();
  await expect(page.getByRole('navigation', { name: '当前分类路径' })).not.toContainText('Firmicutes');
  const height = page.getByRole('slider', { name: '分类图画布高度' });
  const canvasHeight = () => page.locator('.taxonomy-treemap-panel').evaluate(element => element.clientHeight);
  await height.press('End');
  await expect(height).toHaveAttribute('aria-valuetext', '2400 px');
  await expect.poll(canvasHeight).toBe(2400);
  await height.press('Home');
  const thumb = await height.boundingBox();
  const track = await page.locator('.taxonomy-explorer__height .chart-zoom-slider__track').boundingBox();
  await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width / 2, thumb.y + thumb.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(canvasHeight).toBeGreaterThan(760);
  expect(await canvasHeight()).toBeLessThan(2400);
  await page.getByRole('button', { name: '自动高度' }).click();
  await expect(page.getByRole('button', { name: '自动高度' })).toHaveAttribute('aria-pressed', 'true');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.taxonomy-chart-surface canvas')).toBeVisible();
  await expectSectionOrder(page);
  await page.locator('.taxonomy-explorer').screenshot({ path: test.info().outputPath('opt004-treemap-mobile.png') });
  expect(errors).toEqual([]);
});

test('sunburst keeps its collapsible legend at the lower right and exports the legend', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1800, height: 1200 });
  await page.goto(URL('sunburst'));
  const card = page.getByRole('complementary', { name: '门级图例卡片' });
  await expect(card).toBeVisible();
  await expectSectionOrder(page);
  const circle = await page.locator('.taxonomy-sunburst-visual .taxonomy-chart-surface').boundingBox();
  expect(Math.abs(circle.width - circle.height)).toBeLessThan(2);
  await expect.poll(() => page.locator('.taxonomy-sunburst-visual .echarts-for-react').evaluate(element => {
    let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))], chart;
    while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
    return Math.abs((chart?.getWidth() || 0) - element.clientWidth);
  })).toBeLessThan(2);
  const offsets = () => card.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const area = element.closest('.taxonomy-sunburst-layout').getBoundingClientRect();
    return [Math.round(area.right - rect.right), Math.round(area.bottom - rect.bottom)];
  });
  await expect.poll(offsets).toEqual([16, 16]);
  await expect(card.getByRole('button')).toHaveCount(1);
  const title = await card.getByText('门级图例', { exact: true }).boundingBox();
  await page.mouse.move(title.x + 4, title.y + 4);
  await page.mouse.down();
  await page.mouse.move(title.x - 100, title.y - 100);
  await page.mouse.up();
  await expect.poll(offsets).toEqual([16, 16]);
  await page.getByRole('button', { name: '收起图例', exact: true }).click();
  await expect(card.locator('.taxonomy-floating-legend__body')).toBeHidden();
  await expect.poll(offsets).toEqual([16, 16]);
  await page.getByRole('button', { name: '展开图例', exact: true }).click();
  await expect(card.locator('.taxonomy-floating-legend__body')).toBeVisible();
  const downloadEvent = downloadImage(page, '导出图形', 'SVG', page);
  const svg = await readFile(await (await downloadEvent).path(), 'utf8');
  expect(svg).toContain('门级占比'); expect(svg).toContain('占完整范围总和');
  await expectSectionOrder(page);
  await page.locator('.taxonomy-explorer__setup').screenshot({ path: test.info().outputPath('opt004-sunburst-setup-wide.png') });
  const bodySize = page.getByRole('slider', { name: '旭日图主体大小' });
  const height = page.getByRole('slider', { name: '分类图画布高度' });
  const readGeometry = () => page.locator('.taxonomy-sunburst-visual .echarts-for-react').evaluate(element => {
    let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))], chart;
    while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
    const series = chart.getOption().series[0];
    const label = series.levels.find(level => level.label?.position === 'outside').label;
    return {
      radius: series.radius[1], labelledDiameter: 2 * (series.radius[1] + label.distance + label.width),
      size: chart.getHeight(), height: element.closest('.taxonomy-viewport').clientHeight,
      width: element.closest('.taxonomy-viewport').clientWidth,
    };
  });
  await bodySize.press('Home');
  await expect(bodySize).toHaveAttribute('aria-valuetext', '40%');
  const compact = await readGeometry();
  await bodySize.press('End');
  await expect(bodySize).toHaveAttribute('aria-valuetext', '100%');
  await expect.poll(async () => (await readGeometry()).radius).toBeGreaterThan(compact.radius);
  await height.press('End');
  await expect.poll(async () => (await readGeometry()).height).toBe(2400);
  const tall = await readGeometry();
  expect(tall.labelledDiameter).toBeLessThanOrEqual(Math.min(tall.size, tall.height, tall.width));
  await height.press('Home');
  await expect.poll(async () => (await readGeometry()).size).toBe(760);
  expect((await readGeometry()).radius).toBeLessThan(tall.radius);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(offsets).toEqual([16, 16]);
  await expectSectionOrder(page);
  await expect.poll(async () => (await readGeometry()).size).toBeLessThan(390);
  const narrow = await readGeometry();
  expect(narrow.labelledDiameter).toBeLessThanOrEqual(Math.min(narrow.size, narrow.height, narrow.width));
  await page.locator('.taxonomy-explorer').screenshot({ path: test.info().outputPath('opt004-sunburst-mobile.png') });
  expect(errors).toEqual([]);
});

test('radial tree drills into branches, returns via the center or path, and locates leaves without a legend', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(URL('radialtree'));
  const surface = page.locator('.taxonomy-chart-surface');
  await expect(surface.locator('svg')).toBeVisible();
  const path = page.getByRole('navigation', { name: '当前分类路径' });
  const detail = page.getByRole('region', { name: '分类节点详情' });
  const height = page.getByRole('slider', { name: '分类图画布高度' });
  const bodySize = page.getByRole('slider', { name: '放射树图主体大小' });
  const canvasHeight = () => page.locator('.zoomable-chart__viewport').evaluate(element => element.clientHeight);
  const drawingHeight = () => surface.evaluate(element => element.clientHeight);
  const toolbarSpace = 66;
  await expect(height).toHaveAttribute('aria-valuemin', '920');
  await expect.poll(canvasHeight).toBe(920 + toolbarSpace);
  const treeRadius = async () => {
    const points = await radialNodeLayouts(surface);
    const [center] = points;
    return Math.max(...points.map(point => Math.hypot(point.x - center.x, point.y - center.y)));
  };
  const fullRadius = await treeRadius();
  const view = page.locator('.zoomable-chart__viewport');
  const screenDiameter = async () => 2 * await treeRadius() * Number(await view.getAttribute('data-scale'));
  expect(await screenDiameter() / await drawingHeight()).toBeGreaterThan(.9);
  await page.getByRole('button', { name: '隐藏标签', exact: true }).click();
  await expect.poll(async () => await screenDiameter() / await drawingHeight()).toBeGreaterThan(.92);
  await page.getByRole('button', { name: '显示标签', exact: true }).click();
  await expect.poll(treeRadius).toBeCloseTo(fullRadius);
  await height.press('End');
  await expect.poll(canvasHeight).toBe(2400 + toolbarSpace);
  await expect.poll(treeRadius).toBeGreaterThan(fullRadius);
  const enlargedRadius = await treeRadius();
  await bodySize.press('Home');
  await expect(bodySize).toHaveAttribute('aria-valuetext', '40%');
  await expect.poll(treeRadius).toBeCloseTo(enlargedRadius * .4);
  expect(await canvasHeight()).toBe(2400 + toolbarSpace);
  await bodySize.press('End');
  await expect.poll(treeRadius).toBeCloseTo(enlargedRadius);
  await height.press('Home');
  await expect.poll(canvasHeight).toBe(920 + toolbarSpace);
  await page.getByRole('button', { name: '自动高度', exact: true }).click();

  const clickNode = name => clickRadialNode(page, surface, name);
  await expect(page.getByRole('complementary', { name: '门级图例卡片' })).toHaveCount(0);
  const hoverHighlight = page.getByRole('button', { name: '悬停高亮', exact: true });
  const moveToFirmicutes = async () => {
    const point = await radialNodePoint(surface, 'Firmicutes');
    await page.mouse.move(point.x, point.y);
  };
  const isBlurred = async () => (await radialNodeLayouts(surface)).some(node => node.hover === 1);
  await expect(hoverHighlight).toHaveAttribute('aria-pressed', 'true');
  await moveToFirmicutes();
  await expect.poll(isBlurred).toBe(true);
  await hoverHighlight.click();
  await expect(hoverHighlight).toHaveAttribute('aria-pressed', 'false');
  await moveToFirmicutes();
  await expect(surface.locator('b').filter({ hasText: /^Firmicutes$/ })).toBeVisible();
  expect((await radialNodeLayouts(surface)).every(node => node.hover === 0)).toBe(true);
  await clickNode('Firmicutes');
  await expect(path.getByRole('button', { name: 'Firmicutes', exact: true })).toBeVisible();
  await clickNode('Clostridia');
  await expect(path.getByRole('button', { name: 'Clostridia', exact: true })).toBeVisible();
  await expect(detail).toContainText('Firmicutes > Clostridia');
  await path.getByRole('button', { name: 'Firmicutes', exact: true }).click();
  await expect(path.getByRole('button', { name: 'Clostridia', exact: true })).toHaveCount(0);
  await clickNode('Firmicutes');
  await expect(page.getByRole('button', { name: '返回上一级', exact: true })).toBeDisabled();

  await page.getByRole('searchbox', { name: '查找分类名称或路径' }).fill('Blautia_fixture');
  await page.getByRole('region', { name: '分类查找结果' }).getByRole('button').first().click();
  await expect(path.getByRole('button', { name: 'Blautia', exact: true })).toBeVisible();
  await expect(detail).toContainText('Blautia_fixture');
  await clickNode('Blautia_fixture');
  await expect(path.getByRole('button', { name: 'Blautia', exact: true })).toBeVisible();
  await expect(detail).toContainText('占完整范围总和');
  await page.getByRole('button', { name: '返回上一级', exact: true }).click();
  await expect(path.getByRole('button', { name: 'Blautia', exact: true })).toHaveCount(0);
  await expect(detail.getByText('Firmicutes > Clostridia', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

for (const mode of ['radialtree', 'sankey']) {
  test(`${mode} opens, explains interpretation and exposes keyboard node search`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(URL(mode));
    await expect(page.locator('.taxonomy-chart-surface')).toBeVisible();
    await expectSectionOrder(page);
    const guide = page.getByRole('dialog', { name: '图表解读与聚合规则' });
    await page.getByRole('button', { name: '图表解读与聚合规则' }).click();
    await expect(guide.getByText(mode === 'radialtree' ? /分支关系来自分类注释/ : /连线表示分类归属，线宽与累计丰度成正比/)).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('searchbox', { name: '查找分类名称或路径' }).fill('Firmicutes');
    await page.getByRole('region', { name: '分类查找结果' }).getByRole('button').first().click();
    await expect(page.getByRole('region', { name: '分类节点详情' })).toBeVisible();
    await page.getByRole('button', { name: '恢复全图', exact: true }).click();
    await page.getByRole('searchbox', { name: '查找分类名称或路径' }).fill('Bacteroid');
    await page.getByRole('region', { name: '分类查找结果' }).getByRole('button').first().click();
    await expect(page.getByRole('region', { name: '分类节点详情' })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('real MetaPhlAn hierarchy preserves 185-sample semantics and Other member access', async ({ page }) => {
  const source = process.env.AD_META_E2E_REAL_TAXONOMY;
  test.skip(!source, 'Optional read-only real-source render fixture.');
  test.setTimeout(90_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const model = JSON.parse(await readFile(source, 'utf8'));
  await page.route('**/projections/taxonomy', async route => {
    const response = await route.fetch();
    const body = await response.json();
    body.payload = model.tree;
    body.dataSemantics.abundanceScale = 'relative_abundance';
    body.datasetRevision = 'read-only-metaphlan-source-render-check';
    Object.assign(body.projection, { sampleCount: 185, sourceFeatureCount: 1828, groupCounts: { AD: 122, NC: 63 } });
    await route.fulfill({ response, json: body });
  });
  await page.setViewportSize({ width: 2000, height: 1250 });
  await page.goto(URL('treemap'));
  const guide = page.getByRole('dialog', { name: '图表解读与聚合规则' });
  await expect(page.getByRole('button', { name: '图表解读与聚合规则' })).toHaveAttribute('title', /185 个样本/);
  await page.getByRole('button', { name: '图表解读与聚合规则' }).click();
  await expect(guide.getByText(/整图占比以累计值 185(?:\.\d+)? 为分母/)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('searchbox', { name: '查找分类名称或路径' }).fill('Other genera');
  await page.getByRole('region', { name: '分类查找结果' }).getByRole('button').first().click();
  const detail = page.getByRole('region', { name: '分类节点详情' });
  await expect(detail.getByText(/直接合并成员/)).toBeVisible();
  await expect(detail.locator('.taxonomy-explorer__members button').first()).toBeVisible();
  await page.getByRole('button', { name: '恢复全图', exact: true }).click();
  await page.getByRole('searchbox', { name: '查找分类名称或路径' }).fill('');
  await page.mouse.move(0, 0);
  await page.locator('.taxonomy-explorer').screenshot({ path: test.info().outputPath('opt004-real-treemap.png') });
  await page.goto(URL('sunburst'));
  await expect(page.getByRole('complementary', { name: '门级图例卡片' })).toBeVisible();
  await page.mouse.move(0, 0);
  await page.locator('.taxonomy-explorer').screenshot({ path: test.info().outputPath('opt004-real-sunburst.png') });
  await page.setViewportSize({ width: 2560, height: 1304 });
  await page.goto(URL('radialtree'));
  const viewport = page.locator('.zoomable-chart__viewport');
  const surface = page.locator('.taxonomy-chart-surface');
  await page.getByRole('slider', { name: '分类图画布高度' }).press('Home');
  await expect(page.getByRole('slider', { name: '放射树图主体大小' })).toHaveAttribute('aria-valuetext', '100%');
  await expect.poll(async () => viewport.evaluate(element => Number(element.dataset.scale))).toBeCloseTo(1, 1);
  await expect.poll(async () => {
    const nodes = await radialNodeLayouts(surface);
    const ys = nodes.map(node => node.y);
    const scale = Number(await viewport.getAttribute('data-scale'));
    return (Math.max(...ys) - Math.min(...ys)) * scale / await surface.evaluate(element => element.clientHeight);
  }).toBeGreaterThan(.9);
  const labelsFit = () => viewport.evaluate(element => {
    const canvas = element.getBoundingClientRect();
    const labels = Array.from(element.querySelectorAll('.taxonomy-chart-surface svg text'), label => label.getBoundingClientRect())
      .filter(bounds => bounds.width > 0 && bounds.height > 0);
    return labels.length > 0 && labels.every(bounds => bounds.top >= canvas.top && bounds.bottom <= canvas.bottom - 80
      && bounds.left >= canvas.left && bounds.right <= canvas.right);
  });
  await expect.poll(labelsFit).toBe(true);
  await viewport.screenshot({ path: test.info().outputPath('radial-tree-full-size.png') });

  const rendered = () => radialNodeLayouts(surface);
  const visiblePoleLabels = async () => {
    const nodes = await rendered();
    const [center] = nodes;
    const radius = Math.max(...nodes.map(node => Math.hypot(node.x - center.x, node.y - center.y)));
    const labels = nodes.filter(node => {
      if (!node.labelOffset) return false;
      const [labelX, labelY] = node.labelOffset;
      const [dx, dy] = [node.x - center.x, node.y - center.y];
      const distanceFromRay = Math.abs(labelX * dy - labelY * dx) / Math.hypot(dx, dy);
      return distanceFromRay < .25 && Math.sign(labelY) === Math.sign(dy);
    });
    return Math.min(labels.filter(node => node.y < center.y - radius * .965).length,
      labels.filter(node => node.y > center.y + radius * .965).length);
  };
  await expect.poll(visiblePoleLabels).toBeGreaterThanOrEqual(3);
  const original = await rendered();
  const actions = viewport.getByRole('group', { name: '图表快捷操作' });
  const collapsed = actions.getByRole('button', { name: '收起当前 Other', exact: true });
  await clickRadialNode(page, surface, 'Other phyla');
  await expect(collapsed).toBeVisible();
  await expect.poll(async () => (await rendered()).some(node => node.name === 'Other phyla')).toBe(false);
  const originalClasses = original.filter(node => node.name === 'Other classes').map(node => node.id);
  expect((await rendered()).filter(node => originalClasses.includes(node.id))).toHaveLength(originalClasses.length);

  const lookup = page.getByRole('searchbox', { name: '查找分类名称或路径' });
  await lookup.fill('Firmicutes > Other classes');
  await page.getByRole('region', { name: '分类查找结果' }).getByRole('button', { name: /^Firmicutes > Other classes ·/ }).click();
  await expect(page.getByRole('status').filter({ hasText: '已展开 Other' })).toContainText('Firmicutes > Other classes');
  await expect.poll(async () => (await rendered()).some(node => node.name === 'Other phyla')).toBe(true);
  await collapsed.click();
  await expect.poll(async () => (await rendered()).map(node => node.id)).toEqual(original.map(node => node.id));
  await actions.getByRole('button', { name: '展开全部 Other', exact: true }).click();
  const totalNodes = nodes => nodes.reduce((sum, node) => sum + (node.sourceMembers?.length
    ? totalNodes(node.sourceMembers) : 1 + totalNodes(node.children || [])), 0);
  await expect.poll(async () => (await rendered()).length, { timeout: 15_000 }).toBe(1 + totalNodes(model.tree));
  const fittedScale = await viewport.getAttribute('data-scale');
  await page.getByRole('button', { name: '展开全局预览', exact: true }).click();
  await expect(page.getByRole('button', { name: '固定全局预览', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await viewport.getAttribute('data-scale')).toBe(fittedScale);
  await expect.poll(labelsFit).toBe(true);
  await expect.poll(visiblePoleLabels).toBeGreaterThanOrEqual(3);
  const zoom = page.getByRole('textbox', { name: '图形缩放比例', exact: true });
  await zoom.fill('141');
  await zoom.press('Enter');
  await expect.poll(async () => Number(await viewport.getAttribute('data-scale'))).toBeCloseTo(1.41);
  await expect.poll(() => viewport.evaluate(element => {
    const canvas = element.getBoundingClientRect();
    const toolbar = element.parentElement.querySelector('.chart-zoom-toolbar-row .chart-zoom-toolbar').getBoundingClientRect();
    const marks = element.querySelectorAll('.taxonomy-chart-surface svg path, .taxonomy-chart-surface svg text');
    return toolbar.top >= canvas.top && toolbar.bottom < canvas.top + 66
      && Array.from(marks).some(mark => {
        const bounds = mark.getBoundingClientRect();
        return bounds.bottom > canvas.top + 8 && bounds.top < toolbar.bottom && bounds.right < toolbar.left;
      });
  })).toBe(true);
  await page.getByRole('button', { name: '适应视口', exact: true }).click();
  await expect.poll(labelsFit).toBe(true);
  await page.getByRole('button', { name: '收起全局预览', exact: true }).click();
  const hiddenPhylum = model.tree.find(node => node.name === 'Other phyla').sourceMembers.find(node => node.children?.length);
  await lookup.fill(hiddenPhylum.name);
  await page.getByRole('region', { name: '分类查找结果' }).getByRole('button', { name: new RegExp(`^${hiddenPhylum.name} ·`) }).click();
  const hiddenCrumb = page.getByRole('navigation', { name: '当前分类路径' })
    .getByRole('button', { name: hiddenPhylum.name, exact: true });
  await hiddenCrumb.click();
  await expect(hiddenCrumb).toBeVisible();
  await actions.getByRole('button', { name: '收起全部 Other', exact: true }).click();
  await expect.poll(async () => (await rendered()).map(node => node.id)).toEqual(original.map(node => node.id));
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => surface.evaluate(element => element.clientWidth)).toBeLessThan(390);
  await expect.poll(labelsFit).toBe(true);
  const downloadEvent = downloadImage(page, '导出图形', 'SVG', page);
  const svg = await readFile(await (await downloadEvent).path(), 'utf8');
  expect(svg).toContain('<svg');
  expect(svg).toContain('已合并长尾分类');
  expect(errors).toEqual([]);
});
