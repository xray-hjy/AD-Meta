import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import EChart from '../../../shared/charts/echarts/HeatmapEChart';
import '../../../shared/charts/echarts/CartesianEChart';
import '../../../shared/charts/echarts/TreeEChart';
import { NumericHeatmapSurface, StateHeatmapSurface } from '../../../shared/charts/heatmap/HeatmapSurface';
import { transposeCellCamera } from '../../../shared/charts/heatmap/heatmapGeometry';
import { presenceLegend } from '../../../shared/charts/heatmap/heatmapStateCells';
import { chartTextMetrics } from '../../../shared/charts/appearance/chartLabel';
import ChartViewport from '../../../shared/charts/viewport/ChartViewport';
import ZoomableChartViewport from '../../../shared/charts/viewport/ZoomableChartViewport';
import ChartStyleToolbar from '../../../shared/charts/appearance/ChartStyleToolbar';
import ChartContextBar from '../../../shared/charts/frame/ChartContextBar';
import useChartStylePreferences from '../../../shared/charts/appearance/useChartStylePreferences';
import { useChartFrameActions, useChartFrameToolbarTarget } from '../../../shared/charts/frame/ChartFrameActionsContext';
import { applyChartExportSettings, exportEChart } from '../../../shared/charts/export/chartExport';
import useChartExport from '../../../shared/charts/export/useChartExport';
import { HEATMAP_PALETTE_OPTIONS } from '../../../shared/charts/heatmap/heatmapPalettes';
import { researchPaletteOptions } from '../../../shared/charts/palettes/researchPalettes';
import { GROUP_COLORS } from '../../../shared/charts/palettes/groupPalette';
import { PRESENCE_PALETTES, functionalMatrixPreview, presencePalette } from './magPresencePalette';
import { functionalMatrixGeometry } from './magFunctionalGeometry';
import { MagChartInteractionTools } from '../charts/MagToolbar';

const DEFAULTS = { presencePalette: 'light-teal', palette: 'pubugn', labels: true, hover: true, borders: false, annotations: true,
  transposed: false, values: false, grid: true, legend: true, fontSize: '11', pointSize: '7', dendrograms: true };

function CameraSurface({ option, world, visible, plot, dimensions, camera, onEvents, chartRef, label }) {
  const fromX = Math.max(0, visible.x), toX = Math.min(world.width, visible.x + visible.width);
  const fromY = Math.max(0, visible.y), toY = Math.min(world.height, visible.y + visible.height);
  const x0 = fromX / world.width * 100, x1 = toX / world.width * 100;
  const y0 = fromY / world.height * 100, y1 = toY / world.height * 100;
  const scale = camera?.k || 1;
  const gridLeft = (camera?.x ?? plot.left) + fromX * scale;
  const gridTop = (camera?.y ?? plot.top) + fromY * scale;
  const visualMap = option.visualMap.orient === 'horizontal'
    ? { ...option.visualMap, left: Math.min(gridLeft, Math.max(4, dimensions.width - 265)),
      top: Math.max(4, gridTop - option.grid.top + option.visualMap.top) }
    : option.visualMap;
  const rendered = { ...option, grid: { outerBoundsMode: 'none', left: gridLeft, top: gridTop,
    width: Math.max(1, (toX - fromX) * scale), height: Math.max(1, (toY - fromY) * scale) },
    visualMap,
    dataZoom: [{ type: 'inside', disabled: true, xAxisIndex: 0, start: x0, end: x1, filterMode: 'filter' },
      { type: 'inside', disabled: true, yAxisIndex: 0, start: option.yAxis.inverse ? y0 : 100 - y1, end: option.yAxis.inverse ? y1 : 100 - y0, filterMode: 'filter' }] };
  return <EChart ref={chartRef} option={rendered} replaceMerge={['series', 'visualMap', 'dataZoom', 'graphic']} showDataTable={false}
    opts={{ renderer: 'svg', width: dimensions.width, height: dimensions.height }} style={{ width: dimensions.width, height: dimensions.height }} onEvents={onEvents}
    ariaLabel={label} frameActions />;
}

export default function MagFunctionalChart({ kind, data, buildOption, onSelect, onAxis, onBrush, height = 520, camera = false, label = 'MAG 功能图形' }) {
  const preferences = useChartStylePreferences(`mag-functional-${kind}`);
  const categorical = kind === 'overview';
  const binary = camera && data.valueKind === 'presence';
  const MatrixSurface = binary ? StateHeatmapSurface : NumericHeatmapSurface;
  const grouped = ['coverage', 'signals', 'community-ko', 'comparison-distribution', 'coverage-sensitivity'].includes(kind);
  const style = useMemo(() => ({ ...DEFAULTS, discretePalette: categorical ? 'brewer-paired' : grouped ? 'current-groups' : 'mag-accent', ...preferences.values }), [preferences.values, categorical, grouped]);
  const target = useChartFrameToolbarTarget();
  const host = useRef(null), [width, setContainerWidth] = useState(800);
  const ranking = kind.includes('ranking');
  const minWidth = ranking ? 280 : 520;
  const containerWidth = Math.max(minWidth, width);
  useEffect(() => {
    const measure = () => { if (host.current?.clientWidth) setContainerWidth(host.current.clientWidth); };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (host.current) observer?.observe(host.current);
    return () => observer?.disconnect();
  }, []);
  const option = useMemo(() => {
    const built = buildOption(data, { ...style, containerWidth });
    const decorateAxis = axis => ({ ...axis, axisLabel: { ...axis.axisLabel, show: axis.axisLabel?.show !== false && style.labels, fontSize: Number(style.fontSize) },
      ...(axis.splitLine ? { splitLine: { ...axis.splitLine, show: style.grid && axis.splitLine.show !== false } } : {}) });
    return { ...built, textStyle: { ...built.textStyle, fontSize: Number(style.fontSize) },
      ...(built.legend ? { legend: { ...built.legend, show: style.legend } } : {}),
      xAxis: Array.isArray(built.xAxis) ? built.xAxis.map(decorateAxis) : built.xAxis ? decorateAxis(built.xAxis) : undefined,
      yAxis: Array.isArray(built.yAxis) ? built.yAxis.map(decorateAxis) : built.yAxis ? decorateAxis(built.yAxis) : undefined };
  }, [buildOption, data, style, containerWidth]);
  const [brushing, setBrushing] = useState(false);
  const { status, exporting, runExport } = useChartExport();
  const exportStatus = { exporting: '正在导出…', success: '图像已导出', error: '导出失败，请重试' }[status];
  const chart = useRef(null);
  const fields = [
    ...(camera ? [{ key: 'transposed', label: '交换横纵轴', type: 'toggle' },
      { key: binary ? 'presencePalette' : 'palette', label: '配色', type: 'palette', options: binary ? PRESENCE_PALETTES : HEATMAP_PALETTE_OPTIONS,
        description: binary ? '浅色系 / 深色系各 6 组 · 色样依次为命中、未命中、不可评价' : '连续色板 · log1p(注释基因计数)' },
      { key: 'annotations', label: '质量旁注', type: 'switch' }, { key: 'borders', label: '单元格边界', type: 'switch', more: true },
      ...(data?.dendrograms ? [{ key: 'dendrograms', label: '聚类树', type: 'switch', more: true }] : [])] : []),
    ...(!camera && (categorical || grouped || kind.includes('ranking')) ? [{ key: 'discretePalette', label: '配色', type: 'palette', discrete: true,
      options: [...(categorical ? [] : [{ value: grouped ? 'current-groups' : 'mag-accent', label: grouped ? '当前 AD / NC 配色' : 'MAG 主题色', colors: grouped ? [GROUP_COLORS.AD, GROUP_COLORS.NC] : ['#a44060', '#a44060'] }]),
        ...researchPaletteOptions(categorical ? 'taxonomy' : 'quality', { palette: style.discretePalette })] }] : []),
    { key: 'labels', label: '标签', type: 'switch' }, { key: 'hover', label: '悬浮', type: 'switch' },
    ...(camera || kind.includes('ranking') ? [{ key: 'values', label: '数值', type: 'switch', more: true }] : []),
    ...(!camera && option.xAxis ? [{ key: 'grid', label: '网格', type: 'switch', more: true }] : []),
    ...(option.legend ? [{ key: 'legend', label: '图例', type: 'switch', more: true }] : []),
    { key: 'fontSize', label: '字号', options: [{ value: '10', label: '小' }, { value: '11', label: '中' }, { value: '13', label: '大' }], more: true },
    ...(['overview', 'coverage', 'signals', 'community-ko'].includes(kind) ? [{ key: 'pointSize', label: '点大小', options: [{ value: '5', label: '小' }, { value: '7', label: '中' }, { value: '10', label: '大' }], more: true }] : []),
  ];
  const setBrushMode = next => {
    setBrushing(next);
    chart.current?.getEchartsInstance()?.dispatchAction({ type: 'takeGlobalCursor', key: 'brush', brushOption: { brushType: next ? 'rect' : false } });
  };
  const tools = <div className="mag-chart-tools">
    <ChartStyleToolbar foldable={ranking} fields={fields} values={style} onChange={preferences.update} onReset={preferences.reset} />
    {onBrush && <MagChartInteractionTools brushing={brushing} onBrushToggle={() => setBrushMode(!brushing)} onClear={() => {
      chart.current?.getEchartsInstance()?.dispatchAction({ type: 'brush', areas: [] });
      setBrushMode(false);
      onBrush([]);
    }} />}
    {exportStatus && <span className="mag-muted" role="status">{exportStatus}</span>}
  </div>;
  const actions = useMemo(() => [{ id: 'export', icon: 'export', label: '导出图像', supportsCustomSize: true,
    suggestedSize: { width: 1400, height: Math.max(800, kind === 'comparison-distribution' ? Math.ceil((data?.items.length || 1) / 2) * 270 : 800) },
    disabled: exporting, onClick: (settings = {}) => runExport(() => {
      const width = settings.width || 1400, h = settings.height || 900;
      const selected = chart.current?.getEchartsInstance?.()?.getOption?.()?.legend?.[0]?.selected;
      const full = ranking || kind === 'comparison-distribution' ? buildOption(data, { ...style, containerWidth: width, containerHeight: h }) : option;
      return exportEChart(chart, applyChartExportSettings({ fileName: `MAG-${kind}-${(data?.projectionFingerprint || data?.release || '').slice(0, 12)}`, rasterizeSvg: true,
        prepareOption: () => ({ ...full, ...(full.legend ? { legend: { ...full.legend, selected } } : {}),
          tooltip: { show: false }, brush: undefined, dataZoom: undefined, backgroundColor: '#fff', animation: false }) },
      { ...settings, width, height: h, format: settings.format || 'svg' }));
    }) }], [kind, ranking, data, option, buildOption, style, exporting, runExport]);
  useChartFrameActions(actions);
  const events = {
    click: p => {
      if (p.componentType === 'series') onSelect?.(p.data);
      if (p.componentType === 'xAxis' || p.componentType === 'yAxis') onAxis?.({ axis: p.componentType, value: p.value, transposed: style.transposed });
    },
    brushselected: event => {
      const entries = event.batch?.[0]?.selected || [];
      onBrush?.([...new Set(entries.flatMap(s => s.dataIndex.map(i => option.series[s.seriesIndex]?.data[i]?.magId)).filter(Boolean))]);
    },
  };
  const geometry = useMemo(() => functionalMatrixGeometry(option.yAxis?.data?.length || 1, option.xAxis?.data?.length || 1), [option.xAxis, option.yAxis]);
  const world = geometry.world;
  const matrixLeft = useMemo(() => {
    if (!camera) return 0;
    const { axisLabel, data: rows } = option.yAxis;
    const { measure } = chartTextMetrics(axisLabel.fontSize);
    const labelWidth = axisLabel.show ? rows.reduce((width, id) =>
      Math.max(width, measure(axisLabel.formatter(id))), 0) : 0;
    // Keep room for rotated column labels, quality tracks and dendrograms.
    return Math.max(axisLabel.show ? 92 : 16, option.grid.left - axisLabel.width + Math.min(axisLabel.width, Math.ceil(labelWidth)));
  }, [camera, option]);
  const matrixOption = useMemo(() => binary
    ? { ...option, graphic: presenceLegend(presencePalette(style), { horizontal: true }) }
    : option, [binary, option, style]);
  const preview = useMemo(() => {
    if (!camera) return '';
    const colors = HEATMAP_PALETTE_OPTIONS.find(p => p.value === style.palette)?.colors || ['#edf0f4', '#0a5747'];
    return functionalMatrixPreview(data, style, colors);
  }, [camera, data, style]);
  const actualHeight = kind === 'comparison-distribution' ? Math.ceil((data?.items.length || 1) / (containerWidth > 900 ? 2 : 1)) * 270
    : ranking ? Math.max(260, Math.min(24, data?.items.length || 1) * 25 + 84) : height;
  return <div className="mag-functional-chart" ref={host}>
    {target ? createPortal(tools, target) : tools}
    {camera ? <><ChartContextBar summary={<span>已载入 {data.mags.length} 个 MAG × {data.features.length} 项功能</span>} label="矩阵读法">
      <p>在全局预览中滚轮缩放、拖动定位。“全图”将完整矩阵收入视口，“1:1”恢复单元格原尺寸。缩略图抽样用于定位，数值以主图为准。</p>
      <p>质量旁注为完整度和污染率。{binary ? '主题色表示命中，带色边的浅色格表示本次未命中，斜纹表示不可评价。红框标记当前交互高亮。' : '连续颜色映射 log1p(基因计数)。悬浮提示和下载保留原始计数。'}</p>
      {data.methods?.meaning && <p>{data.methods.meaning} {data.methods.clustering}。行 / 列排列为 {data.methods.rowOrder} / {data.methods.columnOrder}。</p>}
      {kind === 'matrix' && <p>点击功能标题查看携带者，点击单元格查询基因。判断低完整度 MAG 的功能缺失还需独立证据。</p>}
    </ChartContextBar><MatrixSurface grid={style.borders} palette={binary ? style.presencePalette : style.palette}>
      <ZoomableChartViewport world={world} resetKey={data.projectionFingerprint} preview={preview}
        coordinateKey={style.transposed} remapCamera={view => transposeCellCamera(view,
          geometry.transposedCellWidth / geometry.cellHeight, geometry.cellWidth / geometry.cellHeight)}
        minimumViewportWidth={Math.max(320, matrixLeft + 240)} initialScale={1} initialNavigationOpen={false} previewStretch
        insets={{ left: matrixLeft, minLeft: matrixLeft, top: option.grid.top }} navigationBottomInset={style.labels ? 100 : 16}
        viewportHeight={`clamp(280px, 62dvh, ${geometry.viewportHeight}px)`} ariaLabel={label}>
        {viewport => <CameraSurface {...viewport} world={world} option={matrixOption} onEvents={events} label={label} chartRef={chart} />}
      </ZoomableChartViewport>
    </MatrixSurface></> : <ChartViewport variant="natural" minWidth={minWidth} minHeight={actualHeight} ariaLabel={`${label}，可横向滚动`}>
      <EChart ref={chart} option={option} replaceMerge={['series', 'visualMap', 'dataZoom', 'xAxis', 'yAxis', 'grid']}
      opts={{ renderer: 'svg', width: containerWidth, height: actualHeight }} style={{ height: actualHeight }} frameActions showDataTable={false} ariaLabel={label} onEvents={events} />
    </ChartViewport>}
  </div>;
}
