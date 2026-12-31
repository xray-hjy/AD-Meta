import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

async function geometry(page) {
  return page.locator('.ordination-chart__surface .echarts-for-react').evaluate(element => {
    // Read the existing chart instance through its React class owner; no production test hooks.
    let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))];
    let chart;
    while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
    if (!chart) throw new Error('Missing ECharts instance');
    const coordinate = chart.getModel().getComponent('grid').coordinateSystem;
    const rect = coordinate.getRect();
    const x = coordinate.getAxis('x').scale.getExtent();
    const y = coordinate.getAxis('y').scale.getExtent();
    const { series, dataZoom: [zoom] } = chart.getOption();
    return { ratio: (rect.width / (x[1] - x[0])) / (rect.height / (y[1] - y[0])),
      zoom: zoom.end - zoom.start,
      ellipses: series.filter(item => item?.type === 'line').length,
      outside: series.flatMap(item => item?.data || []).filter(point => {
        const pixel = chart.convertToPixel({ gridIndex: 0 }, point.slice(0, 2));
        return pixel[0] < rect.x - 1 || pixel[0] > rect.x + rect.width + 1 || pixel[1] < rect.y - 1 || pixel[1] > rect.y + rect.height + 1;
      }).length };
  });
}

async function stylePanelOverflow(panel) {
  return panel.evaluate(element => {
    const viewport = { left: 0, right: document.documentElement.clientWidth };
    const bounds = element.getBoundingClientRect();
    const outside = (box, container) => box.left < container.left - 1 || box.right > container.right + 1;
    return [
      ...(outside(bounds, viewport) ? ['更多图形样式设置'] : []),
      ...Array.from(element.querySelectorAll('button, input:not([aria-hidden="true"]), label'))
        .filter(control => outside(control.getBoundingClientRect(), bounds))
        .map(control => control.getAttribute('aria-label') || control.textContent),
    ];
  });
}

async function selectChoice(page, field, choice) {
  await page.getByRole('combobox', { name: field, exact: true }).click();
  await page.getByRole('option', { name: choice, exact: true }).click();
}

for (const kind of ['pca', 'pcoa']) {
  test(`${kind}: preview, apply, style, resize and full SVG export`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.setViewportSize({ width: 2400, height: 1100 });
    await page.goto(`/analysis/abundance?dataset=ad-nc-species&chart=${kind}`);
    await expect(page.locator('.ordination-chart__surface canvas')).toBeVisible();
    await expect(page.getByRole('region', { name: '物种筛选工作区' })).toBeVisible();
    await expect(page.locator('.abundance-head').getByRole('group', { name: '图形样式', exact: true })).toBeVisible();
    await expect(page.getByRole('toolbar', { name: '图形缩放与导航' })).toBeVisible();
    await expect(page.getByText(/当前条件已应用/)).toBeVisible();
    const filters = page.getByRole('region', { name: '物种筛选工作区' });
    const showFilters = filters.getByRole('button', { name: '筛选与明细' });
    await expect(showFilters).toHaveAttribute('aria-expanded', 'false');
    await expect(filters.getByRole('combobox', { name: '物种范围' })).toBeHidden();
    await expect(filters.locator('.ordination-filter__summary')).toContainText('全部样本');
    expect((await filters.boundingBox()).height).toBeLessThan(60);
    expect((await page.locator('.ordination-chart__surface').boundingBox()).y).toBeLessThan(420);
    await expect.poll(async () => (await geometry(page)).ratio).toBeCloseTo(1, 3);
    expect((await geometry(page)).outside).toBe(0);
    const requests = [];
    page.on('request', request => { if (request.url().endsWith(`/projections/${kind}`)) requests.push(request); });
    await showFilters.click();
    await selectChoice(page, '物种范围', '自定义筛选');
    await page.getByRole('spinbutton', { name: '单样本最低相对丰度（%）' }).fill('0.01');
    await page.getByRole('spinbutton', { name: '最低样本比例（%）' }).fill('10');
    await expect(page.getByText(/条件尚未应用/)).toBeVisible();
    await filters.getByRole('button', { name: '收起筛选' }).click();
    await expect(page.getByText(/条件尚未应用/)).toBeVisible();
    await showFilters.click();
    await expect(page.getByRole('spinbutton', { name: '最低样本比例（%）' })).toHaveValue('10');
    expect(requests).toHaveLength(0);
    await page.getByRole('spinbutton', { name: '最低样本比例（%）' }).fill('');
    await expect(page.getByRole('button', { name: '应用筛选并重新计算' })).toBeDisabled();
    await page.getByRole('spinbutton', { name: '最低样本比例（%）' }).fill('10');
    await page.getByRole('button', { name: '应用筛选并重新计算' }).click();
    await expect(page.getByText(/当前条件已应用/)).toBeVisible();
    await expect(showFilters).toHaveAttribute('aria-expanded', 'false');
    await expect(filters.getByText('自定义 · 0.01% / 10% 样本')).toBeVisible();
    await expect.poll(() => requests.length).toBeGreaterThan(0);
    const appliedCount = requests.length;
    const drawing = page.locator('.ordination-chart__surface .echarts-for-react');
    await expect.poll(async () => (await geometry(page)).ratio).toBeCloseTo(1, 3);
    await drawing.evaluate(element => {
      let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))], chart;
      while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
      element.renderedAspectRatios = [];
      chart.on('rendered', () => {
        const [x0, y0] = chart.convertToPixel({ gridIndex: 0 }, [0, 0]);
        const [x1, y1] = chart.convertToPixel({ gridIndex: 0 }, [1, 1]);
        element.renderedAspectRatios.push(Math.abs((x1 - x0) / (y1 - y0)));
      });
    });
    const palette = page.getByRole('button', { name: '配色', exact: true });
    await expect(palette).toHaveText(/红 \/ 绿/);
    await palette.click();
    const paletteList = page.getByRole('listbox', { name: '配色系列', exact: true });
    await expect(paletteList.getByRole('option')).toHaveCount(8);
    await paletteList.getByRole('option', { name: '金黄 / 深蓝', exact: true }).click();
    const ellipses = (await geometry(page)).ellipses;
    expect(ellipses).toBeGreaterThan(0);
    const ellipseSwitch = page.getByRole('switch', { name: '95% 分布椭圆' });
    await ellipseSwitch.click();
    await expect.poll(async () => (await geometry(page)).ellipses).toBe(0);
    await ellipseSwitch.click();
    await expect.poll(async () => (await geometry(page)).ellipses).toBe(ellipses);
    await page.getByRole('button', { name: '放大图形', exact: true }).click();
    await expect.poll(async () => (await geometry(page)).zoom).toBeCloseTo(80);
    await expect(page.getByRole('textbox', { name: '图形缩放比例' })).toHaveValue('125');
    const styleControls = page.getByRole('group', { name: '图形样式', exact: true });
    const moreSettings = styleControls.getByRole('button', { name: '更多设置' });
    await moreSettings.click();
    const pointSize = page.getByRole('slider', { name: '点大小', exact: true });
    await pointSize.press('ArrowRight');
    await pointSize.press('ArrowRight');
    await expect(pointSize).toHaveValue('10');
    await pointSize.press('Escape');
    const styleRatios = await drawing.evaluate(element => element.renderedAspectRatios.slice());
    expect(styleRatios.length).toBeGreaterThan(3);
    expect(styleRatios.every(ratio => Number.isFinite(ratio) && Math.abs(ratio - 1) < .002), JSON.stringify(styleRatios)).toBe(true);
    await page.setViewportSize({ width: 820, height: 1000 });
    await expect.poll(async () => Math.abs((await geometry(page)).ratio - 1)).toBeLessThan(.015);
    await page.setViewportSize({ width: 1440, height: 1100 });
    await expect.poll(async () => (await geometry(page)).zoom).toBeCloseTo(80);
    await page.getByRole('button', { name: '适应视口' }).click();
    expect(requests).toHaveLength(appliedCount);
    await expect.poll(async () => (await geometry(page)).ratio).toBeCloseTo(1, 3);
    expect((await geometry(page)).outside).toBe(0);
    const ratios = await drawing.evaluate(element => element.renderedAspectRatios);
    expect(ratios.every(ratio => Number.isFinite(ratio) && Math.abs(ratio - 1) < .015), JSON.stringify(ratios)).toBe(true);
    const axes = page.getByRole('combobox', { name: '坐标轴组合' });
    if (await axes.count()) {
      const prefix = kind === 'pca' ? 'PC' : 'Axis';
      await selectChoice(page, '坐标轴组合', `${prefix} 1 / 3`);
      await selectChoice(page, '坐标轴组合', `${prefix} 1 / 2`);
    }
    expect(requests).toHaveLength(appliedCount);
    const exportTrigger = page.getByRole('button', { name: '导出与复现', exact: true });
    await exportTrigger.click();
    const downloadEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: '下载 SVG 图像', exact: true }).click();
    const svg = await readFile(await (await downloadEvent).path(), 'utf8');
    expect(svg).toContain('<svg');
    expect(svg).toContain('width="1200"');
    expect(svg).toContain('height="800"');
    expect(svg).toContain(kind === 'pca' ? 'PCA · 8 个样本' : 'PCoA · 8 个样本');
    expect(svg).toContain(kind === 'pca' ? 'PC 1' : 'Axis 1');
    expect(svg.toLowerCase()).toContain('#ddaa33');
    expect(svg.toLowerCase()).toContain('#004488');
    const visibleAd = await drawing.evaluate(element => {
      let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))], chart;
      while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
      const model = chart.getModel();
      const activeAd = () => model.getSeriesByName('AD').filter(series => !model.isSeriesFiltered(series)).map(series => series.subType).sort();
      const before = activeAd();
      chart.dispatchAction({ type: 'legendUnSelect', name: 'AD' });
      return { before, after: activeAd() };
    });
    expect(visibleAd).toEqual({ before: ['line', 'scatter'], after: [] });
    await exportTrigger.click();
    const jsonDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出坐标、筛选明细与参数' }).click();
    const result = JSON.parse(await readFile(await (await jsonDownload).path(), 'utf8'));
    expect(result.featureSelection.preset).toBe('custom');
    expect(result.filterAudit).toHaveLength(4);
    expect(result.points).toHaveLength(8);
    expect(result.provenance.datasetRevision).toBeTruthy();
    expect(result.methodVersion).toContain('ordination-filter-v3');
    expect(result.view.visibleGroups).toEqual(['NC']);
    expect(result.view).toMatchObject({ palette: 'tol-high-contrast', groupColors: { AD: '#ddaa33', NC: '#004488' } });
    await moreSettings.click();
    const stylePanel = styleControls.getByRole('dialog', { name: '更多图形样式设置' });
    for (const width of [1440, 820, 390]) {
      await page.setViewportSize({ width, height: 1100 });
      const tools = page.getByRole('button', { name: '图表工具', expanded: false });
      if (await tools.isVisible()) {
        await tools.click();
        await expect(stylePanel).toBeHidden();
        await moreSettings.click();
      }
      await moreSettings.scrollIntoViewIfNeeded();
      await expect.poll(() => stylePanelOverflow(stylePanel), { message: `Style panel at ${width}px` }).toEqual([]);
    }
    await stylePanel.getByRole('slider', { name: '点透明度' }).press('Home');
    await expect(stylePanel.getByRole('slider', { name: '点透明度' })).toHaveValue('0.1');
    await stylePanel.getByRole('combobox', { name: '椭圆线型' }).click();
    await page.getByRole('option', { name: '实线' }).click();
    await expect(stylePanel.getByRole('combobox', { name: '椭圆线型' })).toHaveText(/实线/);
    await page.setViewportSize({ width: 1440, height: 1100 });
    await styleControls.getByRole('textbox', { name: '图标题' }).fill('排序结果 · AD 与 NC');
    const customTitle = await drawing.evaluate(element => {
      let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber$'))], chart;
      while (fiber && !chart) { chart = fiber.stateNode?.getEchartsInstance?.(); fiber = fiber.return; }
      return chart.getOption().title[0].text;
    });
    expect(customTitle).toBe('排序结果 · AD 与 NC');
    await moreSettings.press('Escape');
    await exportTrigger.click();
    await page.getByRole('group', { name: '图像格式' }).getByRole('button', { name: /PNG/ }).click();
    const pngEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: '下载 PNG 图像', exact: true }).click();
    const png = await readFile(await (await pngEvent).path());
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(2400);
    expect(png.readUInt32BE(20)).toBe(1600);
    const previousCount = requests.length;
    await showFilters.click();
    await page.getByRole('button', { name: 'AD 组', exact: true }).click();
    await selectChoice(page, '物种范围', '全部可用物种');
    await expect(page.getByText(/条件尚未应用/)).toBeVisible();
    await expect(filters.getByRole('list', { name: '筛选预览' })).toContainText('有效样本 4 / 4');
    expect(requests).toHaveLength(previousCount);
    await page.getByRole('button', { name: '应用筛选并重新计算' }).click();
    await expect.poll(() => requests.length).toBe(previousCount + 1);
    expect(requests.at(-1).postDataJSON()).toMatchObject({
      scope: { mode: 'group', groups: ['AD'] },
      parameters: { filterPreset: 'unfiltered' },
    });
    await expect(filters.getByRole('list', { name: '筛选统计' })).toContainText('有效样本 4 / 4');
    await expect(filters.locator('.ordination-filter__summary')).toContainText('AD 组');
    await showFilters.click();
    await page.getByRole('button', { name: '全部样本', exact: true }).click();
    await page.getByRole('button', { name: '应用筛选并重新计算' }).click();
    await expect(filters.getByRole('list', { name: '筛选统计' })).toContainText('有效样本 8 / 8');
    await page.getByText('方法与读图', { exact: true }).click();
    await expect(page.getByRole('dialog', { name: '方法与读图' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('.chart-plain--ordination').screenshot({ path: test.info().outputPath(`opt002-${kind}-controls.png`) });
    await page.locator('.ordination-chart__surface').screenshot({ path: test.info().outputPath(`opt002-${kind}-desktop.png`) });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.ordination-chart__surface canvas')).toBeVisible();
    await page.locator('.chart-plain--ordination').screenshot({ path: test.info().outputPath(`opt002-${kind}-mobile.png`) });
    expect(errors).toEqual([]);
  });
}
