import { graphic } from 'echarts/core';
import { escapeTooltipText } from '../../../../shared/lib/tooltipHtml';
import { EXTENDED_AD_NC_PALETTES } from '../../../../shared/charts/palettes/adNcPalettes';
import { researchPaletteOptions } from '../../../../shared/charts/palettes/researchPalettes';
import { extendCategoricalPalette } from '../../../../shared/charts/palettes/categoricalPalette';
import { numericHeatmapOption } from '../../../../shared/charts/heatmap/heatmapPresentation';

export const PHYLUM_VIEWS = [
  { key: 'grouped', name: '分组条形图', use: '逐门比较各组均值，聚焦低丰度门' },
  { key: 'stacked', name: '分组堆叠柱状图', use: '每组一柱，比较组平均组成' },
  { key: 'samples', name: '样本堆叠柱状图', use: '每样本一柱，查看个体组成与异质性' },
  { key: 'heatmap', name: '门级丰度热图', use: '逐样本查看高低丰度与检出分布' },
  { key: 'box', name: '分布箱线图', use: '选择单个门，查看零值、主体与极端值' },
  { key: 'difference', name: '均值差点图', use: 'AD 均值减 NC 均值；描述方向和幅度' },
];
const PALETTE = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00', '#6b6b24', '#8b5cf6', '#0d9488', '#a85556'];
const DIFFERENCE_BLUE = '#0072B2';
const DIRECTION_PALETTES = researchPaletteOptions('pathway');
const CATEGORY_PALETTES = researchPaletteOptions('taxonomy');
const DEFAULT_DIFFERENCE_PALETTE = { value: 'default', label: '默认蓝色', colors: [DIFFERENCE_BLUE] };
const DEFAULT_CATEGORY_PALETTE = { value: 'default', label: '默认分类色', colors: ['#4f96c4', '#5caa87', '#a478ae', '#db805f', '#ad9a49'] };
const ACCESSIBLE_CATEGORY_PALETTE = { value: 'default', label: '默认分类色', colors: PALETTE };
const HEAT_PALETTES = [
  { value: 'default', label: '蓝色', colors: ['#f8fafc', '#93c5fd', '#1e40af'] },
  { value: 'viridis', label: 'Viridis', colors: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'] },
  { value: 'cividis', label: 'Cividis', colors: ['#00224e', '#434e6c', '#7d7c78', '#bcae6c', '#fee838'] },
  { value: 'teal', label: '青绿', colors: ['#f0fdfa', '#5eead4', '#0f766e', '#134e4a'] },
];

const defaultCategoryPalette = accessible => accessible ? ACCESSIBLE_CATEGORY_PALETTE : DEFAULT_CATEGORY_PALETTE;

export function phylumCategoryNames(data) {
  return [...new Set([...(data?.sourceItems || []), ...(data?.items || [])].map(item => item.feature))];
}

export function phylumPaletteOptions(view, accessible, categories = 0) {
  if (view === 'heatmap') return HEAT_PALETTES;
  if (view === 'stacked' || view === 'samples') return [defaultCategoryPalette(accessible), ...CATEGORY_PALETTES].map(palette => {
    if (categories <= palette.colors.length) return palette;
    const label = palette.shortLabel || palette.label;
    return { ...palette, colors: extendCategoricalPalette(palette.colors, categories),
      shortLabel: label, label: `${label} · ${categories} 色（扩展）` };
  });
  return view === 'difference' ? [DEFAULT_DIFFERENCE_PALETTE, ...DIRECTION_PALETTES] : EXTENDED_AD_NC_PALETTES;
}

export function precise(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  if (number === 0) return '0';
  return Math.abs(number) < 0.001 ? number.toExponential(4) : String(Number(number.toPrecision(7)));
}
export function shownSamples(data, sort, phylum) {
  return [...(data.samples || [])].sort((a, b) => a.group.localeCompare(b.group)
    || (sort === 'abundance' ? Number(b.values[phylum] || 0) - Number(a.values[phylum] || 0) : 0)
    || a.sample.localeCompare(b.sample));
}

export function phylumLegendGridTop(legend, width, baseTop = 104) {
  if (!legend?.show || !legend.data?.length) return baseTop;
  const availableWidth = width - legend.left - legend.right;
  let rowWidth = 0;
  let rows = 1;
  for (const name of legend.data) {
    const text = new graphic.Text({ style: { ...legend.textStyle, text: name } });
    const itemWidth = legend.itemWidth + 5 + Math.ceil(text.getBoundingRect().width);
    if (rowWidth > 0 && rowWidth + legend.itemGap + itemWidth > availableWidth) {
      rows += 1;
      rowWidth = 0;
    }
    rowWidth += (rowWidth > 0 ? legend.itemGap : 0) + itemWidth;
  }
  const rowHeight = Math.max(legend.itemHeight, legend.textStyle.lineHeight);
  const legendHeight = rows * rowHeight + (rows - 1) * legend.itemGap;
  return Math.max(baseTop, legend.top + legendHeight + 50);
}

const SAMPLE_LABEL_WIDTH = 152;
const SAMPLE_LABEL_MARGIN = 10;
const SLIDER_HEIGHT = 32;
const SLIDER_BOTTOM = 18;

function sampleAxes(fontSize, heatmap) {
  const lineHeight = fontSize + 4;
  const labelExtent = Math.ceil((SAMPLE_LABEL_WIDTH + lineHeight) * Math.SQRT1_2);
  return {
    axisLabel: { fontSize, fontFamily: 'sans-serif', lineHeight, rotate: 45, margin: SAMPLE_LABEL_MARGIN,
      width: SAMPLE_LABEL_WIDTH, overflow: 'truncate', hideOverlap: true },
    left: heatmap ? 190 : labelExtent + 14,
    bottom: SLIDER_BOTTOM + SLIDER_HEIGHT + lineHeight + 10 + SAMPLE_LABEL_MARGIN + labelExtent,
  };
}

function sampleZoom(count) {
  return [
    { type: 'slider', xAxisIndex: 0, bottom: SLIDER_BOTTOM, height: SLIDER_HEIGHT,
      startValue: 0, endValue: Math.min(39, count - 1), filterMode: 'none' },
    { type: 'inside', xAxisIndex: 0, filterMode: 'none' },
  ];
}

function relativeStackAxis(values) {
  const maximum = values[0]?.reduce((max, _, index) =>
    Math.max(max, values.reduce((sum, series) => sum + series[index], 0)), 0) || 0;
  // Treat upstream rounding within 0.001 percentage points as the nominal
  // 100% boundary. Keep materially higher input totals visible at their value.
  return maximum <= 100.001 ? { max: 100, interval: 20 } : { max: maximum, splitNumber: 5 };
}

export function buildPhylumOption(data, view, { accessible = true, showLegend = true, showLabels = false,
  heatTransform = 'raw', sort = 'sample', selectedPhylum = '', fontSize = 11, palette } = {}) {
  const items = data.items || [], series = data.series || [];
  const samples = shownSamples(data, sort, selectedPhylum);
  const relative = data.semantics?.abundanceScale === 'relative_abundance';
  const scale = relative ? 100 : 1;
  const unit = relative ? '%' : '源丰度';
  const number = value => Number(value) * scale;
  const base = { animation: false, title: { text: PHYLUM_VIEWS.find(item => item.key === view)?.name, subtext: `${samples.length} 个样本 · ${items.length} 个显示门类 · ${relative ? '相对丰度 %，不重新闭合' : '输入单位未声明，保留源值'}`,
    left: 'center', top: 12, padding: 0, itemGap: 8, textStyle: { fontSize: 15, lineHeight: 20 },
    subtextStyle: { fontSize: 12, lineHeight: 18 } },
    tooltip: { confine: true, trigger: 'item' },
    legend: { show: false },
    grid: { top: 104, left: 90, right: 45, bottom: 100, outerBoundsMode: 'none' },
    toolbox: { feature: { restore: {}, saveAsImage: {} } },
    xAxis: { type: 'category', axisLabel: { fontSize, rotate: 45 } },
    yAxis: { type: 'value', min: 0, name: relative ? '相对丰度（%）' : '源丰度', nameGap: 20, axisLabel: { formatter: precise, fontSize } },
  };
  if (view === 'stacked' || view === 'samples') {
    const columns = view === 'samples' ? samples.map(row => `${row.sample} · ${row.group}`) : series.map(row => `${row.label} (n=${data.semantics?.groupCounts?.[row.group] ?? samples.length})`);
    const names = phylumCategoryNames(data);
    const colors = extendCategoricalPalette(palette?.colors || defaultCategoryPalette(accessible).colors, names.length);
    const colorMap = new Map(names.map((feature, index) => [feature, colors[index]]));
    const values = items.map(item => view === 'samples' ? samples.map(row => number(row.values[item.feature])) : series.map(row => number(item.values[row.key])));
    const axes = view === 'samples' ? sampleAxes(fontSize, false) : null;
    return { ...base,
      grid: axes ? { ...base.grid, left: axes.left, bottom: axes.bottom } : base.grid,
      xAxis: { ...base.xAxis, data: columns, ...(axes && { axisLabel: axes.axisLabel }) },
      yAxis: { ...base.yAxis, ...(relative && relativeStackAxis(values)) },
      aria: { decal: { show: accessible } },
      legend: { show: showLegend, type: 'plain', data: items.map(item => item.feature),
        top: 78, left: 15, right: 15, padding: 0, itemWidth: 25, itemHeight: 14, itemGap: 8,
        textStyle: { fontFamily: 'sans-serif', fontSize, lineHeight: fontSize + 4 } },
      dataZoom: view === 'samples' ? sampleZoom(columns.length) : [],
      series: items.map((item, index) => ({ name: item.feature, type: 'bar', stack: 'composition',
        itemStyle: { color: colorMap.get(item.feature) },
        label: { show: showLabels, fontSize, formatter: params => precise(params.value) }, labelLayout: { hideOverlap: true },
        data: values[index],
        tooltip: { formatter: params => `${escapeTooltipText(params.name)}<br/>${escapeTooltipText(item.feature)}：${precise(params.value)}${unit}` },
      })) };
  }
  if (view === 'heatmap') {
    const rawValues = samples.flatMap(sample => items.map(item => number(sample.values[item.feature])));
    const max = rawValues.reduce((max, value) => Math.max(max, value), 0);
    const axes = sampleAxes(fontSize, true);
    return numericHeatmapOption({ ...base, grid: { ...base.grid, left: axes.left, bottom: axes.bottom },
      xAxis: { ...base.xAxis, axisLabel: axes.axisLabel, data: samples.map(row => `${row.sample} · ${row.group}`) },
      yAxis: { type: 'category', data: items.map(item => item.feature), inverse: true, axisLabel: { fontSize, width: 170, overflow: 'truncate' } },
      aria: { decal: { show: false } },
      visualMap: { dimension: 2, min: 0, max: (heatTransform === 'log' ? Math.log10(1 + max) : max) || 1, calculable: true, left: axes.left, top: 62,
        text: [heatTransform === 'log' ? `log10(1 + 丰度${unit})` : `丰度${unit}`, '0'], inRange: { color: palette?.colors || HEAT_PALETTES[0].colors } },
      dataZoom: sampleZoom(samples.length),
      series: [{ type: 'heatmap', encode: { x: 0, y: 1, value: 2 }, data: samples.flatMap((sample, x) => items.map((item, y) => {
        const raw = number(sample.values[item.feature]); return [x, y, heatTransform === 'log' ? Math.log10(1 + raw) : raw, raw];
      })), label: { show: showLabels, fontSize, formatter: params => precise(params.value[3]) }, labelLayout: { hideOverlap: true },
        tooltip: { formatter: params => `${escapeTooltipText(samples[params.value[0]]?.sample)} · ${escapeTooltipText(samples[params.value[0]]?.group)}<br/>${escapeTooltipText(items[params.value[1]]?.feature)}：${precise(params.value[3])}${unit}` } }],
    });
  }
  if (view === 'difference') {
    const directionColors = palette?.value !== 'default' ? palette?.colors : null;
    return { ...base, grid: { ...base.grid, left: 190, bottom: 76 },
      xAxis: { type: 'value', name: relative ? 'AD − NC（百分点 pp）' : 'AD − NC（源丰度差）',
        nameLocation: 'middle', nameGap: fontSize + 22, axisLabel: { formatter: precise, fontSize, hideOverlap: true } },
      yAxis: { type: 'category', inverse: true, data: items.map(item => item.feature), axisLabel: { fontSize, width: 170, overflow: 'truncate' } },
      series: [{ type: 'scatter', symbolSize: 12, data: items.map(item => [number(item.values.AD - item.values.NC), item.feature]),
        itemStyle: { color: directionColors ? params => params.value[0] === 0 ? '#64748b' : directionColors[params.value[0] > 0 ? 1 : 0] : DIFFERENCE_BLUE },
        label: { show: showLabels, fontSize, formatter: params => precise(params.value[0]) }, labelLayout: { hideOverlap: true },
        markLine: { symbol: 'none', label: { show: false }, data: [{ xAxis: 0 }] },
        tooltip: { formatter: params => `${escapeTooltipText(params.value[1])}<br/>AD − NC：${precise(params.value[0])}${relative ? ' pp' : ' 源丰度差'}<br/>仅描述差值，不代表统计显著性` } }],
    };
  }
  return base;
}
