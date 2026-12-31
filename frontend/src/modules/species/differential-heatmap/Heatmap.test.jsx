import { fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { ColorVisionProvider } from '../../../shared/accessibility/ColorVisionContext';

import Heatmap, {
  buildCombinedHeatmapData,
  buildHeatmapLayout,
  HeatmapDataTable,
} from './Heatmap';

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: vi.fn() });
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,fixture');
  window.requestAnimationFrame = vi.fn(() => 1);
  window.cancelAnimationFrame = vi.fn();
});

afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

beforeEach(() => window.requestAnimationFrame.mockClear());

const heatmapData = {
  filter: { qValueMax: 0.05, pValueMax: 0.05, log2FcMinAbs: 1, maxFeatures: 200 },
  featureLabel: '物种',
  stats: [
    { fullName: 'k__Bacteria|p__A|c__A|g__A|s__A', p: 0.01, pValue: 0.01, qValue: 0.02, log2FC: 2 },
    { fullName: 'k__Bacteria|p__B|c__B|g__B|s__B', p: 0.02, pValue: 0.02, qValue: 0.03, log2FC: -3 },
  ],
  colLabels: ['A', 'B'],
  adMatrix: [[1, 2]],
  ncMatrix: [[2, 1]],
  diffMatrix: [[0.5, -0.5]],
  adLabels: ['AD1'],
  ncLabels: ['NC1'],
  diffLabels: ['AD - NC'],
  colOrder: [1, 0],
  combinedRowOrder: [1, 0],
  dendrograms: {
    metric: 'euclidean',
    linkage: 'average',
    rows: { merges: [[0, 1, 1.25, 2]] },
    columns: { merges: [[0, 1, 0.75, 2]] },
  },
  maxV: 2,
  maxAbs: 0.5,
};

function firstSvg() {
  return document.querySelector('.heatmap-svg');
}

function targetFirstCell(svg, top = 0) {
  const layout = buildHeatmapLayout({ rows: 1, cols: 2, columnTree: true });
  const { L, ch, totalW: width, totalH: height } = layout;
  svg.getBoundingClientRect = vi.fn(() => ({ left: 0, top, width, height, right: width, bottom: height + top }));
  return { clientX: L.left + L.cellW / 2, clientY: top + L.top + ch / 2 };
}

function selectView(name) {
  fireEvent.click(within(screen.getByRole('group', { name: '热图视图' })).getByRole('button', { name, exact: true }));
}

test('renders one SVG at a time and switches between all four views', () => {
  render(<Heatmap data={heatmapData} featureLabel="物种" />);

  expect(screen.queryByLabelText(/聚类数 K/)).toBeNull();
  expect(screen.getByText(/列排序：/)).toBeTruthy();
  const adToolbar = screen.getByRole('toolbar', { name: 'AD 组丰度热图操作' });
  expect(adToolbar.querySelector('button[aria-label="放大AD 组丰度热图"]')).toBeTruthy();
  expect(adToolbar.querySelector('button[aria-label="导出AD 组丰度热图"]')).toBeTruthy();
  const actionStrip = adToolbar.closest('.heatmap-panel__toolbar');
  expect(adToolbar).not.toContainElement(screen.getByRole('toolbar', { name: '图形缩放与导航' }));
  expect(document.querySelectorAll('.heatmap-svg')).toHaveLength(1);
  expect(document.querySelectorAll('canvas')).toHaveLength(0);
  expect(firstSvg().querySelector('[data-heatmap-cells] path')).toBeTruthy();
  expect(firstSvg().closest('[data-heatmap-kind="numeric"]')).toBeTruthy();
  expect(firstSvg().querySelector('[data-heatmap-color-legend] linearGradient')).toHaveAttribute('x2', '100%');
  expect(firstSvg().querySelector('[data-heatmap-grid]')).toBeNull();
  fireEvent.click(within(actionStrip).getByRole('switch', { name: '单元格边界' }));
  expect(firstSvg().querySelector('[data-heatmap-grid]')).toBeTruthy();

  selectView('NC 组丰度热图');
  expect(firstSvg()).toHaveAccessibleName('NC 组丰度热图');
  selectView('合并丰度热图');
  const combinedSvg = firstSvg();
  expect(combinedSvg.dataset.rowDendrogram).toBe('true');
  expect(combinedSvg.dataset.columnDendrogram).toBe('true');
  expect(combinedSvg.dataset.rowDendrogramPosition).toBe('right');
  expect(combinedSvg.dataset.columnDendrogramPosition).toBe('top');
  expect(combinedSvg.dataset.rowGroups).toBe('NC,AD');
  fireEvent.click(screen.getByRole('switch', { name: '聚类树' }));
  expect(combinedSvg).not.toHaveAttribute('data-row-dendrogram');
  fireEvent.click(screen.getByRole('button', { name: '重置图形样式' }));
  expect(combinedSvg).toHaveAttribute('data-row-dendrogram', 'true');

  selectView('组均值差热图');
  expect(firstSvg()).toHaveAccessibleName('差异热图 (AD − NC 平均 log 丰度)');
  expect(document.querySelectorAll('.heatmap-svg')).toHaveLength(1);
  expect(screen.queryByRole('button', { name: '总览' })).toBeNull();
});

test('reports the global color-blind preference on the active heatmap', () => {
  render(<ColorVisionProvider initialEnabled><Heatmap data={heatmapData} /></ColorVisionProvider>);
  expect(firstSvg()).toHaveAttribute('data-colorblind-friendly', 'true');
  selectView('合并丰度热图');
  expect(firstSvg()).toHaveAttribute('data-colorblind-friendly', 'true');
});

test('separates an empty explicit selection from the full heatmap test results', () => {
  const onExplore = vi.fn();
  render(<Heatmap onExplore={onExplore} researchObjects={{ mode: 'explicit', requestedCount: 2, selectedCount: 0 }} data={{
    ...heatmapData,
    error: '暂无可绘制的自选差异物种',
    display: { viewMode: 'differential', selectionNote: '按手选物种显示' },
    analysisRecord: { prefilter: { mode: 'none' }, groupCounts: { AD: 3, NC: 3 } },
    summary: { sourceFeatureCount: 12, testedFeatureCount: 12, bothPassCount: 4, displayedCount: 0 },
  }} />);

  expect(screen.getByText('当前自选物种中没有符合差异图条件的对象')).toBeVisible();
  expect(screen.getByText(/自选 2 个物种 · 显示 0 个物种/)).toBeVisible();
  expect(screen.queryByText(/本次统计筛选为零候选/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '查看探索性丰度热图' }));
  expect(onExplore).toHaveBeenCalledOnce();
});

test('defaults to 20 visible rows and allows expansion without dropping heatmap rows or columns', () => {
  const matrix = Array.from({ length: 30 }, (_, rowIndex) => (
    Array.from({ length: 24 }, (_, columnIndex) => rowIndex * 100 + columnIndex)
  ));
  const rowLabels = Array.from({ length: 30 }, (_, index) => `差异行 ${index + 1}`);
  const colLabels = Array.from({ length: 24 }, (_, index) => `物种 ${index + 1}`);

  render(
    <HeatmapDataTable
      title="差异热图 (AD − NC 平均 log 丰度)"
      matrix={matrix}
      rowLabels={rowLabels}
      colLabels={colLabels}
    />
  );

  const name = '查看差异热图 (AD − NC 平均 log 丰度)数据表';
  fireEvent.click(screen.getByRole('button', { name }));
  const details = screen.getByRole('dialog', { name });
  const viewport = details.querySelector('.data-table-viewport');
  expect(viewport).toHaveAttribute('data-visible-rows', '20');
  expect(details.querySelectorAll('tbody tr')).toHaveLength(30);
  expect(details.querySelectorAll('thead th')).toHaveLength(25);
  fireEvent.click(screen.getByRole('button', { name: '展开至30行', hidden: true }));
  expect(viewport).toHaveAttribute('data-visible-rows', '30');
  expect(details.textContent).toContain('差异行 30');
  expect(details.textContent).toContain('物种 24');
});

test('places sample branches to the right and feature branches above the heatmap grid', () => {
  const layout = buildHeatmapLayout({
    rows: 2,
    cols: 2,
    compact: true,
    rowTree: true,
    columnTree: true,
  });
  expect(layout.rowTree.start).toBeGreaterThan(layout.gridW);
  expect(layout.L.left + layout.rowTree.start + layout.rowTree.extent).toBeLessThan(layout.totalW);
  expect(layout.columnTree.start).toBeLessThan(0);
  expect(layout.L.top + layout.columnTree.start + layout.columnTree.extent).toBeGreaterThan(layout.legendY);
});

test('builds the combined matrix in the shared sample-cluster order', () => {
  const orderedData = {
    stats: [heatmapData.stats[1], heatmapData.stats[0]],
    colLabels: ['B', 'A'],
    adMatrix: [[2, 1]],
    ncMatrix: [[1, 2]],
  };

  const combined = buildCombinedHeatmapData(heatmapData, orderedData);

  expect(combined.matrix).toEqual([[1, 2], [2, 1]]);
  expect(combined.rowLabels).toEqual(['NC1', 'AD1']);
  expect(combined.rowGroups).toEqual(['NC', 'AD']);
  expect(combined.rowLeafOrder).toEqual([1, 0]);
  expect(combined.columnLeafOrder).toEqual([1, 0]);
});

test('shows the clustered sample group in the combined heatmap tooltip', () => {
  render(<Heatmap data={heatmapData} featureLabel="物种" />);

  selectView('合并丰度热图');
  const svg = firstSvg();
  const layout = buildHeatmapLayout({
    rows: 2,
    cols: 2,
    compact: true,
    rowTree: true,
    columnTree: true,
  });
  svg.getBoundingClientRect = vi.fn(() => ({
    left: 0,
    top: 0,
    width: layout.totalW,
    height: layout.totalH,
    right: layout.totalW,
    bottom: layout.totalH,
  }));

  fireEvent.mouseMove(svg, {
    clientX: layout.L.left + layout.L.cellW / 2,
    clientY: layout.L.top + layout.ch / 2,
  });

  expect(document.body.textContent).toContain('样本: NC1');
  expect(document.body.textContent).toContain('分组: NC');
});

test('transposes clustered features, sample groups and hover coordinates together', () => {
  render(<Heatmap data={{ ...heatmapData, adMatrix: [[1, 2], [3, 4]], adLabels: ['AD1', 'AD2'],
    combinedRowOrder: [2, 0, 1], dendrograms: {
      ...heatmapData.dendrograms, rows: { merges: [[2, 0, 0.5, 2], [3, 1, 1.25, 3]] },
    } }} />);

  selectView('合并丰度热图');
  const toggle = screen.getByRole('button', { name: '交换横纵轴' });
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const svg = firstSvg();
  expect(svg).toHaveAttribute('data-column-groups', 'NC,AD,AD');
  expect(svg).toHaveAttribute('data-row-dendrogram', 'true');
  expect(svg).toHaveAttribute('data-column-dendrogram', 'true');
  expect(document.querySelector('.chart-minimap image')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  expect(document.querySelector('.chart-minimap image')).toHaveAttribute('href', 'data:image/png;base64,fixture');

  const { L, ch, totalW: width, totalH: height } = buildHeatmapLayout({
    rows: 2, cols: 3, compact: true, rowTree: true, columnTree: true, transposed: true, columnGroups: true,
  });
  svg.getBoundingClientRect = vi.fn(() => ({ left: 0, top: 0, width, height }));
  fireEvent.mouseMove(svg, { clientX: L.left + 2.5 * L.cellW, clientY: L.top + ch * 0.5 });
  expect(document.body.textContent).toContain('样本: AD2');
  expect(document.body.textContent).toContain('log10(丰度+1) = 4.0000');
  expect(document.body.textContent).toContain('q = 0.030');
});

test('keeps the original panels and prompts for recompute when dendrogram metadata is absent', () => {
  const legacyData = { ...heatmapData };
  delete legacyData.combinedRowOrder;
  delete legacyData.dendrograms;

  render(<Heatmap data={legacyData} featureLabel="物种" />);

  selectView('合并丰度热图');
  expect(firstSvg()).toBeNull();
  expect(screen.getByText('合并聚类热图需要重新预计算数据')).toBeTruthy();
  selectView('NC 组丰度热图');
  expect(firstSvg()).toHaveAccessibleName('NC 组丰度热图');
  selectView('组均值差热图');
  expect(firstSvg()).toHaveAccessibleName('差异热图 (AD − NC 平均 log 丰度)');
});

test('shows tooltip content by resolving the hovered SVG cell', () => {
  render(<Heatmap data={heatmapData} featureLabel="物种" />);

  const svg = firstSvg();
  fireEvent.mouseMove(svg, targetFirstCell(svg));

  expect(document.body.textContent).toContain('样本: AD1');
  expect(document.body.textContent).toContain('log10(丰度+1) = 2.0000');
  expect(document.body.textContent).toContain('p = 0.020');
  expect(document.body.textContent).toContain('log2FC = -3.000');

  const visibleTooltip = [...document.querySelectorAll('[data-chart-tooltip]')]
    .find(tooltip => tooltip.style.opacity === '1');
  expect(visibleTooltip?.parentElement).toBe(document.body);
});

test('positions the difference tooltip above the cursor and inside the viewport', () => {
  render(<Heatmap data={heatmapData} featureLabel="物种" />);

  selectView('组均值差热图');
  const svg = firstSvg();
  const hoveredCell = targetFirstCell(svg, 500);
  const tooltip = [...document.querySelectorAll('[data-chart-tooltip]')].at(-1);
  tooltip.getBoundingClientRect = vi.fn(() => ({
    left: 0,
    top: 0,
    width: 320,
    height: 140,
    right: 320,
    bottom: 140,
  }));

  fireEvent.mouseMove(svg, hoveredCell);

  expect(Number.parseFloat(tooltip.style.top)).toBeLessThan(hoveredCell.clientY);
  expect(Number.parseFloat(tooltip.style.top) + 140).toBeLessThanOrEqual(window.innerHeight - 12);
  expect(Number.parseFloat(tooltip.style.left)).toBeGreaterThanOrEqual(12);
});

test('opens a vector lightbox from the active heatmap', () => {
  render(<Heatmap data={heatmapData} featureLabel="物种" />);

  const svg = firstSvg();
  fireEvent.mouseMove(svg, targetFirstCell(svg));
  expect([...document.querySelectorAll('[data-chart-tooltip]')]
    .some(tooltip => tooltip.style.opacity === '1')).toBe(true);

  fireEvent.click(firstSvg());

  expect(screen.getByRole('img', { name: 'AD 组丰度热图 放大预览' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '放大' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '缩小' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '重置' })).toBeTruthy();
  expect(screen.getByRole('img', { name: 'AD 组丰度热图 放大预览' }).getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
  expect([...document.querySelectorAll('[data-chart-tooltip]')]
    .every(tooltip => tooltip.style.opacity === '0')).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: '放大' }));
  expect(window.requestAnimationFrame).toHaveBeenCalled();
});

test('zooms the lightbox around the mouse cursor on wheel', () => {
  render(<Heatmap data={heatmapData} featureLabel="物种" />);

  fireEvent.click(firstSvg());

  const image = screen.getByRole('img', { name: 'AD 组丰度热图 放大预览' });
  const content = image.parentElement;
  const viewport = content.parentElement;
  viewport.getBoundingClientRect = vi.fn(() => ({
    left: 100,
    top: 50,
    width: 1000,
    height: 800,
    right: 1100,
    bottom: 850,
  }));

  expect(fireEvent.wheel(viewport, { deltaX: 120, deltaY: 0 })).toBe(true);
  expect(fireEvent.wheel(viewport, { deltaY: -100, ctrlKey: true })).toBe(true);
  expect(fireEvent.wheel(viewport, { deltaY: -100, metaKey: true })).toBe(true);
  fireEvent.wheel(viewport, {
    clientX: 350,
    clientY: 250,
    deltaY: -100,
  });
  const scheduledFrame = window.requestAnimationFrame.mock.calls.at(-1)[0];
  scheduledFrame();

  expect(window.requestAnimationFrame).toHaveBeenCalled();
  expect(content.style.transform).toBe('translate(50px, 40px) scale(1.2)');
  expect(screen.getByText('120%')).toBeTruthy();
});

test('keeps heatmap cell tooltips interactive inside the lightbox', () => {
  render(<Heatmap data={heatmapData} featureLabel="物种" />);

  fireEvent.click(firstSvg());

  const image = screen.getByRole('img', { name: 'AD 组丰度热图 放大预览' });
  const content = image.parentElement;
  const viewport = content.parentElement;
  const layout = buildHeatmapLayout({
    rows: 1,
    cols: 2,
    compact: false,
    columnTree: true,
  });
  image.getBoundingClientRect = vi.fn(() => ({
    left: 0,
    top: 0,
    width: layout.totalW,
    height: layout.totalH,
    right: layout.totalW,
    bottom: layout.totalH,
  }));

  fireEvent.mouseMove(viewport, {
    clientX: layout.L.left + layout.L.cellW / 2,
    clientY: layout.L.top + layout.ch / 2,
  });

  const visibleTooltip = [...document.querySelectorAll('[data-chart-tooltip]')]
    .find(tooltip => tooltip.style.opacity === '1');
  expect(visibleTooltip?.textContent).toContain('样本: AD1');
  expect(visibleTooltip?.textContent).toContain('log10(丰度+1) = 2.0000');
});
