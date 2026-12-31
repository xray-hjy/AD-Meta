import { downloadImage, openImageExport } from './chartExports';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const URL = '/analysis/abundance?dataset=ad-nc-species&chart=boxplot';

async function chooseOption(page, control, option, scope = page) {
  await scope.getByRole('combobox', { name: control, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('species lookup keeps its size and retains inactive results while paging', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 760 });
  const reviewReason = '当前分类为 MetaPhlAn GGB 占位标识，暂无可核对的命名菌属。';
  await page.route('**/species-mappings', route => route.fulfill({ json: {
    referenceRevision: 'gmrepo-test-fixture',
    items: Object.fromEntries(route.request().postDataJSON().subjectIds.map(id => [id, id === 'page-feature-0'
      ? { status: 'needs_review', reason: reviewReason } : { status: 'no_reference_match' }])),
  } }));
  let finishPage;
  const loadingPage = new Promise(resolve => { finishPage = resolve; });
  await page.route('**/features/query', async route => {
    const { offset, limit } = route.request().postDataJSON();
    if (offset > 0) await loadingPage;
    const items = Array.from({ length: Math.min(limit, 26 - offset) }, (_, index) => ({
      featureId: `page-feature-${offset + index}`, shortName: `物种 ${offset + index + 1}`,
    }));
    await route.fulfill({ json: { total: 26, items } });
  });
  await page.goto(URL);
  await page.getByRole('button', { name: '查找物种', exact: true }).click();
  const lookup = page.getByRole('dialog', { name: '查找物种', exact: true });
  const rows = lookup.locator('.boxplot-lookup__rows');
  await expect(rows.getByRole('listitem')).toHaveCount(25);
  const bounds = await lookup.boundingBox();
  const row = rows.getByRole('listitem').first();
  const review = row.getByRole('button', { name: '分类待核查，查看原因' });
  await expect(review).toBeVisible();
  const rowHeight = (await row.boundingBox()).height;
  await review.click();
  const explanation = lookup.getByRole('dialog', { name: '分类待核查', exact: true });
  await expect(explanation.getByText(reviewReason)).toBeVisible();
  expect((await row.boundingBox()).height).toBe(rowHeight);
  expect(await lookup.boundingBox()).toEqual(bounds);
  await page.keyboard.press('Escape');
  await expect(explanation).toHaveCount(0);
  await expect(lookup).toBeVisible();
  await expect(review).toBeFocused();
  try {
    await lookup.getByRole('button', { name: '下一页', exact: true }).click();
    await expect(lookup.getByText('正在加载第 2 页…', { exact: true })).toBeVisible();
    await expect(rows).toHaveAttribute('inert', '');
    await expect(rows).toContainText('物种 25');
    expect(await lookup.boundingBox()).toEqual(bounds);
  } finally {
    finishPage();
  }
  await expect(rows.getByRole('listitem')).toHaveCount(1);
  await expect(rows.getByRole('listitem')).toContainText('物种 26');
  expect(await lookup.boundingBox()).toEqual(bounds);
});

test('species lookup combines GMrepo reference status with search and restarts filtered pagination', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 760 });
  const entries = Array.from({ length: 28 }, (_, index) => ({
    featureId: String(990000 + index), shortName: `筛选物种 ${index + 1}`,
  }));
  const statusOf = id => Number(id) >= 990026 ? 'needs_review' : 'no_reference_match';
  const reason = '命名菌属尚需核查。';
  await page.route('**/species-mappings', route => route.fulfill({ json: {
    referenceRevision: 'gmrepo-test-fixture',
    items: Object.fromEntries(route.request().postDataJSON().subjectIds.map(id => [id, { status: 'pending' }])),
  } }));
  await page.route('**/features/query', route => {
    const { offset, limit, query, gmrepoReferenceStatus } = route.request().postDataJSON();
    const matches = entries.filter(item => item.shortName.includes(query)
      && (!gmrepoReferenceStatus || statusOf(item.featureId) === gmrepoReferenceStatus));
    const items = matches.slice(offset, offset + limit);
    return route.fulfill({ json: {
      total: matches.length,
      items,
      ...(gmrepoReferenceStatus ? { gmrepoMappings: {
        referenceRevision: 'gmrepo-test-fixture',
        items: Object.fromEntries(items.map(({ featureId }) => [featureId, { status: statusOf(featureId), reason }])),
      } } : {}),
    } });
  });

  await page.goto(URL);
  await page.getByRole('button', { name: '查找物种', exact: true }).click();
  const lookup = page.getByRole('dialog', { name: '查找物种', exact: true });
  const rows = lookup.getByRole('listitem');
  await expect(rows).toHaveCount(25);
  await lookup.getByRole('button', { name: '下一页', exact: true }).click();
  await expect(rows).toHaveCount(3);

  const filterRequest = page.waitForRequest(request => request.url().endsWith('/features/query')
    && request.postDataJSON()?.gmrepoReferenceStatus === 'needs_review');
  await chooseOption(page, 'GMrepo 参考', '分类待核查', lookup);
  expect((await filterRequest).postDataJSON().offset).toBe(0);
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('筛选物种 27');
  await expect(rows.last()).toContainText('筛选物种 28');
  await expect(lookup.getByText('2 个匹配结果', { exact: true })).toBeVisible();
  await expect(rows.getByRole('button', { name: '分类待核查，查看原因' })).toHaveCount(2);

  await chooseOption(page, '对象池状态', '未纳入对象池', lookup);
  const searchRequest = page.waitForRequest(request => request.url().endsWith('/features/query')
    && request.postDataJSON()?.query === '筛选物种 28');
  await lookup.getByRole('searchbox', { name: '搜索物种' }).fill('筛选物种 28');
  expect((await searchRequest).postDataJSON()).toMatchObject({
    gmrepoReferenceStatus: 'needs_review', excludeFeatureIds: expect.any(Array), offset: 0,
  });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('筛选物种 28');
});

test('species lookup locates a later facet, searches the full catalog and stages additions in the shared pool', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.route('**/species-mappings', route => route.fulfill({ json: {
    referenceRevision: 'gmrepo-test-fixture',
    items: Object.fromEntries(route.request().postDataJSON().subjectIds.map(id => [id, {
      status: 'mapped', genusId: 'NCBI:816', genusName: 'Bacteroides', reason: '',
    }])),
  } }));
  await page.goto(URL);
  await chooseOption(page, '每页物种数', '2 个');
  const trigger = page.getByRole('button', { name: '查找物种', exact: true });
  const lookup = page.getByRole('dialog', { name: '查找物种', exact: true });
  const results = lookup.getByRole('list', { name: '物种查询结果' });
  const rows = results.getByRole('listitem');
  const pool = page.getByRole('complementary', { name: '研究对象工作区' });
  const poolRows = pool.getByRole('list', { name: '对象池列表' }).getByRole('listitem');

  await pool.getByRole('button', { name: '展开对象池' }).click();
  await expect(pool.getByText('对象池 4 个物种', { exact: true })).toBeVisible();
  await chooseOption(page, '池内状态', '未展示', pool);
  await expect(poolRows).toHaveCount(0);
  await chooseOption(page, '池内状态', '已展示', pool);
  await expect(poolRows).toHaveCount(4);

  await pool.getByRole('button', { name: '关闭对象池' }).click();
  await trigger.click();
  await chooseOption(page, '展示状态', '已展示', lookup);
  await chooseOption(page, '对象池状态', '已纳入对象池', lookup);
  await expect(rows).toHaveCount(4);
  await expect(rows.getByText('已纳入对象池', { exact: true })).toHaveCount(4);
  await expect(rows.nth(2).getByText('Top 3', { exact: true })).toBeVisible();
  await expect(results.locator('[data-state="shown"]')).toHaveCount(4);
  await expect(results.getByRole('button', { name: /^快捷加入对象池 / })).toHaveCount(0);
  const first = await rows.first().locator('strong').innerText();
  const later = await rows.nth(2).locator('strong').innerText();
  await rows.nth(2).getByRole('button', { name: `定位分面 ${later}`, exact: true }).click();
  await expect(lookup).toHaveCount(0);
  await expect(page.getByText('本页 3–4 / 4 个物种', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `放大查看 ${later}`, exact: true })).toBeFocused();

  await pool.getByRole('button', { name: '展开对象池' }).click();
  await pool.getByRole('button', { name: '取消勾选匹配项' }).click();
  await pool.getByRole('checkbox', { name: `参与绘图 ${first}`, exact: true }).check();
  await pool.getByRole('button', { name: `从对象池移除 ${later}`, exact: true }).click();
  await expect(pool.getByText('当前图表 4 个物种', { exact: true })).toBeVisible();
  await pool.getByRole('button', { name: '应用选择', exact: true }).click();
  await expect(pool.getByText('当前图表 1 个物种', { exact: true })).toBeVisible();

  await pool.getByRole('button', { name: '关闭对象池' }).click();
  await trigger.click();
  await chooseOption(page, '展示状态', '未展示', lookup);
  await chooseOption(page, '对象池状态', '未纳入对象池', lookup);
  await lookup.getByRole('searchbox', { name: '搜索物种' }).fill(later);
  await expect(rows).toHaveCount(1);
  await expect(rows.first().getByText('未纳入对象池', { exact: true })).toBeVisible();
  await expect(rows.first().getByText('未展示', { exact: true })).toBeVisible();
  await expect(rows.first().locator('.boxplot-lookup__rank')).toHaveCount(0);
  await expect(results.locator('[data-state="outside"]')).toHaveCount(1);
  const evidence = rows.first().getByRole('link', { name: '查看属级参考' });
  await expect(evidence).toHaveAttribute('href', /subjectId=/);
  const featureId = new globalThis.URL(await evidence.getAttribute('href'), page.url()).searchParams.get('subjectId');
  const idSearch = page.waitForResponse(response => response.ok() && response.url().endsWith('/features/query')
    && response.request().postDataJSON()?.query === featureId);
  await lookup.getByRole('searchbox', { name: '搜索物种' }).fill(featureId);
  await idSearch;
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('button', { name: `快捷加入对象池 ${later}`, exact: true }).click();
  await expect(lookup.getByText('没有找到匹配物种', { exact: true })).toBeVisible();
  await chooseOption(page, '对象池状态', '已纳入对象池', lookup);
  await expect(rows.first().getByText('已纳入对象池', { exact: true })).toBeVisible();
  await expect(rows.first().getByText('未展示', { exact: true })).toBeVisible();
  await expect(results.locator('[data-state="pooled"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await chooseOption(page, '池内状态', '未展示', pool);
  await expect(pool.getByRole('checkbox', { name: `参与绘图 ${later}`, exact: true })).toBeChecked();
});

test('enlarged facets keep the whole canvas visible across phone rotation and desktop resizing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(URL);
  const trigger = page.locator('.boxplot-facet-card button').first();
  await trigger.press('Enter');
  const preview = page.getByRole('dialog', { name: /箱线图大图$/ });
  const canvas = preview.locator('canvas').first();
  await expect(canvas).toBeVisible();
  for (const [width, height] of [[320, 568], [640, 360], [390, 844], [820, 1024], [2560, 1304]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => canvas.evaluate(el => {
      const body = el.closest('.chart-facet-dialog__content');
      const plot = el.closest('.echarts-for-react');
      return Math.max(body.scrollHeight - body.clientHeight, body.scrollWidth - body.clientWidth,
        Math.abs(el.clientHeight - plot.clientHeight), Math.abs(el.clientWidth - plot.clientWidth));
    })).toBeLessThanOrEqual(1);
    await expect(canvas).toBeInViewport({ ratio: 0.99 });
    expect((await canvas.boundingBox()).height).toBeLessThanOrEqual(620);
    if (width === 640) {
      const tools = await preview.getByRole('group', { name: '数值变换' }).boundingBox();
      expect(tools.x + tools.width).toBeLessThan((await canvas.boundingBox()).x);
    }
  }
  await preview.getByRole('button', { name: '关闭箱线图大图' }).click();
  await expect(trigger).toBeFocused();
});

test('facet opens an independent enlarged chart with a working export menu', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(URL);
  await chooseOption(page, '每页物种数', '4 个');
  const card = page.locator('.boxplot-facet-card').first();
  const trigger = card.getByRole('button', { name: /^放大查看 / });
  await card.scrollIntoViewIfNeeded();
  await expect(trigger).toHaveCSS('opacity', '0');
  const { x, y, width, height } = await card.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await expect(card).toHaveAttribute('data-hovered', 'true');
  await expect(trigger).toHaveCSS('opacity', '1');
  await trigger.click();
  const preview = page.getByRole('dialog', { name: /箱线图大图$/ });
  await expect(preview).toBeVisible();
  const name = await preview.getByRole('heading', { level: 2 }).first().innerText();
  await preview.getByRole('switch', { name: '中位数值', exact: true }).click();
  await preview.getByRole('button', { name: '配色', exact: true }).click();
  await preview.getByRole('option', { name: '金黄 / 深蓝', exact: true }).click();
  await chooseOption(page, '放大箱线图视野', '主体分布放大', preview);
  const settings = await openImageExport(page, '导出放大箱线图', preview);
  await settings.getByRole('combobox', { name: '导出尺寸' }).click();
  await preview.getByRole('option', { name: /^标准 ·/ }).click();
  const downloaded = page.waitForEvent('download');
  await settings.getByRole('button', { name: '下载 SVG 图像', exact: true }).click();
  const svg = await readFile(await (await downloaded).path(), 'utf8');
  expect(svg).toContain(name);
  expect(svg).toMatch(/#ddaa33/i);
  expect(svg).toMatch(/#004488/i);
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  await expect(trigger).toBeFocused();
  const otherCard = page.locator('.boxplot-facet-card').nth(1);
  await otherCard.scrollIntoViewIfNeeded();
  const other = await otherCard.boundingBox();
  await page.mouse.move(other.x + other.width / 2, other.y + other.height / 2);
  await expect(otherCard).toHaveAttribute('data-hovered', 'true');
  await expect(trigger).toBeFocused();
  expect(await card.evaluate(element => getComputedStyle(element, '::before').boxShadow)).toBe('none');
  expect(await otherCard.evaluate(element => getComputedStyle(element, '::before').boxShadow)).not.toBe('none');
  const below = await otherCard.evaluate(element => Array.from(element.parentElement.children)
    .findIndex(candidate => candidate.offsetLeft === element.offsetLeft && candidate.offsetTop > element.offsetTop));
  expect(below).toBeGreaterThan(1);
  const belowCard = page.locator('.boxplot-facet-card').nth(below);
  await page.mouse.wheel(0, (await belowCard.boundingBox()).y - other.y);
  await expect(belowCard).toHaveAttribute('data-hovered', 'true');
  await expect(otherCard).not.toHaveAttribute('data-hovered', 'true');
  await expect(page.getByRole('combobox', { name: '箱线图视野' })).toContainText('完整范围');
  await expect(page.getByRole('switch', { name: '中位数值', exact: true })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('button', { name: '配色', exact: true })).toContainText('红 / 绿');
});

test('boxplot preserves selection, single-species comparison, paging and the overview export', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto(URL);
  const panel = page.getByRole('complementary', { name: '研究对象工作区' });
  const chart = page.locator('.selection-workspace__chart');
  await expect(chart.getByRole('combobox', { name: '箱线图视野' })).toContainText('完整范围');
  await expect(panel.getByRole('button', { name: '展开对象池' })).toHaveAttribute('aria-expanded', 'false');
  await expect(chart.locator('.boxplot-facet-card').first()).toBeInViewport();
  const initial = await chart.boundingBox();
  const drawer = panel.getByRole('region', { name: '对象池编辑' });
  await panel.getByRole('button', { name: '展开对象池' }).click();
  await expect(drawer).toBeVisible();
  const chartBox = await chart.boundingBox();
  expect(chartBox).toEqual(initial);
  const panelBox = await drawer.boundingBox();
  expect(panelBox.x).toBeGreaterThan(chartBox.x);
  expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(chartBox.x + chartBox.width);
  await panel.getByRole('slider', { name: '对象区宽度' }).press('End');
  await expect.poll(async () => (await drawer.boundingBox()).width).toBeGreaterThan(panelBox.width);
  const widenedPanel = await drawer.boundingBox();
  expect(await chart.boundingBox()).toEqual(initial);
  expect(widenedPanel.width).toBeGreaterThan(panelBox.width);
  expect(widenedPanel.x + widenedPanel.width).toBeCloseTo(panelBox.x + panelBox.width, 0);
  await drawer.getByRole('button', { name: '关闭对象池' }).click();
  await chooseOption(page, '每页物种数', '2 个', chart);
  await chart.getByRole('navigation', { name: '物种分面分页' }).getByRole('button', { name: '下一页' }).click();
  await expect(chart.getByText('本页 3–4 / 4 个物种', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: '展开对象池' }).click();
  await page.getByRole('button', { name: '自定义物种', exact: true }).click();
  await panel.getByRole('button', { name: '全池暂不绘图' }).click();
  await panel.getByRole('checkbox', { name: '参与绘图 Blautia_fixture' }).check();
  await page.getByRole('button', { name: '应用选择', exact: true }).click();
  await expect(panel.getByText('当前图表 1 个物种', { exact: true })).toBeVisible();
  await expect(chart.getByText('单物种：组间共用纵轴', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: '关闭对象池' }).click();
  const pending = downloadImage(page, '导出箱线图', 'SVG', chart);
  const download = await pending;
  const svg = await readFile(await download.path(), 'utf8');
  expect(svg).toContain('AD (n=4)');
  expect(svg).toContain('NC (n=4)');
  expect(svg).toContain('Blautia_fixture');
  await panel.getByRole('button', { name: '展开对象池' }).click();
  await panel.getByRole('checkbox', { name: '参与绘图 Lactobacillus_fixture' }).check();
  await page.getByRole('button', { name: '应用选择', exact: true }).click();
  await expect(panel.getByText('当前图表 2 个物种', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: '关闭对象池' }).click();
  await chart.getByRole('button', { name: '共享纵轴总览', exact: true }).click();
  const overviewPending = downloadImage(page, '导出箱线图', 'SVG', chart);
  const overview = await readFile(await (await overviewPending).path(), 'utf8');
  expect(overview).toContain('Blautia_fixture');
  expect(overview).toContain('Lactobacillus_fixture');
  expect((await chart.boundingBox()).width).toBe(chartBox.width);
  await panel.getByRole('button', { name: '展开对象池' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const mobilePanel = await drawer.boundingBox();
  expect(mobilePanel.y + mobilePanel.height).toBeLessThanOrEqual(844);
  expect(mobilePanel.x + mobilePanel.width).toBeLessThanOrEqual(390);
  await expect(panel.getByText('当前图表 2 个物种', { exact: true })).toBeVisible();
});

// Controlled summaries exercise rendering bounds; the source fixture is untouched.
function visualItems(template) {
  return Array.from({ length: 13 }, (_, index) => ({ ...template,
    // The species mapping endpoint accepts canonical numeric identifiers.
    featureId: String(900000 + index), shortName: `Synthetic_species_${index}_with_a_complete_name`,
    fullName: `k__Bacteria|g__Synthetic|s__Synthetic_species_${index}_with_a_complete_name`,
    groupStats: Object.fromEntries(['AD', 'NC'].map(group => [group, { sampleCount: 20, validCount: 20, missingCount: 0,
      detectedCount: index === 0 ? 1 : 16, zeroCount: index === 0 ? 19 : 4, detectionRate: index === 0 ? 0.05 : 0.8 }])),
    values: Object.fromEntries(['AD', 'NC'].map(group => [group, Object.fromEntries(['raw', 'sqrt', 'log'].map(key => {
      const scale = index === 2 ? 0.000001 : index + 1;
      const transform = value => key === 'sqrt' ? Math.sqrt(value) : key === 'log' ? Math.log10(value + 1) : value;
      const box = (index === 0 ? [0, 0, 0, 0, 0] : [0, 1, 2, 3, 4].map(value => value * scale)).map(transform);
      const value = transform(index === 0 ? 80 : 100 * scale);
      return [key, { box, outliers: [value], outlierPoints: [{ sample: `${group}-high-${index}`, value }] }];
    }))])),
  }));
}

function storedZipEntries(buffer) {
  const entries = [];
  let offset = 0;
  while (buffer.readUInt32LE(offset) === 0x04034b50) {
    const size = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const start = offset + 30 + nameLength + extraLength;
    entries.push({ name: buffer.subarray(offset + 30, offset + 30 + nameLength).toString('utf8'),
      bytes: buffer.subarray(start, start + size),
      svg: buffer.subarray(start, start + size).toString('utf8') });
    offset = start + size;
  }
  return entries;
}

// The isolated UI dataset has no external GMrepo reference bundle.
async function useUnmatchedReference(page) {
  await page.route('**/references/gmrepo/species-mappings', route => route.fulfill({ json: {
    referenceRevision: 'gmrepo-test-fixture',
    items: Object.fromEntries(route.request().postDataJSON().subjectIds.map(id => [id, { status: 'no_reference_match' }])),
  } }));
}

test('focused facets disclose high values and zero boxes and export every styled page in one ZIP', async ({ page }, testInfo) => {
  await useUnmatchedReference(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1600, height: 1100 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
  await page.route('**/projections/boxplot', async route => {
    const response = await route.fetch();
    const body = await response.json();
    body.payload.items = visualItems(body.payload.items[0]);
    body.payload.defaultValueTransform = 'raw';
    body.payload.featureSelection.selectedCount = 13;
    Object.assign(body.projection, { sourceFeatureCount: 13, returnedFeatureCount: 13, sampleCount: 40, groupCounts: { AD: 20, NC: 20 } });
    body.projection.featureSelection.selectedCount = 13;
    await route.fulfill({ response, json: body });
  });
  await page.goto(URL);
  const chart = page.locator('.selection-workspace__chart');
  await chooseOption(page, '每页物种数', '2 个', chart);
  await chooseOption(page, '箱线图视野', '主体分布放大', chart);
  await expect(chart.getByText(/视野外共 24 个离群样本点/)).toBeVisible();
  await chart.getByText(/查看视野外样本/).click();
  await expect(chart.getByRole('cell', { name: 'AD-high-1', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await chart.getByRole('switch', { name: '中位数值', exact: true }).click();
  await chart.getByRole('button', { name: '更多设置', exact: true }).click();
  await expect(chart.getByRole('switch', { name: '图例', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  const exportPanel = await openImageExport(page, '导出箱线图', chart);
  await exportPanel.getByRole('combobox', { name: '箱线图导出内容' }).selectOption('all');
  const pending = page.waitForEvent('download');
  await exportPanel.getByRole('button', { name: '下载全部分面 ZIP', exact: true }).click();
  const download = await pending;
  await download.saveAs(testInfo.outputPath('all-facets.zip'));
  const entries = storedZipEntries(await readFile(await download.path()));
  expect(entries).toHaveLength(3);
  expect(entries[0].svg).toContain('视野外 AD 1 / NC 1');
  expect(entries[0].svg).toContain('箱须为零');
  expect(entries[0].svg).toContain('纵轴独立');
  expect(entries[0].svg).toContain('>12</text>'); // median for species 5, on its own grid
  expect(entries[2].svg).toContain('Synthetic_species_12');
  await chooseOption(page, '分面纵轴', '所有物种统一', chart);
  await chart.getByRole('button', { name: '恢复完整范围' }).click();
  await expect(chart.getByRole('combobox', { name: '箱线图视野' })).toContainText('完整范围');
  await chooseOption(page, '分面纵轴', '各物种独立', chart);
  await chooseOption(page, '箱线图视野', '主体分布放大', chart);
  await chart.locator('.boxplot-chart').screenshot({ path: testInfo.outputPath('focused-facets.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('link', { name: '跳到当前分析结果' }).click();
  await expect(page.getByRole('button', { name: '展开对象池', exact: true })).toHaveAttribute('aria-expanded', 'false');
  expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  const axe = await new AxeBuilder({ page }).include('.selection-workspace').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.filter(v => ['moderate', 'serious', 'critical'].includes(v.impact)).map(v => v.id)).toEqual([]);
  await chart.locator('.boxplot-chart').screenshot({ path: testInfo.outputPath('focused-mobile.png') });
  expect(errors).toEqual([]);
});

function csvRecords(text) {
  // Export cells are quoted. This fixture has no embedded line breaks.
  const rows = text.replace(/^\uFEFF/, '').split('\r\n').map(line => line.slice(1, -1).split('","').map(value => value.replaceAll('""', '"')));
  return rows.slice(1).map(row => Object.fromEntries(rows[0].map((key, index) => [key, row[index]])));
}

test('scientific exports preserve scoped zeros, all selected data and real PNG dimensions', async ({ page }, testInfo) => {
  await useUnmatchedReference(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1600, height: 1100 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const responseFor = mode => page.waitForResponse(response => response.url().endsWith('/projections/boxplot') && response.ok()
    && response.request().postDataJSON()?.scope?.mode === mode);
  const initial = responseFor('cohort');
  await page.goto(URL);
  const projection = await (await initial).json();
  const chart = page.locator('.selection-workspace__chart');
  await chart.getByRole('button', { name: '输入丰度', exact: true }).click();
  const footer = chart.locator('.chart-frame__audit');
  const statistics = footer.getByRole('button', { name: '分组统计与复核数据' });
  const details = chart.getByRole('dialog', { name: '分组统计与复核数据' });
  const close = async () => {
    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();
    await expect(statistics).toBeFocused();
  };
  await expect(footer.locator('details')).toHaveCount(0);
  const table = footer.getByRole('button', { name: '查看当前图表数据' });
  await table.scrollIntoViewIfNeeded();
  const layout = () => chart.evaluate(el => [el.clientHeight, el.clientWidth, el.closest('main').scrollTop]);
  const before = await layout();
  await table.click();
  const data = chart.getByRole('dialog', { name: '查看当前图表数据' });
  await expect(data.locator('tbody tr').first()).toBeVisible();
  expect(await layout()).toEqual(before);
  await data.getByRole('button', { name: '关闭面板' }).click();
  await expect(table).toBeFocused();
  expect(await layout()).toEqual(before);
  await statistics.click();
  await expect(details.getByRole('columnheader', { name: '检出数 / 有效数（比例）', exact: true })).toBeVisible();
  await expect(details.getByRole('row')).toHaveCount(9);
  const dataButton = details.getByRole('button', { name: '下载全部已选对象复核数据 ZIP', exact: true });
  const downloadData = async () => {
    const pending = page.waitForEvent('download');
    await dataButton.click();
    const download = await pending;
    const entries = storedZipEntries(await readFile(await download.path()));
    return { download, entries, metadata: JSON.parse(entries.find(entry => entry.name === 'metadata.json').svg),
      samples: csvRecords(entries.find(entry => entry.name === 'sample-abundance.csv').svg),
      stats: csvRecords(entries.find(entry => entry.name === 'group-statistics.csv').svg) };
  };
  const full = await downloadData();
  await full.download.saveAs(testInfo.outputPath('cohort-review.zip'));
  expect(full.entries).toHaveLength(4);
  expect(full.metadata.projectionKey).toBe(projection.projectionKey);
  expect(full.samples).toHaveLength(32);
  expect(full.stats).toHaveLength(24);
  expect(full.metadata.samples).toHaveLength(8);
  expect(full.samples.some(row => row.storedValue === '0' && row.status === 'zero')).toBe(true);
  expect(full.metadata.displayMultiplier).toBe(1); // fixture units are unknown, never invent percentages
  for (const item of projection.payload.items) {
    for (const group of ['AD', 'NC']) {
      const samples = full.samples.filter(row => row.featureId === item.featureId && row.group === group);
      expect(samples).toHaveLength(4);
      expect(samples.filter(row => Number(row.storedValue) > 0)).toHaveLength(item.groupStats[group].detectedCount);
      const values = samples.map(row => Number(row.rawDisplayValue)).sort((a, b) => a - b);
      expect((values[1] + values[2]) / 2).toBeCloseTo(item.values[group].raw.box[2], 12);
    }
  }
  await details.screenshot({ path: testInfo.outputPath('research-statistics.png') });
  await close();
  await chooseOption(page, '每页物种数', '2 个', chart);
  await chart.getByRole('switch', { name: '中位数值', exact: true }).click();
  await chart.getByRole('switch', { name: '离群点', exact: true }).click();
  let pending = downloadImage(page, '导出箱线图', 'PNG', chart);
  const png = await pending;
  await png.saveAs(testInfo.outputPath('current-page.png'));
  const image = await readFile(await png.path());
  expect(image.subarray(1, 4).toString()).toBe('PNG');
  expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([2200, 972]);
  let exportPanel = await openImageExport(page, '导出箱线图', chart);
  await exportPanel.getByRole('button', { name: /^PNG / }).click();
  await exportPanel.getByRole('checkbox', { name: '附带复核数据 ZIP', exact: true }).check();
  pending = page.waitForEvent('download');
  await exportPanel.getByRole('button', { name: '下载图像与复核数据 ZIP', exact: true }).click();
  const bundle = await pending;
  await bundle.saveAs(testInfo.outputPath('figure-with-review.zip'));
  const bundled = storedZipEntries(await readFile(await bundle.path()));
  expect(bundled).toHaveLength(5);
  expect(bundled.filter(entry => entry.name.endsWith('.png'))).toHaveLength(1);
  const bundledMeta = JSON.parse(bundled.find(entry => entry.name === 'metadata.json').svg);
  expect(bundledMeta.currentFigure).toMatchObject({ format: 'png', exportScope: 'current-page', styles: { medianLabels: true } });
  expect(bundledMeta.currentFigure.exportedPages).toMatchObject([{ page: 1, width: 1100, height: 486, pixelRatio: 2,
    sourcePage: 1, pageSize: 2, view: 'facets', featureIds: projection.payload.items.slice(0, 2).map(item => item.featureId) }]);
  expect(csvRecords(bundled.find(entry => entry.name === 'sample-abundance.csv').svg)).toHaveLength(32);
  exportPanel = await openImageExport(page, '导出箱线图', chart);
  // Reopening the export panel retains the previously selected PNG format.
  await exportPanel.getByRole('group', { name: '图像格式' }).getByRole('button', { name: /^SVG / }).click();
  pending = page.waitForEvent('download');
  await exportPanel.getByRole('button', { name: '下载图像与复核数据 ZIP', exact: true }).click();
  const vectorBundle = storedZipEntries(await readFile(await (await pending).path()));
  const vectorFiles = vectorBundle.filter(entry => entry.name.endsWith('.svg'));
  expect(vectorFiles).toHaveLength(1);
  const vector = vectorFiles[0].svg;
  expect(vector).toContain('输入单位未提供');
  expect(vector).toContain('1.5×IQR');
  const panel = page.getByRole('complementary', { name: '研究对象工作区' });
  const adResponse = responseFor('group');
  await panel.getByRole('button', { name: '展开对象池' }).click();
  await panel.getByRole('button', { name: 'AD 组', exact: true }).click();
  await adResponse;
  await panel.getByRole('button', { name: '关闭对象池' }).click();
  await statistics.click();
  await expect(details.getByRole('row')).toHaveCount(5);
  const ad = await downloadData();
  await close();
  expect(ad.samples).toHaveLength(16);
  expect(new Set(ad.samples.map(row => row.group))).toEqual(new Set(['AD']));
  await panel.getByRole('button', { name: '展开对象池' }).click();
  const subsetResponse = responseFor('subset');
  await panel.getByRole('button', { name: '自定义子集', exact: true }).click();
  const subset = panel.locator('.projection-subset-picker');
  await subset.getByRole('checkbox').nth(0).check();
  await subset.getByRole('checkbox').nth(4).check();
  await subset.getByRole('button', { name: '应用范围', exact: true }).click();
  const subsetProjection = await (await subsetResponse).json();
  await panel.getByRole('button', { name: '关闭对象池' }).click();
  await statistics.click();
  await expect(details.getByRole('row')).toHaveCount(9);
  const scoped = await downloadData();
  await scoped.download.saveAs(testInfo.outputPath('subset-review.zip'));
  expect(scoped.samples).toHaveLength(8);
  expect(new Set(scoped.samples.map(row => row.sampleCode))).toEqual(new Set(subsetProjection.scope.sampleCodes));
  expect(scoped.metadata.projectionKey).toBe(subsetProjection.projectionKey);
  await close();
  // Server conflicts surface as an error; no partial archive is downloaded.
  await page.route('**/projections/boxplot/review-data', route => route.fulfill({ status: 409, json: { detail: '图表与导出参数不一致，请刷新后重试' } }));
  await panel.getByRole('button', { name: '展开对象池' }).click();
  await panel.getByRole('button', { name: '全部样本', exact: true }).click();
  await panel.getByRole('button', { name: '关闭对象池' }).click();
  await expect(chart.locator('.chart-frame__disclosure')).toContainText('全部样本');
  await statistics.click();
  await dataButton.click();
  await expect(details.getByRole('alert')).toContainText('图表与导出参数不一致');
  await page.unroute('**/projections/boxplot/review-data');
  const recovered = await downloadData();
  expect(recovered.metadata.projectionKey).toBe(projection.projectionKey);
  await close();
  await page.setViewportSize({ width: 390, height: 844 });
  await panel.getByRole('button', { name: '展开对象池' }).click();
  await panel.getByRole('button', { name: '关闭对象池', exact: true }).click();
  await page.getByRole('link', { name: '跳到当前分析结果' }).click();
  expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  const accessibility = await new AxeBuilder({ page }).include('.selection-workspace').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(accessibility.violations.filter(violation => ['moderate', 'serious', 'critical'].includes(violation.impact)).map(violation => violation.id)).toEqual([]);
  await statistics.click();
  await expect(details).toBeInViewport();
  await details.screenshot({ path: testInfo.outputPath('research-mobile.png') });
  await close();
  expect(errors.filter(error => !error.includes('409'))).toEqual([]);
});
