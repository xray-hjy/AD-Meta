import { downloadImage } from './chartExports';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test.skip(process.env.AD_META_E2E_PHYLUM !== '1', 'Run with AD_META_E2E_PHYLUM=1 to prepare the declared relative-abundance fixture.');

const URL = '/analysis/abundance?dataset=ad-nc-species&chart=phylum';
const views = ['分组条形图', '分组堆叠柱状图', '样本堆叠柱状图', '门级丰度热图', '分布箱线图', '均值差点图'];

test('phylum overview, all six views, matching exports and responsive details', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1550, height: 1100 });
  await page.goto(URL);
  await expect(page).toHaveURL(/chart=phylum/);
  await expect(page).toHaveTitle(/微脑|AD|Meta/i);
  await expect(page.getByRole('region', { name: '可视化总览' })).toBeVisible();
  await expect(page.getByRole('region', { name: '可视化总览' }).getByRole('button')).toHaveCount(6);
  await expect(page.getByText(/当前未发生合并，显示全部可用门/)).toBeVisible();
  await expect(page.getByLabel('显示组成项')).toHaveCount(0);
  await page.locator('.phylum-workspace').screenshot({ path: test.info().outputPath('opt003-overview.png') });
  const nav = page.getByRole('navigation', { name: '门级图形切换' });
  const toolbar = page.locator('.community-chart-section > .result-section__bar');
  const preview = page.getByLabel('全局预览', { exact: true });
  for (const name of views) {
    await nav.getByRole('button', { name, exact: true }).click();
    await expect(nav.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('当前图表数据（只读）', { exact: true })).toBeVisible();
    const palette = toolbar.getByRole('button', { name: '配色方案', exact: true });
    await palette.click();
    const paletteName = name === '门级丰度热图' ? 'Viridis' : 'NPG';
    await page.getByRole('option', { name: new RegExp(paletteName) }).click();
    await expect(palette).toContainText(paletteName);
    const hasPreview = ['样本堆叠柱状图', '门级丰度热图'].includes(name);
    await expect(preview).toHaveCount(hasPreview ? 1 : 0);
    await expect(page.getByRole('button', { name: '收起全局预览' })).toHaveCount(hasPreview ? 1 : 0);
    await expect(page.getByRole('toolbar', { name: '图形缩放与导航' })).toHaveCount(hasPreview || name === '分组条形图' ? 1 : 0);
    if (name !== '分组条形图') await expect(page.locator('.phylum-workspace canvas').first()).toBeVisible();
  }
  await nav.getByRole('button', { name: '样本堆叠柱状图', exact: true }).click();
  await expect(toolbar.getByRole('switch', { name: '色觉友好配色' })).toBeVisible();
  await expect(toolbar.getByRole('switch', { name: '图例' })).toBeVisible();
  await expect(toolbar.getByRole('switch', { name: '数值标签' })).toBeVisible();
  await expect(toolbar.getByRole('combobox', { name: '样本排序' })).toBeVisible();
  await page.getByText('当前图表数据（只读）', { exact: true }).click();
  const table = page.getByRole('region', { name: '门级图表只读数据' });
  await expect(table).toBeVisible();
  await expect(table.getByText('Rare fixture', { exact: true }).first()).toBeVisible();
  const csvEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出当前图表全部数据 CSV' }).click();
  const csv = await readFile(await (await csvEvent).path(), 'utf8');
  expect(csv.split('\r\n')).toHaveLength(41); // 8 samples × 5 phyla + header
  expect(csv).toContain('1e-8'); // nonzero percentage, not rounded to 0
  const svgEvent = downloadImage(page, '导出完整门级图像', 'SVG', page);
  const svg = await readFile(await (await svgEvent).path(), 'utf8');
  expect(svg).toContain('<svg');
  expect(svg).toContain('CRR900001');
  expect(svg).toContain('CRR900008');
  expect(svg.toLowerCase()).toContain('#e64b35');
  await toolbar.getByRole('button', { name: '更多设置', exact: true }).click();
  await expect(toolbar.getByRole('spinbutton', { name: '图表字号' })).toBeVisible();
  await expect(toolbar.getByRole('combobox', { name: '排序门' })).toBeVisible();
  await toolbar.screenshot({ path: test.info().outputPath('phylum-sample-toolbar.png') });
  await page.keyboard.press('Escape');
  const pngEvent = downloadImage(page, '导出完整门级图像', 'PNG');
  const png = await readFile(await (await pngEvent).path());
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  await page.getByText('查看筛选与合并明细', { exact: true }).click();
  await expect(page.getByRole('tab', { name: '合并明细', exact: true })).toBeVisible();
  await page.getByText('查看参与样本（8）', { exact: true }).click();
  await page.getByRole('combobox', { name: '参与样本分组', exact: true }).selectOption('NC');
  await expect(page.locator('.projection-samples__meta')).toContainText('共 4 个');
  await page.getByRole('searchbox', { name: '搜索参与样本' }).fill('900008');
  await expect(page.locator('.projection-samples__meta')).toContainText('共 1 个');
  await page.locator('.projection-audit--composition').screenshot({ path: test.info().outputPath('opt003-details.png') });
  await nav.getByRole('button', { name: '门级丰度热图', exact: true }).click();
  await page.getByRole('combobox', { name: '颜色尺度' }).click();
  await page.getByRole('option', { name: 'log10(1 + 显示丰度)', exact: true }).click();
  await page.getByText('门级组成口径与显示说明', { exact: true }).click();
  await expect(page.getByText(/颜色表示log10/)).toBeVisible();
  await page.locator('.phylum-workspace').screenshot({ path: test.info().outputPath('opt003-heatmap.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.phylum-workspace canvas').first()).toBeVisible();
  await toolbar.getByRole('button', { name: '配色方案', exact: true }).click();
  const palettes = page.getByRole('listbox', { name: '配色方案系列' });
  const paletteBounds = await palettes.boundingBox();
  expect(paletteBounds.x).toBeGreaterThanOrEqual(0);
  expect(paletteBounds.x + paletteBounds.width).toBeLessThanOrEqual(390);
  await palettes.getByRole('option', { name: 'Cividis', exact: true }).click();
  await expect(toolbar.getByRole('button', { name: '配色方案', exact: true })).toContainText('Cividis');
  const scroll = await page.getByRole('region', { name: '门级图形画布，窄屏可左右滚动' }).evaluate(element => ({ width: element.clientWidth, content: element.scrollWidth }));
  expect(scroll.content).toBeGreaterThan(scroll.width);
  await page.locator('.phylum-workspace').screenshot({ path: test.info().outputPath('opt003-mobile.png') });
  expect(errors).toEqual([]);
});

test('explicit merge restores completely and single-group incompatibility is explained', async ({ page }) => {
  await page.goto(URL);
  await page.getByRole('combobox', { name: '合并低丰度项', exact: true }).click();
  // StyledSelect implements the shared listbox.
  await page.getByRole('option', { name: '主动合并：样本平均相对丰度 <0.01%', exact: true }).click();
  await expect(page.getByText(/已主动合并 2 个门/)).toBeVisible();
  const nav = page.getByRole('navigation', { name: '门级图形切换' });
  await nav.getByRole('button', { name: '样本堆叠柱状图', exact: true }).click();
  await page.getByText('完整门级结果下载（独立于图形与合并）', { exact: true }).click();
  const fullEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: '下载完整样本级门丰度 CSV', exact: true }).click();
  const full = await readFile(await (await fullEvent).path(), 'utf8');
  expect(full).toContain('Rare fixture');
  expect(full).toContain('Unclassified');
  expect(full.split('\r\n')).toHaveLength(41);
  await page.getByRole('combobox', { name: '合并低丰度项', exact: true }).click();
  await page.getByRole('option', { name: '不合并（显示全部门）', exact: true }).click();
  await expect(page.getByText(/当前未发生合并，显示全部可用门/)).toBeVisible();
  await page.getByRole('button', { name: 'AD 组', exact: true }).click();
  await expect(page.locator('details[aria-label="门级组成口径与显示说明"] > summary')).toContainText('4 个样本');
  await nav.getByRole('button', { name: '均值差点图', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '当前范围需同时包含 AD 和 NC' })).toBeVisible();
  await nav.getByRole('button', { name: '分组条形图', exact: true }).click();
  await page.getByRole('checkbox', { name: '低丰度聚焦', exact: true }).check();
  await expect(page.getByRole('status').filter({ hasText: '当前范围 0–1%' })).toBeVisible();
  await nav.getByRole('button', { name: '门级丰度热图', exact: true }).click();
  await expect(page.getByText(/低丰度聚焦仅适用于分组条形图/)).toBeVisible();
});

test('185-sample browsing and export include the complete matrix', async ({ page }) => {
  // Controlled rendering load; deliberately labelled synthetic, not a research cohort.
  await page.addInitScript(() => {
    window.phylumTextBounds = new WeakMap();
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      if (this.canvas.closest('.phylum-workspace')) {
        const metrics = this.measureText(text);
        const { b, d, f } = this.getTransform();
        const corners = [
          x - metrics.actualBoundingBoxLeft, x + metrics.actualBoundingBoxRight,
        ].flatMap(px => [y - metrics.actualBoundingBoxAscent, y + metrics.actualBoundingBoxDescent]
          .map(py => b * px + d * py + f));
        const labels = window.phylumTextBounds.get(this.canvas) || new Map();
        labels.set(text, [Math.min(...corners), Math.max(...corners)]);
        window.phylumTextBounds.set(this.canvas, labels);
      }
      return fillText.call(this, text, x, y, ...rest);
    };
  });
  await page.route('**/projections/composition', async route => {
    const response = await route.fetch();
    const body = await response.json();
    const source = body.payload.sourceSamples;
    const samples = Array.from({ length: 185 }, (_, index) => {
      const row = source[index % source.length];
      const total = Object.values(row.values).reduce((sum, value) => sum + value, 0);
      return { ...row, sample: `SyntheticLarge_${String(index + 1).padStart(3, '0')}`,
        values: Object.fromEntries(Object.entries(row.values).map(([key, value]) => [key, value * 1.000001 / total])) };
    });
    const additionalFeatures = [
      'Proteobacteria', 'Verrucomicrobia', 'Fusobacteria', 'Synergistetes', 'Euryarchaeota',
      'Candidatus Saccharibacteria', 'Candidatus Melainabacteria', 'Tenericutes', 'Lentisphaerae',
      'Ascomycota', 'Elusimicrobia', 'Candidatus Cloacimonetes', 'Planctomycetes', 'Cyanobacteria',
    ];
    for (const name of additionalFeatures) {
      const feature = `${name} fixture`;
      body.payload.items.push({ feature, values: {} });
      body.payload.sourceItems.push({ feature, values: {} });
      for (const sample of samples) sample.values[feature] = 0;
    }
    const groupCounts = samples.reduce((counts, row) => ({ ...counts, [row.group]: (counts[row.group] || 0) + 1 }), {});
    body.payload.samples = samples;
    body.payload.sourceSamples = samples;
    body.payload.semantics.sampleCount = 185;
    body.payload.semantics.groupCounts = groupCounts;
    body.payload.semantics.sampleTotalMinimum = 1.000001;
    body.payload.semantics.sampleTotalMaximum = 1.000001;
    for (const item of [...body.payload.items, ...body.payload.sourceItems]) {
      for (const group of Object.keys(groupCounts)) item.values[group] = samples.filter(row => row.group === group).reduce((sum, row) => sum + row.values[item.feature], 0) / groupCounts[group];
    }
    Object.assign(body.projection, { sampleCount: 185, groupCounts });
    await route.fulfill({ response, json: body });
  });
  await page.setViewportSize({ width: 1500, height: 1100 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(URL);
  const nav = page.getByRole('navigation', { name: '门级图形切换' });
  const canvas = page.locator('.phylum-workspace canvas').first();
  const viewport = page.locator('.echart-data-zoom-viewport__layout');
  const previewLayout = () => viewport.evaluate(element => {
    const chartViewport = element.querySelector('.chart-viewport');
    const chart = chartViewport.getBoundingClientRect();
    const range = element.querySelector('.echart-data-zoom-viewport__range').getBoundingClientRect();
    const panel = element.querySelector('.chart-navigation-shell').getBoundingClientRect();
    const side = element.dataset.navigationPlacement === 'side';
    return {
      width: panel.width,
      gap: side ? panel.left - chart.right : panel.top - Math.max(chart.bottom, range.bottom),
      overflow: chartViewport.scrollWidth - chartViewport.clientWidth,
    };
  });
  const checkPreviewGap = async placement => {
    await expect(viewport).toHaveAttribute('data-navigation-placement', placement);
    await expect.poll(async () => (await previewLayout()).gap).toBeGreaterThanOrEqual(7);
    if (placement === 'side') await expect.poll(previewLayout).toMatchObject({ overflow: 0 });
  };
  const paintedBounds = () => canvas.evaluate(element => ({
    height: element.height,
    labels: Object.fromEntries(Array.from(element.parentElement.querySelectorAll('canvas'))
      .flatMap(layer => Array.from(window.phylumTextBounds.get(layer) || []))),
  }));
  const checkStackedHeader = async () => {
    await expect.poll(async () => {
      const { labels } = await paintedBounds();
      const subtitle = Object.keys(labels).find(text => text.startsWith('185 个样本 · 19 个显示门类'));
      return labels.Actinomycetota?.[0] - labels[subtitle]?.[1];
    }).toBeGreaterThanOrEqual(14);
    const { labels } = await paintedBounds();
    expect(labels['100']).toBeDefined();
    expect(labels['120']).toBeUndefined();
  };
  const checkLabelGap = async (sliderBottom) => {
    await expect.poll(async () => {
      const { height, labels } = await paintedBounds();
      const sampleLabels = Object.entries(labels).filter(([text]) => text.startsWith('SyntheticLarge_'));
      return sampleLabels.length ? height - sliderBottom - 32 - Math.max(...sampleLabels.map(([, bounds]) => bounds[1])) : 0;
    }).toBeGreaterThanOrEqual(12);
  };
  await nav.getByRole('button', { name: '分组堆叠柱状图', exact: true }).click();
  await checkStackedHeader();
  await nav.getByRole('button', { name: '样本堆叠柱状图', exact: true }).click();
  await expect(canvas).toBeVisible();
  await checkStackedHeader();
  await checkLabelGap(18);
  const preview = page.getByLabel('全局预览', { exact: true });
  const range = page.locator('.echart-data-zoom-viewport__range');
  await checkPreviewGap('side');
  const sidebarPreviewWidth = (await previewLayout()).width;
  await expect(range).toHaveText('1–40 / 185 个样本');
  const right = preview.getByRole('button', { name: '向右平移' });
  const thumb = preview.getByRole('button', { name: '图内拖动模式' });
  const start = async () => Number(await preview.getByTestId('minimap-view').getAttribute('x'));
  const center = async locator => {
    await locator.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await locator.boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    return { x: x + width / 2, y: y + height / 2 };
  };
  await right.click();
  await expect(range).not.toHaveText('1–40 / 185 个样本');
  const afterTap = await start();
  await center(right);
  await page.mouse.down();
  await expect.poll(start).toBeGreaterThan(afterTap + 9);
  await page.mouse.up();
  const afterHold = await start();
  const stick = await center(thumb);
  await page.mouse.down();
  await page.mouse.move(stick.x + 18, stick.y);
  await expect.poll(start).toBeGreaterThan(afterHold + 3);
  await page.mouse.up();
  await expect(thumb).toHaveAttribute('aria-pressed', 'false');
  await expect(thumb).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  const minimap = preview.getByRole('img', { name: /完整图形/ });
  const bounds = await minimap.boundingBox();
  await minimap.click({ position: { x: bounds.width * .95, y: bounds.height / 2 } });
  await expect(range).toHaveText('146–185 / 185 个样本');
  await thumb.click();
  await expect(thumb).toHaveAttribute('aria-pressed', 'true');
  const rightEdge = await start();
  await canvas.scrollIntoViewIfNeeded();
  const plot = await canvas.boundingBox();
  await page.mouse.move(plot.x + plot.width * .4, plot.y + plot.height * .4);
  await page.mouse.down();
  await page.mouse.move(plot.x + plot.width * .62, plot.y + plot.height * .4, { steps: 10 });
  await page.mouse.up();
  await expect.poll(start).toBeLessThan(rightEdge - 1);
  const draggedRange = await range.textContent();
  await preview.getByRole('button', { name: '收起全局预览' }).click();
  const orb = preview.getByRole('button', { name: '展开全局预览' });
  await expect(orb).toBeFocused();
  await orb.click();
  await expect(preview.getByRole('button', { name: '图内拖动模式' })).toHaveAttribute('aria-pressed', 'true');
  await expect(range).toHaveText(draggedRange);
  await page.getByRole('button', { name: '收起导航栏' }).click();
  await expect.poll(async () => (await previewLayout()).width).toBeGreaterThan(sidebarPreviewWidth);
  await checkPreviewGap('side');
  await expect(range).toHaveText(draggedRange);
  await page.getByRole('button', { name: '展开导航栏' }).click();
  await expect.poll(async () => (await previewLayout()).width).toBeCloseTo(sidebarPreviewWidth, 0);
  await expect(range).toHaveText(draggedRange);
  const zoom = page.getByRole('toolbar', { name: '图形缩放与导航' });
  await zoom.getByRole('button', { name: '适应视口' }).click();
  await expect(range).toHaveText('1–185 / 185 个样本');
  await zoom.getByRole('button', { name: '适应宽度' }).click();
  await expect(zoom.getByRole('button', { name: '适应宽度' })).toHaveAttribute('aria-pressed', 'true');
  await zoom.getByRole('button', { name: '原始大小' }).click();
  await expect(zoom.getByRole('textbox', { name: '图形缩放比例' })).toHaveValue('100');
  await expect(range).not.toHaveText('1–185 / 185 个样本');
  await zoom.getByRole('slider', { name: '缩放滑动条' }).press('End');
  await expect(range).toHaveText(/^(\d+)–\1 \/ 185 个样本$/);
  expect(Number(await preview.getByTestId('minimap-view').getAttribute('width'))).toBeGreaterThan(0);
  await page.locator('.community-chart-section').screenshot({ path: test.info().outputPath('phylum-sample-preview.png') });
  await page.getByText('完整门级结果下载（独立于图形与合并）', { exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '下载完整样本级门丰度 CSV', exact: true }).click();
  const csv = await readFile(await (await download).path(), 'utf8');
  expect(csv.split('\r\n')).toHaveLength(1 + 185 * 19);
  expect(csv).toContain('SyntheticLarge_185');
  await nav.getByRole('button', { name: '门级丰度热图', exact: true }).click();
  await expect(page.locator('.phylum-workspace canvas').first()).toBeVisible();
  await expect(range).toHaveText('1–40 / 185 个样本');
  await checkLabelGap(18);
  await expect.poll(async () => {
    const { labels } = await paintedBounds();
    const subtitle = Object.keys(labels).find(text => text.startsWith('185 个样本 · 19 个显示门类'));
    return labels['丰度%']?.[0] - labels[subtitle]?.[1];
  }).toBeGreaterThanOrEqual(6);
  await checkPreviewGap('side');
  const heatmapBounds = await minimap.boundingBox();
  await minimap.click({ position: { x: heatmapBounds.width * .95, y: heatmapBounds.height / 2 } });
  await expect(range).toHaveText('146–185 / 185 个样本');
  await page.locator('.phylum-workspace').screenshot({ path: test.info().outputPath('opt003-large-synthetic.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await checkPreviewGap('bottom');
  await expect(range).toHaveText('146–185 / 185 个样本');
  await page.getByRole('button', { name: '更多设置' }).click();
  await page.getByRole('spinbutton', { name: '图表字号' }).fill('18');
  await checkLabelGap(18);
});
