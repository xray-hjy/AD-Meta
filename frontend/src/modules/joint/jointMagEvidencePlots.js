import { escapeTooltipText } from '../../shared/lib/tooltipHtml';
import { formatMagQuality } from './jointMagCarriers';

export const MAG_TIER_COLORS = ['#cbd5e1', '#3c9a95', '#166c75', '#a87223', '#68579c', '#b15758', '#4e70a8'];
const tierColor = count => MAG_TIER_COLORS[count === 0 ? 0 : 1 + (count - 1) % (MAG_TIER_COLORS.length - 1)];
const amount = new Intl.NumberFormat('zh-CN');
const share = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });
const phylumOf = row => row.taxonomy?.phylum?.trim() || '门级未登记';

function annotationTiers(items) {
  const byCount = new Map();
  for (const row of items) {
    if (!byCount.has(row.geneCount)) byCount.set(row.geneCount, []);
    byCount.get(row.geneCount).push(row);
  }
  return [...byCount].sort(([a], [b]) => a - b);
}

export function magPhylumComposition(catalog, carriers) {
  const catalogById = new Map(catalog.items.map(row => [row.magId, row]));
  const carrierById = new Map(carriers.items.map(row => [row.magId, row]));
  if (catalogById.size !== catalog.total || catalog.total !== catalog.items.length
    || (carriers.testFamily != null && catalog.total !== carriers.testFamily)
    || carrierById.size !== carriers.total || carriers.items.some(row => !catalogById.has(row.magId))) {
    throw new Error('代表 MAG 目录与注释结果不一致，请重试。');
  }
  const groups = new Map();
  const items = catalog.items.map(row => {
    const carrier = carrierById.get(row.magId);
    const geneCount = carrier?.geneCount ?? 0;
    const phylum = phylumOf(row);
    if (!groups.has(phylum)) groups.set(phylum, { phylum, total: 0, annotated: 0, counts: new Map() });
    const group = groups.get(phylum);
    group.total++;
    if (geneCount > 0) group.annotated++;
    group.counts.set(geneCount, (group.counts.get(geneCount) ?? 0) + 1);
    return { ...row, ...carrier, phylum, geneCount,
      taxonomyName: carrier?.taxonomyName || row.taxonomy?.species || row.taxonomy?.genus || (row.taxonomy?.phylum ? phylum : null),
      completenessPercent: carrier?.completenessPercent ?? row.quality?.completenessPercent,
      contaminationPercent: carrier?.contaminationPercent ?? row.quality?.contaminationPercent };
  });
  const rows = [...groups.values()].sort((a, b) => b.total - a.total || a.phylum.localeCompare(b.phylum));
  const tiers = [...new Set(items.map(row => row.geneCount))].sort((a, b) => a - b);
  return { rows, tiers, items };
}

const common = { animation: false, textStyle: { color: '#475569' }, tooltip: { trigger: 'item', confine: true } };
const gridLines = { lineStyle: { color: '#e4ebf3', type: 'dashed' } };
const statusLabel = count => `${amount.format(count)} 条`;

function magPoint(row, value, selectedId) {
  return { id: row.magId, name: row.magId, value, row,
    ...(row.magId === selectedId ? { symbolSize: 12, itemStyle: { opacity: 1, borderColor: '#233349', borderWidth: 1.5 } } : {}) };
}

function magTooltip({ data }) {
  const row = data.row;
  return [row.magId, row.taxonomyName || 'GTDB 分类未登记', `注释基因数 ${row.geneCount}`,
    `完整度 ${formatMagQuality(row.completenessPercent)} · 污染度 ${formatMagQuality(row.contaminationPercent)}`]
    .map(escapeTooltipText).join('<br>');
}

export function magUnitPlot(items, selectedId) {
  const columns = 34;
  const labels = new Map();
  let start = 0;
  const series = annotationTiers(items).reverse().map(([count, group]) => {
    const lines = Math.ceil(group.length / columns);
    const offset = start;
    labels.set(offset + Math.floor((lines - 1) / 2), `${statusLabel(count)} · ${amount.format(group.length)} 个`);
    start += lines + 1;
    return { name: statusLabel(count), type: 'scatter', symbolSize: 7, cursor: 'pointer',
      itemStyle: { color: tierColor(count), opacity: .88 },
      data: group.map((row, index) => magPoint(row, [index % columns, offset + Math.floor(index / columns)], selectedId)) };
  });
  const height = Math.max(220, start * 19 + 24);
  return { height, option: { ...common, grid: { left: 106, right: 16, top: 15, bottom: 12 },
    tooltip: { ...common.tooltip, formatter: magTooltip },
    xAxis: { type: 'value', min: -.7, max: columns - .3, show: false },
    yAxis: { type: 'value', inverse: true, min: -1, max: start, interval: 1, axisLabel: { formatter: y => labels.get(y) || '' },
      axisTick: { show: false }, splitLine: { show: false } },
    series } };
}

export function magPhylumPlot({ rows, tiers }) {
  const summary = new Map(rows.map(row => [row.phylum, row]));
  const height = Math.max(230, rows.length * 31 + 77);
  const option = { ...common, grid: { left: 134, right: 62, top: 42, bottom: 42 },
    media: [{ query: { maxWidth: 480 }, option: {
      grid: { left: 88, right: 53 },
      xAxis: { interval: .5, nameTextStyle: { fontSize: 10 } },
      yAxis: { axisLabel: { width: 76, fontSize: 10 } },
    } }],
    legend: { top: 2, left: 12, right: 12, type: 'scroll', selectedMode: false },
    tooltip: { ...common.tooltip, formatter: ({ name }) => {
      const row = summary.get(name);
      return [escapeTooltipText(row.phylum), `有注释 ${row.annotated} / ${row.total}（${share.format(row.annotated / row.total)}）`,
        ...tiers.map(k => `${statusLabel(k)} · ${row.counts.get(k) ?? 0} 个`)].join('<br>');
    } },
    xAxis: { type: 'value', min: 0, max: 1, interval: .25, name: '占该门代表 MAG 的比例', nameLocation: 'middle', nameGap: 26,
      axisLabel: { formatter: share.format }, splitLine: gridLines },
    yAxis: { type: 'category', inverse: true, data: rows.map(row => row.phylum), axisTick: { show: false },
      axisLabel: { width: 120, overflow: 'truncate', interval: 0 } },
    series: tiers.map((count, index) => ({ name: statusLabel(count), type: 'bar', stack: 'phylum', cursor: 'pointer',
      barMaxWidth: 18, itemStyle: { color: tierColor(count) },
      label: index === tiers.length - 1 ? { show: true, position: 'right', color: '#475569', fontSize: 11,
        formatter: ({ dataIndex }) => `${rows[dataIndex].annotated}/${rows[dataIndex].total}` } : undefined,
      data: rows.map(row => ({ name: row.phylum, geneCount: count, value: (row.counts.get(count) ?? 0) / row.total })) })),
  };
  return { height, option };
}

export function magQualityPlot(items, selectedId) {
  const observed = items.filter(row => Number.isFinite(row.completenessPercent) && Number.isFinite(row.contaminationPercent));
  const tiers = annotationTiers(observed);
  const shapes = ['circle', 'rect', 'diamond', 'triangle'];
  const min = Math.max(0, Math.floor((Math.min(...observed.map(row => row.completenessPercent)) - 2) / 5) * 5);
  const option = { ...common, grid: { left: 57, right: 29, top: 43, bottom: 48 },
    legend: { top: 4, left: 14, right: 14, type: 'scroll' },
    tooltip: { ...common.tooltip, formatter: magTooltip },
    xAxis: { type: 'value', min: Math.min(95, min), max: 100.5, name: '完整度（%）', nameLocation: 'middle', nameGap: 28, splitLine: gridLines,
      axisLabel: { formatter: value => value > 100 ? '' : String(value) } },
    yAxis: { type: 'value', min: 0, name: '污染度（%）', nameLocation: 'middle', nameGap: 36, splitLine: gridLines },
    series: tiers.map(([count, rows], index) => ({ name: `${statusLabel(count)} · ${amount.format(rows.length)} 个`, type: 'scatter',
      symbol: shapes[index % shapes.length], symbolSize: index > 1 ? 10 : 7, cursor: 'pointer', z: 3 + index,
      itemStyle: { color: tierColor(count), opacity: .7, borderColor: '#fff', borderWidth: .5 },
      data: rows.map(row => magPoint(row, [row.completenessPercent, row.contaminationPercent], selectedId)) })),
  };
  return { height: 410, option, observedCount: observed.length };
}
