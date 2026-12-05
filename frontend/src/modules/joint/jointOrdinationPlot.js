import { scatterSelectionSeries } from '../../shared/charts/echarts/scatterSelection';
import { escapeTooltipText } from '../../shared/lib/tooltipHtml';

const DEFAULT_SYMBOLS = { AD: 'circle', NC: 'diamond' };
export const PCA_SYMBOL_LABELS = {
  circle: '圆形', diamond: '菱形', rect: '方形', roundRect: '圆角方形', triangle: '三角形',
};
export const PCA_POINT_OPACITY = { min: 10, max: 100, defaultValue: 82 };
const STACKED_MAX_WIDTH = 639;
const AXIS_LAYOUT = { type: 'value', scale: true, nameLocation: 'middle' };
const axLabel = (axis, fraction) => `PC${axis}${Number.isFinite(fraction) ? `（${(fraction * 100).toFixed(1)}%）` : ''}`;
export const batchLabel = value => value == null || value === '' ? '批次未记录' : `批次 ${value}`;

function sampleSeries(points, { colorBy, colors, activeSample, selectionEnabled, showSampleLabel,
  symbols = DEFAULT_SYMBOLS, pointOpacity = PCA_POINT_OPACITY.defaultValue }) {
  const byBatch = colorBy === 'batch';
  const category = point => byBatch ? batchLabel(point.batch) : point.group;
  const names = byBatch ? [...new Set(points.map(category))].sort((a, b) => a.localeCompare(b, 'zh', { numeric: true })) : ['AD', 'NC'];
  return names.flatMap((name, index) => {
    const color = colors[index % colors.length];
    const series = {
      name,
      type: 'scatter',
      symbol: byBatch ? 'circle' : symbols[name],
      symbolSize: 8,
      cursor: selectionEnabled ? 'pointer' : 'default',
      itemStyle: { color, opacity: pointOpacity / 100 },
      emphasis: { scale: 1.25, itemStyle: { opacity: 1 } },
    };
    const data = points.filter(point => category(point) === name).map(point => ({
      ...point,
      id: point.sampleCode,
      name: point.sampleCode,
      symbol: symbols[point.group] || 'circle',
      value: [point.x, point.y],
    }));
    const selected = selectionEnabled && data.find(point => point.sampleCode === activeSample);
    return scatterSelectionSeries({ ...series, data }, selected, { color, label: showSampleLabel ? selected?.sampleCode : undefined });
  });
}

export function resolvePcaSymbols(adSymbol, ncSymbol) {
  return {
    AD: Object.hasOwn(PCA_SYMBOL_LABELS, adSymbol) ? adSymbol : DEFAULT_SYMBOLS.AD,
    NC: Object.hasOwn(PCA_SYMBOL_LABELS, ncSymbol) ? ncSymbol : DEFAULT_SYMBOLS.NC,
  };
}

export function combinedOrdinationLayout(panels, width) {
  const stacked = width <= STACKED_MAX_WIDTH;
  return {
    grid: stacked ? [
      { left: 60, right: 24, top: '15%', bottom: '55%' },
      { left: 60, right: 24, top: '62%', bottom: '8%' },
    ] : [
      { left: 60, right: '53%', top: 78, bottom: 52 },
      { left: '56%', right: 24, top: 78, bottom: 52 },
    ],
    title: panels.map(({ title }, index) => ({
      text: title,
      left: stacked ? '50%' : ['26%', '77%'][index],
      top: stacked ? ['7%', '54%'][index] : 42,
      textAlign: 'center',
      textStyle: { fontSize: 13, fontWeight: 600 },
    })),
  };
}

export function ordinationScatterOption(panels, style) {
  const combined = panels.length > 1;
  const layout = combined ? combinedOrdinationLayout(panels, Infinity) : { grid: { left: 60, right: 24, top: 54, bottom: 52 } };
  const axes = axis => panels.map(({ result }, gridIndex) => ({
    ...AXIS_LAYOUT,
    gridIndex,
    name: result?.aligned ? `对齐轴 ${axis}` : axLabel(axis, result?.explainedVariance?.[axis - 1]),
    nameGap: axis === 1 ? 26 : 41,
  }));
  const series = panels.flatMap(({ result }, index) => sampleSeries(result?.points || [], style)
    .map(item => ({ ...item, xAxisIndex: index, yAxisIndex: index })));
  return {
    animation: false,
    toolbox: { show: false },
    ...layout,
    legend: { top: 9, type: 'scroll', selectedMode: false, itemWidth: 13, itemHeight: 9,
      data: [...new Set(series.filter(item => item.type === 'scatter').map(item => item.name))] },
    xAxis: axes(1),
    yAxis: axes(2),
    tooltip: { trigger: 'item', confine: true, formatter: ({ data }) => data ?
      `<strong>${escapeTooltipText(data.sampleCode)}</strong><br/>${escapeTooltipText(data.group)} · ${escapeTooltipText(batchLabel(data.batch))}<br/>${data.x.toFixed(3)}, ${data.y.toFixed(3)}` : '' },
    brush: { toolbox: [], xAxisIndex: combined ? 'all' : 0, yAxisIndex: combined ? 'all' : 0, brushMode: 'single',
      throttleType: 'debounce', throttleDelay: 70, outOfBrush: { opacity: .2 }, inBrush: { opacity: 1 } },
    series,
    ...(combined ? { media: [
      { query: { maxWidth: STACKED_MAX_WIDTH }, option: combinedOrdinationLayout(panels, STACKED_MAX_WIDTH) },
      { option: layout },
    ] } : {}),
  };
}
