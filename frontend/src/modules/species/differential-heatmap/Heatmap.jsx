import { rowViewport } from '../../../shared/charts/viewport/plotHeight';
import { WorkspaceSlot } from '../../../shared/charts/frame/WorkspaceSlots';
import { memo, useCallback, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useColorVision } from '../../../shared/accessibility/ColorVisionContext';
import useTooltip from '../../../shared/ui/overlay/useTooltip';
import HeatmapLightbox from './HeatmapLightbox';
import ClientDataTable from '../../../shared/data-display/ClientDataTable';
import ResultAction from '../../../shared/data-display/ResultAction';
import ChartSupplement from '../../../shared/charts/frame/ChartSupplement';
import ChartFrameActionGroup from '../../../shared/charts/frame/ChartFrameActionGroup';
import ChartStyleToolbar from '../../../shared/charts/appearance/ChartStyleToolbar';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import HeatmapSvg from './HeatmapSvg';
import { HeatmapTooltip } from '../../../shared/charts/heatmap/HeatmapSurface';
import NumericHeatmapViewport from '../../../shared/charts/heatmap/NumericHeatmapViewport';
import { HEATMAP_CELL_WIDTH, HEATMAP_CELL_HEIGHT } from '../../../shared/charts/heatmap/heatmapGeometry';
import { createHeatmapColorScale } from '../../../shared/charts/heatmap/heatmapPresentation';
import { createHeatmapPreview } from '../../../shared/charts/heatmap/heatmapPreview';
import { ROW_Z_PALETTE_OPTIONS, SPECIES_ABUNDANCE_PALETTE_OPTIONS } from '../../../shared/charts/heatmap/heatmapPalettes';
import { exportSvgElement } from '../../../shared/charts/export/chartExport';
import useChartExport from '../../../shared/charts/export/useChartExport';
import HeatmapAnalysisPanel from './HeatmapAnalysisPanel';
import { escapeTooltipText } from '../../../shared/lib/tooltipHtml';

const DEFAULT_DIFF_LABELS = ['AD - NC'];
const GROUP_COLORS = { AD: '#e74c3c', NC: '#2ecc71' };
const COLORBLIND_GROUP_COLORS = { AD: '#d55e00', NC: '#0072b2' };
const GROUP_TEXT_COLORS = { AD: '#b42318', NC: '#067647' };

/* ====== 工具函数 ====== */

function formatTaxonomy(fullName) {
  // 将 k__Bacteria|p__Firmicutes|... 格式化为可读多行
  return String(fullName).split('|').map(s => s.replace(/^([a-z])__/, (_, p) => p + ': ')).join('\n');
}

function formatP(p) {
  if (!Number.isFinite(p)) return 'NA';
  if (p < 0.001) return p.toExponential(2);
  return p.toFixed(3);
}

function fmt(n, d) {
  if (!Number.isFinite(n)) return 'NA';
  if (n !== 0 && Math.abs(n) < 10 ** -d) return n.toExponential(2);
  return n.toFixed(d);
}

function validColumnOrder(order, cols) {
  if (!Array.isArray(order) || order.length !== cols) {
    return Array.from({ length: cols }, (_, index) => index);
  }
  const seen = new Set(order);
  if (seen.size !== cols) {
    return Array.from({ length: cols }, (_, index) => index);
  }
  return order.every(index => Number.isInteger(index) && index >= 0 && index < cols)
    ? order
    : Array.from({ length: cols }, (_, index) => index);
}

function reorderMatrix(matrix, order) {
  return matrix.map(row => order.map(index => row[index]));
}

function validDendrogram(dendrogram) {
  return dendrogram && Array.isArray(dendrogram.merges);
}

export function buildCombinedHeatmapData(result, orderedData) {
  const baseMatrix = [...orderedData.adMatrix, ...orderedData.ncMatrix];
  const baseLabels = [...result.adLabels, ...result.ncLabels];
  const baseGroups = [
    ...result.adLabels.map(() => 'AD'),
    ...result.ncLabels.map(() => 'NC'),
  ];
  const rowOrder = validColumnOrder(result.combinedRowOrder, baseMatrix.length);
  const hasRowOrder = Array.isArray(result.combinedRowOrder)
    && rowOrder.every((value, index) => value === result.combinedRowOrder[index]);
  const rowDendrogram = result.dendrograms?.rows;
  const columnDendrogram = result.dendrograms?.columns;

  if (!hasRowOrder || !validDendrogram(rowDendrogram) || !validDendrogram(columnDendrogram)) {
    return null;
  }

  return {
    matrix: rowOrder.map(index => baseMatrix[index]),
    rowLabels: rowOrder.map(index => baseLabels[index]),
    rowGroups: rowOrder.map(index => baseGroups[index]),
    rowLeafOrder: rowOrder,
    columnLeafOrder: validColumnOrder(result.colOrder, orderedData.colLabels.length),
    rowDendrogram,
    columnDendrogram,
  };
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

/* ====== 布局参数 ====== */

const COMPACT = { left: 128, top: 62, right: 66, bottom: 66, colFont: 10, rowFont: 11 };
const NORMAL = { left: 120, top: 62, right: 68, bottom: 80, colFont: 11, rowFont: 11 };
const DENDRO_LAYOUT = {
  compact: {
    left: 132,
    rowTreeGap: 4,
    rowTreeWidth: 56,
    columnTreeGap: 4,
    columnTreeHeight: 42,
  },
  normal: {
    left: 150,
    rowTreeGap: 6,
    rowTreeWidth: 66,
    columnTreeGap: 6,
    columnTreeHeight: 50,
  },
};

export function buildHeatmapLayout({ rows, cols, compact, rowTree, columnTree, transposed = false, columnGroups = false }) {
  const base = compact ? COMPACT : NORMAL;
  const dendroSpec = compact ? DENDRO_LAYOUT.compact : DENDRO_LAYOUT.normal;
  const annotationSpace = columnGroups ? 14 : 0;
  const L = {
    ...base,
    cellW: HEATMAP_CELL_WIDTH,
    left: transposed ? 155 : rowTree ? dendroSpec.left : base.left,
    top: base.top + annotationSpace + (columnTree ? dendroSpec.columnTreeGap + dendroSpec.columnTreeHeight : 0),
    right: base.right + (rowTree ? dendroSpec.rowTreeGap + dendroSpec.rowTreeWidth : 0),
  };
  const ch = HEATMAP_CELL_HEIGHT;
  const gridW = cols * L.cellW;
  const gridH = rows * ch;
  const totalW = L.left + gridW + L.right;
  const totalH = L.top + gridH + L.bottom;
  return {
    L,
    ch,
    gridW,
    gridH,
    totalW,
    totalH,
    legendY: base.top - 45,
    rowTree: rowTree ? { start: gridW + dendroSpec.rowTreeGap, extent: dendroSpec.rowTreeWidth } : null,
    columnTree: columnTree ? { start: -annotationSpace - dendroSpec.columnTreeGap, extent: -dendroSpec.columnTreeHeight } : null,
  };
}

function fullHeatmapSvg(node) {
  const svg = node.cloneNode(true);
  svg.removeAttribute('style');
  for (const decoration of svg.querySelectorAll('[data-heatmap-camera-decoration]')) decoration.remove();
  for (const label of svg.querySelectorAll('[data-heatmap-camera-label]')) label.removeAttribute('style');
  return svg;
}

function heatmapPoint(event, svg, layout) {
  const rect = svg.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return {
    x: (event.clientX - rect.left) * (layout.totalW / rect.width),
    y: (event.clientY - rect.top) * (layout.totalH / rect.height),
  };
}

function heatmapHitTest(point, layout, rows, cols) {
  if (!point) return null;
  const gridX = point.x - layout.L.left;
  const gridY = point.y - layout.L.top;
  if (gridX < 0 || gridY < 0 || gridX >= layout.gridW || gridY >= layout.gridH) {
    return null;
  }
  const j = Math.floor(gridX / layout.L.cellW);
  const i = Math.floor(gridY / layout.ch);
  return i >= 0 && i < rows && j >= 0 && j < cols ? { i, j } : null;
}

export function HeatmapDataTable({ title, matrix, rowLabels, colLabels }) {
  return (
    <ChartSupplement><ResultAction title={`查看${title}数据表`} summary={`${matrix.length} 行 · ${colLabels.length} 列`} className="result-section--table">
      <ClientDataTable
        ariaLabel={`${title}数据表，可滚动`}
        rows={matrix}
        renderRow={(row, rowIndex) => (
          <tr key={`${rowLabels[rowIndex] || 'row'}-${rowIndex}`}>
            <th scope="row">{rowLabels[rowIndex] || `行 ${rowIndex + 1}`}</th>
            {colLabels.map((_, colIndex) => (
              <td key={colIndex}>{fmt(Number(row[colIndex]), 4)}</td>
            ))}
          </tr>
        )}
      >
          <thead>
            <tr>
              <th scope="col">样本</th>
              {colLabels.map((label, index) => <th scope="col" key={`${label}-${index}`}>{label}</th>)}
            </tr>
          </thead>
      </ClientDataTable>
    </ResultAction></ChartSupplement>
  );
}

const DEFAULT_STYLE = {
  palette: 'viridis', divergingPalette: 'rdbu', transposed: false,
  showRows: true, showColumns: true, showLegend: true, showTrees: true, showGroups: true, showGrid: false,
};
const STYLE_FIELDS = [
  { key: 'showRows', label: '样本标签', type: 'switch' },
  { key: 'showColumns', label: '物种标签', type: 'switch' },
  { key: 'showLegend', label: '色阶', type: 'switch' },
];
const HeatmapPanel = memo(function HeatmapPanel({
  title,
  matrix,
  rowLabels,
  colLabels,
  stats,
  mode,
  maxV,
  maxAbs,
  chartSubType,
  filter,
  onOpen,
  compact,
  rowGroups,
  rowDendrogram,
  columnDendrogram,
  rowLeafOrder,
  columnLeafOrder,
  fitEntireMatrix,
  colorBlindFriendly,
  groupColors,
  style,
  onStyleChange,
  onStyleReset,
}) {
  const svgRef = useRef(null);
  const [zoomTarget, setZoomTarget] = useState(null);
  const { Tooltip, show, move, hide } = useTooltip(HeatmapTooltip);
  const { status: exportStatus, exporting, runExport } = useChartExport();
  const rows = matrix.length;
  const cols = colLabels.length;
  const hasRowTree = Boolean(validDendrogram(rowDendrogram) && rowDendrogram.merges.length);
  const hasColumnTree = Boolean(validDendrogram(columnDendrogram) && columnDendrogram.merges.length);
  const hasDendrograms = hasRowTree || hasColumnTree;
  const rowTree = hasRowTree && style.showTrees;
  const columnTree = hasColumnTree && style.showTrees;
  const { transposed } = style;
  const columnGroups = Boolean(rowGroups && style.showGroups);

  const layouts = useMemo(() => [
    buildHeatmapLayout({ rows, cols, compact, rowTree, columnTree }),
    buildHeatmapLayout({ rows: cols, cols: rows, compact, rowTree: columnTree, columnTree: rowTree, transposed: true, columnGroups }),
  ], [rows, cols, compact, rowTree, columnTree, columnGroups]);
  const layout = layouts[Number(transposed)];
  const world = useMemo(() => ({ width: layout.gridW, height: layout.gridH }), [layout.gridW, layout.gridH]);
  const showRowLabels = transposed ? style.showColumns : style.showRows;
  const showColumnLabels = transposed ? style.showRows : style.showColumns;
  const insets = useMemo(() => ({
    left: showRowLabels ? layout.L.left : !transposed && columnGroups ? 24 : 12,
    top: 12 + (style.showLegend ? 36 : 0) + (layout.columnTree ? -layout.columnTree.extent + 8 : 0) + (transposed && columnGroups ? 14 : 0),
  }), [layout, showRowLabels, transposed, columnGroups, style.showLegend]);

  const getSvgSource = useCallback(() => {
    const xml = new XMLSerializer().serializeToString(fullHeatmapSvg(svgRef.current));
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  }, []);

  const handleExport = settings => runExport(() => {
    const filterStr = `${filter?.viewMode || 'differential'}-${filter?.visualTransform || 'log1p'}-q${filter?.qValueMax ?? 0.05}-log2FC${filter?.log2FcMinAbs ?? 1}`;
    const filename = `heatmap_${chartSubType}_${filterStr}_${dateStamp()}`;
    return exportSvgElement(fullHeatmapSvg(svgRef.current), filename, settings);
  });

  const getTooltipHtml = useCallback((point) => {
    const cell = heatmapHitTest(point, layout, transposed ? cols : rows, transposed ? rows : cols);
    if (!cell) return null;
    const hit = transposed ? { i: cell.j, j: cell.i } : cell;

    const value = matrix[hit.i][hit.j];
    const stat = stats[hit.j];
    if (!stat) return null;
    const label = colLabels[hit.j] || `列 ${hit.j + 1}`;
    const tax = formatTaxonomy(stat.fullName || label);
    const lines = [];
    if (mode === 'diff') {
      lines.push(`<b>${escapeTooltipText(label)}</b>`, `显示变换后的组均值 AD−NC = ${fmt(value, 4)}`, escapeTooltipText(filter?.transformNote || 'log10(丰度+1)'));
    } else {
      lines.push(`<b>样本: ${escapeTooltipText(rowLabels[hit.i])}</b>`, `${escapeTooltipText(filter?.transformNote || 'log10(丰度+1)')} = ${fmt(value, 4)}`);
      if (rowGroups?.[hit.i]) lines.push(`分组: ${escapeTooltipText(rowGroups[hit.i])}`);
    }
    lines.push(escapeTooltipText(tax), `q = ${formatP(stat.qValue ?? stat.p)}`,
      `p = ${formatP(stat.pValue ?? stat.p)}`, `log2FC = ${fmt(stat.log2FC, 3)}`);
    return lines.join('<br/>');
  }, [cols, colLabels, filter, layout, matrix, mode, rowGroups, rowLabels, rows, stats, transposed]);

  const handleMouseMove = useCallback((event, visible) => {
    if (!svgRef.current) return;
    const point = heatmapPoint(event, svgRef.current, layout);
    const x = point?.x - layout.L.left, y = point?.y - layout.L.top;
    const inside = x >= visible.x && x < visible.x + visible.width && y >= visible.y && y < visible.y + visible.height;
    const html = inside ? getTooltipHtml(point) : null;
    if (!html) {
      hide();
      return;
    }
    show(html);
    move(event);
  }, [getTooltipHtml, hide, layout, move, show]);

  const handleOpen = useCallback(() => {
    if (!onOpen) return;
    hide();
    onOpen({
      src: getSvgSource(),
      title,
      interaction: {
        width: layout.totalW,
        height: layout.totalH,
        getTooltipHtml,
      },
    });
  }, [getSvgSource, getTooltipHtml, hide, layout.totalH, layout.totalW, onOpen, title]);

  const standardized = mode !== 'diff' && filter?.visualTransform === 'zscore';
  const diverging = mode === 'diff' || standardized;
  const paletteKey = diverging ? 'divergingPalette' : 'palette';
  const paletteOptions = diverging ? ROW_Z_PALETTE_OPTIONS : SPECIES_ABUNDANCE_PALETTE_OPTIONS;
  const palette = paletteOptions.find(option => option.value === style[paletteKey]) || paletteOptions[0];
  const extent = (standardized ? filter.colorMaxAbs : maxAbs) || 0;
  const min = diverging ? -extent : (filter?.colorMin ?? 0);
  const max = diverging ? extent : (maxV ?? min);
  const fills = useMemo(() => {
    const scale = createHeatmapColorScale(diverging && !extent
      ? { colors: palette.colors, min: -1, max: 1 } : { colors: palette.colors, min, max });
    return matrix.map(row => row.map(value => Number.isFinite(value) ? scale(value) : '#e2e8f0'));
  }, [diverging, extent, matrix, max, min, palette.colors]);
  const displayedFills = useMemo(() => transposed
    ? Array.from({ length: cols }, (_, column) => fills.map(row => row[column])) : fills, [cols, fills, transposed]);
  const preview = useCallback(() => createHeatmapPreview(displayedFills).url, [displayedFills]);
  const heatmapHint = mode === 'diff'
    ? '正值表示 AD 组均值较高，负值表示 NC 组均值较高'
    : standardized ? '物种内标准化：正值高于自身均值，负值低于自身均值；不能跨物种比较绝对丰度'
    : rowGroups && style.showGroups
      ? `色阶表示当前显示变换值 · 分组条：${colorBlindFriendly ? '橙色=AD 蓝色=NC' : '红色=AD 绿色=NC'}`
      : '颜色表示当前显示变换值；色阶范围随当前矩阵计算';
  const description = [
    heatmapHint, filter?.selectionNote, filter?.transformNote, filter?.analysisKey,
    filter?.clustering === 'grouped' ? '按组排列' : hasDendrograms ? '欧氏距离 / average 聚类' : null,
  ].filter(Boolean).join(' · ');
  const styleFields = [
    { key: 'transposed', label: '交换横纵轴', type: 'toggle' },
    { key: paletteKey, label: '配色方案', type: 'palette', options: paletteOptions,
      description: diverging ? '发散色系 · 左侧负值，中心零，右侧正值' : '连续色系 · 左侧低值，右侧高值' },
    ...STYLE_FIELDS.filter(field => mode !== 'diff' || field.key !== 'showRows'),
    ...(hasDendrograms ? [{ key: 'showTrees', label: '聚类树', type: 'switch' }] : []),
    ...(rowGroups ? [{ key: 'showGroups', label: '分组条', type: 'switch' }] : []),
    { key: 'showGrid', label: '单元格边界', type: 'switch' },
  ];

  return (
    <section className={`heatmap-panel ${compact ? 'heatmap-panel--compact' : ''}`}>
      <div className="heatmap-panel__toolbar chart-toolbar-line">
        <div className="heatmap-panel__toolbar-heading">
          <div className="heatmap-panel__toolbar-title">
            <h3>{title}</h3>
            <span>{heatmapHint}</span>
          </div>
          <div className="heatmap-panel__zoom" ref={setZoomTarget} />
        </div>
        <WorkspaceSlot name="style"><ChartStyleToolbar fields={styleFields} values={style} onChange={onStyleChange} onReset={onStyleReset} /></WorkspaceSlot>
        <WorkspaceSlot name="tools">
          <ChartFrameActionGroup
            ariaLabel={`${title}操作`}
            actions={[
              ...(onOpen ? [{ id: 'expand', icon: 'expand', label: `放大${title}`, onClick: handleOpen }] : []),
              { id: 'export', icon: 'export', supportsCustomSize: true,
                label: exporting ? '正在导出热图' : `导出${title}`, onClick: handleExport, disabled: exporting,
                suggestedSize: { width: layout.totalW, height: layout.totalH },
                summary: '当前热图的全部单元格、标签和色阶随图导出。图形等比缩放以保留完整内容。' },
            ]}
          />
        </WorkspaceSlot>
      </div>
      {exportStatus === 'error' ? <p role="alert" className="chart-notice">热图导出失败，请重试。</p> : null}
      <NumericHeatmapViewport grid={style.showGrid} palette={palette.value} toolbarTarget={zoomTarget}
        world={world} resetKey={matrix} insets={insets} preview={preview}
        extraRight={Math.max(layout.rowTree ? layout.rowTree.extent + 8 : 0, showColumnLabels ? 58 : 0)}
        extraBottom={showColumnLabels ? 65 : 0}
        viewportHeight={rowViewport(layout.gridH / layout.ch, {
          chrome: layout.L.top + layout.L.bottom, row: 38, min: 260, max: 740, preferred: '61dvh',
        })}
        initialScale={!fitEntireMatrix && Math.max(rows, cols) > 80 ? 0.5 : undefined}
        transposed={transposed} navigationBottomInset={12} touchPan ariaLabel={title}>
        {({ camera, visible, panMode }) => <div
            onClick={event => { if (!event.altKey) handleOpen(); }}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                handleOpen();
              }
            }}
            role="button"
            tabIndex={0}
            aria-label={`${title}，按回车放大`}
            style={{ position: 'absolute', left: camera.x - layout.L.left * camera.k,
              top: camera.y - layout.L.top * camera.k, width: layout.totalW * camera.k }}
          >
            <HeatmapSvg svgRef={svgRef} title={title} description={description} layout={layout} fills={displayedFills}
              rowLabels={transposed ? colLabels : rowLabels} colLabels={transposed ? rowLabels : colLabels}
              mode={mode} min={min} max={max} diverging={diverging}
              rowGroups={transposed ? undefined : rowGroups} columnGroups={transposed ? rowGroups : undefined} groupColors={groupColors}
              rowDendrogram={transposed ? columnDendrogram : rowDendrogram} columnDendrogram={transposed ? rowDendrogram : columnDendrogram}
              rowLeafOrder={transposed ? columnLeafOrder : rowLeafOrder} columnLeafOrder={transposed ? rowLeafOrder : columnLeafOrder}
              colorBlindFriendly={colorBlindFriendly}
              style={style} colors={palette.colors} cameraScale={camera.k} visible={visible}
              onMouseMove={event => {
                if (panMode || event.altKey || event.buttons) hide();
                else handleMouseMove(event, visible);
              }} onMouseLeave={hide} />
        </div>}
      </NumericHeatmapViewport>
      <Tooltip />
      <HeatmapDataTable
        title={title}
        matrix={matrix}
        rowLabels={rowLabels}
        colLabels={colLabels}
      />
    </section>
  );
});

/* ====== 主组件 ====== */

function HeatmapPlots({ data, featureLabel = '物种', analysisPanel, researchObjects }) {
  const result = data;
  const { colorBlindFriendly } = useColorVision();
  const groupColors = colorBlindFriendly ? COLORBLIND_GROUP_COLORS : GROUP_COLORS;
  const resolvedFeatureLabel = result?.featureLabel || featureLabel;
  const explicit = researchObjects?.mode === 'explicit';
  const [lightboxImage, setLightboxImage] = useState(null);
  const [activeView, setActiveView] = useState('ad');
  const [style, setStyle] = useState(DEFAULT_STYLE);
  const panelId = useId();

  const stats = Array.isArray(result?.stats) ? result.stats : null;
  const adMatrix = Array.isArray(result?.adMatrix) ? result.adMatrix : null;
  const ncMatrix = Array.isArray(result?.ncMatrix) ? result.ncMatrix : null;
  const diffMatrix = Array.isArray(result?.diffMatrix) ? result.diffMatrix : null;
  const adLabels = Array.isArray(result?.adLabels) ? result.adLabels : null;
  const ncLabels = Array.isArray(result?.ncLabels) ? result.ncLabels : null;
  const colLabels = Array.isArray(result?.colLabels) ? result.colLabels : null;
  const diffLabels = Array.isArray(result?.diffLabels) ? result.diffLabels : DEFAULT_DIFF_LABELS;

  const colOrder = useMemo(
    () => validColumnOrder(result?.colOrder, colLabels?.length ?? 0),
    [result?.colOrder, colLabels]
  );

  const orderedData = useMemo(() => {
    if (!stats || !adMatrix || !ncMatrix || !diffMatrix || !colLabels) return null;
    return {
      stats: colOrder.map(index => stats[index]),
      colLabels: colOrder.map(index => colLabels[index]),
      adMatrix: reorderMatrix(adMatrix, colOrder),
      ncMatrix: reorderMatrix(ncMatrix, colOrder),
      diffMatrix: reorderMatrix(diffMatrix, colOrder),
    };
  }, [adMatrix, colLabels, colOrder, diffMatrix, ncMatrix, stats]);

  const combinedData = useMemo(() => {
    if (!orderedData || !adLabels || !ncLabels) return null;
    return buildCombinedHeatmapData(result, orderedData);
  }, [adLabels, ncLabels, orderedData, result]);

  const handleOpen = useCallback((image) => {
    setLightboxImage(image);
  }, []);

  const handleClose = useCallback(() => {
    setLightboxImage(null);
  }, []);

  if (!result) return <div className="placeholder"><p>暂无数据</p></div>;
  if (result.error) return <div className="placeholder"><p>{result.error}</p></div>;

  if (!stats || !adMatrix || !ncMatrix || !diffMatrix || !adLabels || !ncLabels || !colLabels || !orderedData) {
    return (
      <>{analysisPanel}<div className="placeholder placeholder--error">
        <span className="placeholder-icon">&#9888;</span>
        <p>热图数据结构不完整</p>
        <small>请确认当前图表接口返回的是 heatmap 缓存 JSON。</small>
      </div></>
    );
  }

  const columnClustering = { columnDendrogram: result.dendrograms?.columns, columnLeafOrder: colOrder };
  const views = {
    ad: {
      ...columnClustering, rowDendrogram: result.dendrograms?.adRows, rowLeafOrder: result.dendrograms?.adRows?.order,
      label: 'AD 组丰度热图', title: 'AD 组丰度热图', matrix: orderedData.adMatrix,
      rowLabels: adLabels, mode: 'abundance', chartSubType: 'AD-abundance',
    },
    nc: {
      ...columnClustering, rowDendrogram: result.dendrograms?.ncRows, rowLeafOrder: result.dendrograms?.ncRows?.order,
      label: 'NC 组丰度热图', title: 'NC 组丰度热图', matrix: orderedData.ncMatrix,
      rowLabels: ncLabels, mode: 'abundance', chartSubType: 'NC-abundance',
    },
    combined: {
      ...combinedData,
      label: '合并丰度热图',
      title: result.display?.clustering === 'grouped' ? 'AD + NC 合并丰度热图（按组排列）' : 'AD + NC 合并丰度热图（层次聚类）',
      mode: 'abundance', chartSubType: 'AD-NC-combined-abundance', compact: true,
    },
    diff: {
      ...columnClustering,
      label: '组均值差热图',
      title: result.display ? `组均值差热图 (AD − NC，${result.display.visualTransform})` : '差异热图 (AD − NC 平均 log 丰度)',
      matrix: orderedData.diffMatrix, rowLabels: diffLabels, mode: 'diff', chartSubType: 'diff',
    },
  };
  const plot = views[activeView];

  return (
    <div className="chart-plain chart-plain--document">
      <div className="heatmap-view-controls">
        <SegmentedControl className="heatmap-view-switch" role="group" aria-label="热图视图">
          {Object.entries(views).map(([key, view]) => (
            <button key={key} type="button" aria-pressed={activeView === key} aria-controls={panelId}
              onClick={() => setActiveView(key)}><span>{view.label}</span></button>
          ))}
        </SegmentedControl>
        <div className="chart-info-strip">
          {explicit
            ? <span><b>自选 {researchObjects.requestedCount} 个{resolvedFeatureLabel}</b> · 当前展示 {stats.length} 个</span>
            : <span><b>{result.display?.viewMode === 'exploratory' ? '探索性' : '差异'}{resolvedFeatureLabel}：</b>{stats.length}</span>}
          <span style={{ color: GROUP_TEXT_COLORS.AD }}><b>AD：</b>{adLabels.length} 样本</span>
          <span style={{ color: GROUP_TEXT_COLORS.NC }}><b>NC：</b>{ncLabels.length} 样本</span>
          <span><b>列排序：</b>{result.display?.clustering === 'grouped' ? '选择排名' : '层次聚类（average linkage）'}</span>
        </div>
      </div>
      {result.valueTransformNote && !(result.summary && result.analysisRecord) ? <p className="chart-toolbar__summary">{result.valueTransformNote}</p> : null}
      <div id={panelId} className="heatmap-view-panel">
        {plot.matrix ? <HeatmapPanel key={activeView} {...plot}
          colLabels={orderedData.colLabels} stats={orderedData.stats}
          maxV={result.maxV} maxAbs={result.maxAbs} filter={result.filter}
          fitEntireMatrix={Boolean(result.rankedDisplay?.unpaged)}
          onOpen={handleOpen} colorBlindFriendly={colorBlindFriendly} groupColors={groupColors}
          style={style} onStyleChange={(key, value) => setStyle(current => ({ ...current, [key]: value }))}
          onStyleReset={() => setStyle(DEFAULT_STYLE)}
        /> : <section className="chart-notice">
          <strong>合并聚类热图需要重新预计算数据</strong>
          <p>当前缓存缺少共同聚类树信息。可通过上方按钮查看其它热图。</p>
        </section>}
      </div>

      {analysisPanel}

      {lightboxImage && createPortal(
        <HeatmapLightbox
          image={lightboxImage}
          onClose={handleClose}
        />,
        document.fullscreenElement || document.body
      )}
    </div>
  );
}

function Heatmap(props) {
  const analysisPanel = <HeatmapAnalysisPanel data={props.data} projection={props.projection}
    onExplore={props.onExplore} researchObjects={props.researchObjects} />;
  return <div className="heatmap-workspace">
    {props.data?.summary && props.data?.error ? analysisPanel : <HeatmapPlots {...props} analysisPanel={analysisPanel} />}
  </div>;
}

export default Heatmap;
