import { downloadImage } from './chartExports';
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const url = mode => `/analysis/abundance?dataset=ad-nc-species&chart=${mode}`;
const surface = '.echarts-for-react.taxonomy-chart-surface';
async function chartState(page) {
  return page.locator(surface).first().evaluate(element => {
    let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))], chart;
    while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
    const series = chart.getModel().getSeriesByIndex(0);
    const data = series.getData();
    return { width: chart.getWidth(), height: chart.getHeight(),
      count: data.count(), values: chart.getOption().series[0].data.map(node => node.value),
      nodeIds: chart.getOption().series[0].data.map(node => node.name),
      label: series.option.label.show,
      levelLabels: series.option.levels?.map(level => level.label?.show),
      zoom: series.option.zoom,
      rootWidth: data.tree?.root.getLayout()?.width,
      canvasWidth: element.querySelector('canvas')?.width,
      canvasHeight: element.querySelector('canvas')?.height };
  });
}
async function sankeyNodePoint(page, name) {
  return page.locator(surface).evaluate((element, id) => {
    let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))], chart;
    while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
    const series = chart.getModel().getSeriesByIndex(0);
    const node = series.getGraph().getNodeById(id).getLayout();
    const x = series.layoutInfo.x + node.x + node.dx / 2;
    const y = series.layoutInfo.y + node.y + node.dy / 2;
    const horizontalScroll = element.closest('.taxonomy-sankey-scroll');
    horizontalScroll.scrollLeft = Math.max(0, x - horizontalScroll.clientWidth / 2);
    const scroller = element.closest('.main-content');
    scroller.scrollTop += element.getBoundingClientRect().top + y - window.innerHeight / 2;
    const bounds = element.getBoundingClientRect();
    return { x: bounds.left + x, y: bounds.top + y };
  }, name);
}
async function clickSankeyNode(page, name) {
  const point = await sankeyNodePoint(page, name);
  await page.mouse.click(point.x, point.y);
}
function health(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
  return errors;
}
async function injectSankey(page, model) {
  await page.route('**/projections/taxonomy_sankey', async route => {
    const response = await route.fetch();
    const body = await response.json();
    body.payload = model;
    body.dataSemantics.abundanceScale = 'relative_abundance';
    Object.assign(body.projection, { sampleCount: 185, sourceFeatureCount: 1828, groupCounts: { AD: 122, NC: 63 },
      displayedNodeCount: model.nodes.length,
      mergedCategoryCount: model.nodes.reduce((sum, node) => sum + Number(node.mergedCount || 0), 0) });
    await route.fulfill({ response, json: body });
  });
}

test('Sankey can disable hover emphasis and swap axes while keeping details and proportional links', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const errors = health(page);
  await injectSankey(page, {
    kind: 'taxonomy_sankey',
    nodes: [
      { name: 'major', label: 'Major phylum', depth: 0, value: 12 },
      { name: 'minor', label: 'Minor phylum', depth: 0, value: 6 },
      { name: 'class-a', label: 'Class A', depth: 1, value: 9 },
      { name: 'other', label: 'Other classes', depth: 1, value: 3, fullPath: 'Major phylum > Other classes',
        sourceMembers: [{ name: 'Class B', rank: 'class', value: 2 }, { name: 'Class C', rank: 'class', value: 1 }] },
      { name: 'class-d', label: 'Class D', depth: 1, value: 6 },
    ],
    links: [
      { source: 'major', target: 'class-a', value: 9 },
      { source: 'major', target: 'other', value: 3 },
      { source: 'minor', target: 'class-d', value: 6 },
    ],
    layout: { width: 2200, height: 1180, maxDepth: 1, nodeGap: 14 },
  });
  await page.goto(url('sankey'));
  await expect(page.locator(`${surface} canvas`)).toBeVisible();
  const drawing = () => page.locator(surface).evaluate(element => {
    let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))], chart;
    while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
    const { nodes, edges } = chart.getModel().getSeriesByIndex(0).getGraph();
    return {
      nodes: Object.fromEntries(nodes.map(node => [node.id, { ...node.getLayout(), hover: node.getGraphicEl().hoverState || 0,
        patterned: Boolean(node.getGraphicEl().style.decal) }])),
      edges: edges.map(edge => ({ ...edge.getGraphicEl().shape, value: edge.getValue(), thickness: edge.getLayout().dy,
        patterned: Boolean(edge.getGraphicEl().style.decal) })),
    };
  });
  const highlight = page.getByRole('button', { name: '悬停高亮' });
  const swap = page.getByRole('button', { name: '交换横纵轴' });
  const heightSlider = page.getByRole('slider', { name: '分类图画布高度' });
  const widthSlider = page.getByRole('slider', { name: '分类图画布宽度' });
  const moveToMajor = async () => {
    const point = await sankeyNodePoint(page, 'major');
    await page.mouse.move(point.x, point.y);
  };
  await expect(highlight).toHaveAttribute('aria-pressed', 'true');
  await moveToMajor();
  await expect.poll(async () => (await drawing()).nodes.minor.hover).toBe(1);
  await expect(page.locator(`${surface} b`).filter({ hasText: /^Major phylum$/ })).toBeVisible();
  const focused = await drawing();
  expect(focused.nodes.major.patterned).toBe(true);
  expect(focused.edges.some(edge => edge.patterned)).toBe(false);
  const major = await sankeyNodePoint(page, 'major');
  // The node's text label is also a hit target. Aim halfway along the ribbon.
  const firstEdge = focused.edges[0];
  await page.mouse.move(major.x + focused.nodes.major.dx / 2 + (firstEdge.x2 - firstEdge.x1) / 2, major.y);
  await expect(page.locator(surface).getByText(/Major phylum → Class A/)).toBeVisible();
  await expect.poll(async () => (await drawing()).edges.map(edge => edge.patterned)).toEqual([true, false, false]);
  await moveToMajor();
  await expect.poll(async () => (await drawing()).edges[0].patterned).toBe(false);
  await highlight.click();
  await expect(highlight).toHaveAttribute('aria-pressed', 'false');
  await moveToMajor();
  await expect(page.locator(`${surface} b`).filter({ hasText: /^Major phylum$/ })).toBeVisible();
  const horizontal = await drawing();
  expect(horizontal.edges.every(edge => edge.patterned)).toBe(true);
  expect(horizontal.nodes.major.hover).toBe(0);
  expect(horizontal.nodes.minor.hover).toBe(0);
  expect(horizontal.nodes['class-a'].x).toBeGreaterThan(horizontal.nodes.major.x);

  await heightSlider.press('ArrowRight');
  const manualHeight = await heightSlider.getAttribute('aria-valuenow');
  await expect(page.getByRole('button', { name: '自动高度' })).toHaveAttribute('aria-pressed', 'false');
  const originalDimensions = page.getByRole('group', { name: '画布尺寸', exact: true });
  const originalDimensionsHeight = (await originalDimensions.boundingBox()).height;
  await swap.click();
  await expect(swap).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await drawing()).edges[0].orient).toBe('vertical');
  await expect(heightSlider).toHaveAttribute('aria-valuemax', '2000');
  await expect(widthSlider).toHaveAttribute('aria-valuemax', '14400');
  const automaticWidth = page.getByRole('button', { name: '自动宽度' });
  await expect(automaticWidth).toHaveAttribute('aria-pressed', 'true');
  const widthField = page.getByRole('group', { name: '画布宽度', exact: true });
  const heightField = page.getByRole('group', { name: '画布高度', exact: true });
  await expect(widthField.getByRole('button', { name: '自动宽度' })).toBeVisible();
  const [desktopWidth, desktopHeight] = await Promise.all([widthField.boundingBox(), heightField.boundingBox()]);
  expect(desktopWidth.y).toBeCloseTo(desktopHeight.y, 0);
  expect(desktopHeight.x).toBeGreaterThan(desktopWidth.x + desktopWidth.width);
  const dimensionPanel = page.locator('.taxonomy-explorer__size-fields');
  expect((await dimensionPanel.boundingBox()).height).toBeLessThanOrEqual(40);
  await dimensionPanel.screenshot({ path: test.info().outputPath('sankey-size-desktop.png') });
  const initialWidth = Number(await widthSlider.getAttribute('aria-valuenow'));
  await expect.poll(async () => (await chartState(page)).height).toBe(1440);
  const recommendation = page.getByRole('button', { name: '推荐宽度 8100 px' });
  await expect(recommendation).toBeVisible();
  const track = widthField.locator('.chart-zoom-slider__track');
  const trackBox = await track.boundingBox();
  const recommendationBox = await recommendation.boundingBox();
  const minimumWidth = Number(await widthSlider.getAttribute('aria-valuemin'));
  const recommendationX = trackBox.x + trackBox.width * (8100 - minimumWidth) / (14_400 - minimumWidth);
  expect(recommendationBox.x + recommendationBox.width / 2).toBeCloseTo(recommendationX, 0);
  const tickPoint = { x: recommendationX, y: trackBox.y + trackBox.height / 2 };
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('aria-label'), tickPoint))
    .toBe('推荐宽度 8100 px');
  await page.mouse.click(tickPoint.x, tickPoint.y);
  await expect(recommendation).toHaveAttribute('aria-pressed', 'true');
  await expect(widthSlider).toHaveAttribute('aria-valuenow', '8100');
  await expect.poll(async () => (await chartState(page)).width).toBe(8100);
  await widthSlider.press('ArrowRight');
  await expect.poll(async () => (await chartState(page)).width).toBe(8101);
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('role'), tickPoint))
    .toBe('slider');
  await page.mouse.click(tickPoint.x, tickPoint.y + 12);
  await expect.poll(async () => (await chartState(page)).width).toBe(8100);
  await widthSlider.press('End');
  await expect.poll(async () => (await chartState(page)).width).toBe(14_400);
  expect((await chartState(page)).height).toBe(1440);
  const heightPreset = height => page.getByRole('button', { name: `画布高度 ${height} px`, exact: true });
  const heightTrack = await heightField.locator('.chart-zoom-slider__track').boundingBox();
  const minimumHeight = Number(await heightSlider.getAttribute('aria-valuemin'));
  await expect(heightPreset(1440)).toHaveAttribute('aria-pressed', 'true');
  for (const preset of [1080, 1440, 1680]) {
    const markX = heightTrack.x + heightTrack.width * (preset - minimumHeight) / (2000 - minimumHeight);
    await page.mouse.click(markX, heightTrack.y + heightTrack.height / 2);
    await expect(heightPreset(preset)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await chartState(page)).height).toBe(preset);
  }
  await heightSlider.press('ArrowRight');
  await expect.poll(async () => (await chartState(page)).height).toBe(1681);
  await expect(heightPreset(1680)).toHaveAttribute('aria-pressed', 'false');
  await heightSlider.press('End');
  await expect.poll(async () => (await chartState(page)).height).toBe(2000);
  expect((await chartState(page)).width).toBe(14_400);
  await heightPreset(1440).click();
  await widthSlider.press('Home');
  await expect.poll(async () => (await chartState(page)).width).toBe(minimumWidth);
  await automaticWidth.click();
  await expect.poll(async () => (await chartState(page)).width).toBe(initialWidth);
  const vertical = await drawing();
  expect(vertical.nodes['class-a'].y).toBeGreaterThan(vertical.nodes.major.y);
  expect(vertical.nodes.major.dy).toBe(16);
  expect(vertical.nodes.minor.x).toBeGreaterThanOrEqual(vertical.nodes.major.x + vertical.nodes.major.dx);
  expect(vertical.edges.map(edge => edge.value)).toEqual(horizontal.edges.map(edge => edge.value));
  expect(vertical.edges[0].thickness / vertical.edges[1].thickness).toBeCloseTo(3);
  expect(vertical.edges[0].y1).toBeCloseTo(vertical.nodes.major.y + vertical.nodes.major.dy);
  expect(vertical.edges[0].y2).toBeCloseTo(vertical.nodes['class-a'].y);
  await clickSankeyNode(page, 'other');
  await expect(page.getByText('已展开 Other：Major phylum > Other classes', { exact: true })).toBeVisible();
  await expect.poll(async () => (await drawing()).edges.map(edge => edge.value)).toEqual([9, 2, 1, 6]);
  expect((await chartState(page)).height).toBe(1440);
  await swap.click();
  await expect.poll(async () => (await drawing()).edges[0].orient).toBe('horizontal');
  await expect(widthSlider).toHaveCount(0);
  await expect(heightSlider).toHaveAttribute('aria-valuenow', manualHeight);
  await expect(dimensionPanel).toHaveCount(0);
  expect((await originalDimensions.boundingBox()).height).toBe(originalDimensionsHeight);
  await highlight.click();
  await moveToMajor();
  await expect.poll(async () => (await drawing()).nodes.minor.hover).toBe(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '图表工具' }).click();
  await swap.click();
  const [mobileWidth, mobileHeight] = await Promise.all([widthField.boundingBox(), heightField.boundingBox()]);
  expect(mobileWidth.x).toBeCloseTo(mobileHeight.x, 0);
  expect(mobileWidth.width).toBeCloseTo(mobileHeight.width, 0);
  expect(mobileHeight.y).toBeGreaterThan(mobileWidth.y + mobileWidth.height);
  expect(mobileWidth.x + mobileWidth.width).toBeLessThan(390);
  const overview = page.getByRole('complementary', { name: '桑基图全局预览' });
  await page.locator(surface).evaluate(el => {
    el.closest('.main-content').scrollTop += el.getBoundingClientRect().top - (window.innerHeight - 140);
  });
  await expect(overview).toBeHidden();
  await dimensionPanel.screenshot({ path: test.info().outputPath('sankey-size-mobile.png') });
  await page.locator('.taxonomy-viewport').evaluate(el => el.scrollIntoView({ block: 'start' }));
  await expect(overview).toBeVisible();
  const mobileCanvas = await page.locator(surface).boundingBox();
  await overview.getByRole('button', { name: '展开全局预览' }).click();
  await expect.poll(async () => (await overview.locator('.chart-navigation-content').boundingBox()).width).toBeGreaterThan(184);
  expect(await page.locator(surface).boundingBox()).toEqual(mobileCanvas);
  // Wait for the opening transition before measuring the dock's final insets.
  await overview.locator('.chart-navigation-content').evaluate(el =>
    Promise.all(el.getAnimations().map(animation => animation.finished)));
  const mobileDock = await overview.locator('.chart-navigation-content').boundingBox();
  const scrollClient = await page.locator('.taxonomy-sankey-scroll').evaluate(el => {
    const rect = el.getBoundingClientRect();
    return { right: rect.left + el.clientLeft + el.clientWidth,
      bottom: Math.min(window.innerHeight, rect.top + el.clientTop + el.clientHeight) };
  });
  expect(mobileDock.x + mobileDock.width).toBeLessThan(scrollClient.right);
  expect(mobileDock.y + mobileDock.height).toBeLessThan(scrollClient.bottom);
  expect(errors).toEqual([]);
});

test('real Sankey preserves ranked lineages, abundance scale, page navigation and export', async ({ page }) => {
  test.skip(!process.env.AD_META_E2E_REAL_TAXONOMY, 'Optional read-only real-source fixture.');
  test.setTimeout(120_000);
  const model = JSON.parse(await readFile(process.env.AD_META_E2E_REAL_TAXONOMY, 'utf8')).sankey;
  const errors = health(page);
  await injectSankey(page, model);
  await page.setViewportSize({ width: 1920, height: 1080 });
  const started = Date.now();
  await page.goto(url('sankey'));
  await expect(page).toHaveURL(/chart=sankey/);
  await expect(page).toHaveTitle(/AD-Meta/);
  await expect(page.getByRole('toolbar', { name: '分类层级图操作' })).toBeVisible();
  await expect(page.locator('vite-error-overlay')).toHaveCount(0);
  await expect(page.locator(`${surface} canvas`)).toBeVisible();
  const initial = await chartState(page);
  expect(initial.count).toBe(model.nodes.length);
  expect(initial.height).toBeLessThanOrEqual(model.layout.height);
  expect(initial.count).toBeGreaterThan(183);
  expect(model.nodes.some(node => node.aggregationKind === 'sankey_layout_compression')).toBe(false);
  const preservesLayout = () => page.locator(surface).evaluate(element => {
    let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))], chart;
    while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
    const { nodes, edges } = chart.getModel().getSeriesByIndex(0).getGraph();
    const unit = edges[0].getLayout().dy / edges[0].getValue();
    const columns = Map.groupBy(nodes, node => node.getLayout().depth);
    const ordered = [...columns.values()].every(column => column.every((node, index) => {
      if (index === 0) return true;
      const previous = column[index - 1].getLayout();
      return node.getLayout().y >= previous.y + previous.dy - 1e-6;
    }));
    return ordered && edges.every(edge => Math.abs(edge.getLayout().dy - edge.getValue() * unit) < 1e-6);
  });
  expect(await preservesLayout()).toBe(true);
  const sizes = await page.locator('.taxonomy-sankey-scroll').evaluate(el => ({ client: el.clientHeight, scroll: el.scrollHeight,
    viewport: el.closest('.taxonomy-viewport').clientHeight, canvas: el.querySelector('.echarts-for-react').clientHeight }));
  expect(sizes.scroll - sizes.client).toBeLessThanOrEqual(1);
  expect(sizes.viewport).toBeGreaterThanOrEqual(sizes.canvas);
  await page.locator('.taxonomy-viewport').evaluate(el => el.scrollIntoView({ block: 'start' }));
  const overview = page.getByRole('complementary', { name: '桑基图全局预览' });
  await expect(overview).toBeVisible();
  const fullCanvas = await page.locator(surface).boundingBox();
  await overview.getByRole('button', { name: '展开全局预览' }).click();
  await expect(overview.locator('image')).toHaveAttribute('href', /^data:image\/png/);
  expect(await page.locator(surface).boundingBox()).toEqual(fullCanvas);
  const frame = overview.getByTestId('minimap-view');
  const firstY = Number(await frame.getAttribute('y'));
  const beforeScroll = await page.locator('.main-content').evaluate(el => el.scrollTop);
  await page.mouse.move(700, 500); await page.mouse.wheel(0, 400);
  await expect.poll(() => page.locator('.main-content').evaluate(el => el.scrollTop)).toBeGreaterThan(beforeScroll + 100);
  await expect.poll(async () => Number(await frame.getAttribute('y'))).toBeGreaterThan(firstY);
  // Clicking the lower preview should navigate the page, not an inner scrollTop.
  const map = overview.locator('.chart-minimap svg');
  const box = await map.boundingBox();
  await map.click({ position: { x: box.width / 2, y: box.height * .8 } });
  await expect.poll(() => page.locator('.main-content').evaluate(el => el.scrollTop)).toBeGreaterThan(beforeScroll + 100);
  await expect.poll(async () => Number(await frame.getAttribute('y'))).toBeGreaterThan(firstY);
  const lowerScroll = await page.locator('.main-content').evaluate(el => el.scrollTop);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * .7);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * .3, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => page.locator('.main-content').evaluate(el => el.scrollTop)).toBeLessThan(lowerScroll - 100);
  await overview.getByRole('button', { name: '收起全局预览' }).click();
  await expect(overview.locator('.chart-navigation-content')).toHaveAttribute('aria-hidden', 'true');
  await overview.getByRole('button', { name: '展开全局预览' }).click();
  await expect(overview.locator('.chart-minimap')).toBeVisible();
  await map.click({ position: { x: box.width / 2, y: box.height * .9 } });
  await expect.poll(async () => Number(await frame.getAttribute('y'))).toBeGreaterThan(firstY);
  await page.screenshot({ path: test.info().outputPath('opt005-sankey-page-overview.png') });
  await overview.getByRole('button', { name: '收起全局预览' }).click();
  await page.getByRole('button', { name: '展开画布', exact: true }).click();
  await expect(page.getByText('阅读间距 120%')).toBeVisible();
  expect((await chartState(page)).values).toEqual(initial.values);
  await page.getByRole('button', { name: '隐藏标签', exact: true }).click();
  expect((await chartState(page)).label).toBe(false);
  await page.getByRole('button', { name: '显示标签', exact: true }).click();
  expect((await chartState(page)).label).toBe(true);
  const [firstOther, secondOther] = model.nodes
    .filter(node => node.depth < 3 && node.sourceMembers?.length > 1)
    .sort((a, b) => b.value - a.value);
  const actions = page.getByRole('group', { name: '图表快捷操作' });
  const collapse = actions.getByRole('button', { name: '收起当前 Other', exact: true });
  await expect(collapse).toHaveCount(0);
  await clickSankeyNode(page, firstOther.name);
  await expect.poll(async () => (await chartState(page)).count).toBeGreaterThan(initial.count);
  await expect(page.getByText(`已展开 Other：${firstOther.fullPath}`, { exact: true })).toBeVisible();
  expect((await chartState(page)).nodeIds).toContain(secondOther.name);
  await clickSankeyNode(page, secondOther.name);
  await expect(page.getByText(`已展开 Other：${secondOther.fullPath}`, { exact: true })).toBeVisible();
  const switched = await chartState(page);
  expect(switched.nodeIds).toContain(firstOther.name);
  expect(switched.nodeIds).not.toContain(secondOther.name);
  expect(await preservesLayout()).toBe(true);
  await overview.getByRole('button', { name: '展开全局预览' }).click();
  await map.click({ position: { x: box.width / 2, y: box.height * .7 } });
  await overview.getByRole('button', { name: '收起全局预览' }).click();
  const scrollPosition = () => page.locator('.main-content').evaluate(el => el.scrollTop);
  const visibleChartOffset = () => page.locator(surface).evaluate(el => {
    const box = el.getBoundingClientRect();
    const viewport = el.closest('.main-content').getBoundingClientRect();
    return { y: viewport.top - box.top, max: box.height - viewport.height };
  });
  const scrolled = await scrollPosition();
  const expandedOffset = await visibleChartOffset();
  expect(scrolled).toBeGreaterThan(2000);
  await expect(collapse).toBeInViewport();
  await collapse.click();
  await expect.poll(async () => (await chartState(page)).count).toBe(initial.count);
  const collapsedOffset = await visibleChartOffset();
  expect(Math.abs(collapsedOffset.y - Math.min(expandedOffset.y, collapsedOffset.max))).toBeLessThan(48);
  const collapsedScroll = await scrollPosition();
  const countExpanded = items => items.reduce((count, node) => count + (node.sourceMembers?.length
    ? countExpanded(node.sourceMembers) : 1 + countExpanded(node.children || [])), 0);
  await actions.getByRole('button', { name: '展开全部 Other', exact: true }).click();
  await expect.poll(async () => (await chartState(page)).count).toBe(countExpanded(model.nodes));
  expect(await preservesLayout()).toBe(true);
  expect(Math.abs(await scrollPosition() - collapsedScroll)).toBeLessThan(48);
  await overview.getByRole('button', { name: '展开全局预览' }).click();
  await page.setViewportSize({ width: 2560, height: 1080 });
  const heightSlider = page.getByRole('slider', { name: '分类图画布高度' });
  await expect(heightSlider).toHaveAttribute('aria-valuemax', '14440');
  await expect(heightSlider).toHaveAttribute('aria-valuenow', '14440');
  const limitsBeforeResize = await chartState(page);
  await heightSlider.press('Home');
  const minimumHeight = Number(await heightSlider.getAttribute('aria-valuemin'));
  await expect.poll(async () => (await chartState(page)).height).toBe(minimumHeight);
  expect((await chartState(page)).count).toBe(limitsBeforeResize.count);
  expect(await preservesLayout()).toBe(true);
  await page.getByRole('button', { name: '自动高度', exact: true }).click();
  await expect(heightSlider).toHaveAttribute('aria-valuenow', '14440');
  await expect.poll(async () => (await chartState(page)).height).toBe(14_440);
  const maxSize = await chartState(page);
  expect(maxSize.canvasWidth * maxSize.canvasHeight).toBeLessThanOrEqual(27_000_000);
  expect(await preservesLayout()).toBe(true);
  const event = downloadImage(page, '导出完整桑基图', 'PNG');
  const download = await event;
  await download.saveAs(test.info().outputPath('opt005-sankey-full-export.png'));
  const png = await readFile(await download.path());
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  const pixels = { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
  expect(pixels.height).toBeGreaterThan(13_000);
  expect(pixels.width / pixels.height).toBeCloseTo(maxSize.width / maxSize.height, 3);
  expect(pixels.width * pixels.height).toBeLessThanOrEqual(32_000_000);
  await actions.getByRole('button', { name: '收起全部 Other', exact: true }).click();
  await expect.poll(async () => (await chartState(page)).count).toBe(initial.count);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByRole('button', { name: '恢复全图', exact: true }).click();
  await expect.poll(async () => (await chartState(page)).height).toBe(initial.height);
  await page.getByRole('button', { name: '全屏分类图', exact: true }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await page.locator('.taxonomy-viewport').evaluate(el => el.scrollIntoView({ block: 'start' }));
  await expect.poll(() => overview.evaluate(el => document.fullscreenElement?.contains(el))).toBe(true);
  await page.getByRole('button', { name: '退出全屏', exact: true }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  await page.locator('.taxonomy-explorer__controls').scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('opt005-sankey-toolbar.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator('.taxonomy-sankey-scroll').evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  await page.locator('.taxonomy-viewport').evaluate(el => el.scrollIntoView({ block: 'start' }));
  await page.locator('.taxonomy-sankey-scroll').evaluate(el => { el.scrollLeft = el.scrollWidth; });
  await expect(overview).toBeVisible();
  await expect(actions.getByRole('button', { name: '展开全部 Other' })).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath('opt005-sankey-mobile.png') });
  await page.getByRole('button', { name: '全局预览', exact: true }).click();
  await page.locator('.taxonomy-viewport').evaluate(el => el.scrollIntoView({ block: 'start' }));
  await expect(overview).toHaveCount(0);
  await expect(actions.getByRole('button', { name: '展开全部 Other' })).toBeInViewport();
  expect(await page.locator('.taxonomy-sankey-scroll').evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  console.log(JSON.stringify({ sourceNodes: initial.count, initialHeight: initial.height, exportPixels: pixels, elapsedMs: Date.now() - started }));
  expect(errors).toEqual([]);
});

for (const mode of ['treemap', 'radialtree']) {
  test(`${mode} uses shared camera controls and scrolls the page over the chart, restore and fullscreen work`, async ({ page }) => {
    const errors = health(page);
    await page.goto(url(mode));
    await expect(page.locator(surface)).toBeVisible();
    const viewport = page.locator('.zoomable-chart__viewport');
    const scale = async () => Number(await viewport.getAttribute('data-scale'));
    const scroll = () => page.locator('.main-content').evaluate(el => el.scrollTop);
    await viewport.evaluate(el => el.scrollIntoView({ block: 'start' }));
    const before = await chartState(page);
    const beforeScroll = await scroll();
    const fittedScale = await scale();
    await viewport.hover({ position: { x: 120, y: 150 } });
    await page.mouse.wheel(0, 180);
    await expect.poll(scroll).toBeGreaterThan(beforeScroll + 50);
    expect(await scale()).toBe(fittedScale);
    await page.keyboard.down('Alt');
    try {
      const scrolled = await scroll();
      // The first wheel can already reach the bottom on a short tree.
      await page.mouse.wheel(0, -120);
      await expect.poll(scroll).toBeLessThan(scrolled - 50);
      expect(await scale()).toBe(fittedScale);
    } finally {
      await page.keyboard.up('Alt');
    }
    await page.getByRole('button', { name: '展开全局预览' }).click();
    const dock = page.locator('.chart-navigation-dock');
    await expect(dock.locator('image')).toHaveAttribute('href', /^data:image\/(png|svg\+xml)/);
    const openScale = await scale();
    expect(openScale).toBe(fittedScale);
    await page.getByRole('button', { name: '放大图形', exact: true }).click();
    await expect.poll(scale).toBeGreaterThan(openScale);
    expect((await chartState(page)).values).toEqual(before.values);
    await page.getByRole('button', { name: '隐藏标签', exact: true }).click();
    expect((await chartState(page)).label).toBe(false);
    await page.getByRole('button', { name: '显示标签', exact: true }).click();
    expect((await chartState(page)).label).toBe(true);
    await page.getByRole('button', { name: '恢复全图', exact: true }).click();
    await expect.poll(scale).toBe(openScale);
    await page.getByRole('button', { name: '全屏分类图', exact: true }).click();
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
    await page.getByRole('button', { name: '退出全屏', exact: true }).click();
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
    expect(errors).toEqual([]);
  });
}

test('sunburst toolbar toggles labels and keeps branch controls', async ({ page }) => {
  const errors = health(page);
  await page.goto(url('sunburst'));
  await expect(page.getByRole('complementary', { name: '门级图例卡片' })).toBeVisible();
  await page.getByRole('button', { name: '隐藏标签', exact: true }).click();
  expect((await chartState(page)).label).toBe(false);
  await expect(page.getByRole('button', { name: '放大分类图', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '显示标签', exact: true }).click();
  expect((await chartState(page)).label).toBe(true);
  expect((await chartState(page)).levelLabels[1]).toBe(true);
  await expect(page.getByRole('button', { name: '返回上一级', exact: true })).toBeDisabled();
  expect(errors).toEqual([]);
});

test('300-node dense projection retains every node within the canvas resource budget', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:14173', deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = health(page);
  const levels = [12, 32, 96, 160], nodes = [], links = [];
  const groups = levels.map((count, depth) => Array.from({ length: count }, (_, index) => ({
    name: `${depth}/${index}`, label: `Dense_${depth}_${index}`, depth, value: depth === 3 ? 1 : 0,
  })));
  for (let depth = 3; depth > 0; depth--) groups[depth].forEach((node, index) => {
    const parent = groups[depth - 1][Math.floor(index * groups[depth - 1].length / groups[depth].length)];
    parent.value += node.value; links.push({ source: parent.name, target: node.name, value: node.value });
  });
  groups.forEach(group => nodes.push(...group));
  await injectSankey(page, { kind: 'taxonomy_sankey', nodes, links, layout: { width: 9000, height: 9000, maxDepth: 3, maxColumnCount: 160, nodeGap: 14 } });
  const started = Date.now();
  await page.goto(url('sankey'));
  await expect(page.locator(`${surface} canvas`)).toBeVisible();
  await page.getByRole('button', { name: '展开画布', exact: true }).click();
  await page.getByRole('slider', { name: '分类图画布高度' }).press('End');
  await expect.poll(async () => (await chartState(page)).height).toBe(14_440);
  const state = await chartState(page);
  expect(state.count).toBe(300);
  expect(state.width).toBeLessThanOrEqual(2800);
  expect(state.canvasWidth * state.canvasHeight).toBeLessThanOrEqual(27_000_000);
  expect(state.canvasHeight).toBeLessThanOrEqual(16_384);
  expect(state.canvasWidth / state.width).toBeGreaterThan(1);
  console.log(JSON.stringify({ denseNodes: state.count, canvas: [state.width, state.height], backingPixels: [state.canvasWidth, state.canvasHeight], elapsedMs: Date.now() - started }));
  expect(errors).toEqual([]);
  await context.close();
});
