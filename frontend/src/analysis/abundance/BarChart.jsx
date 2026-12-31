import { useMemo, useState } from 'react';
import ZoomableGroupedBarChart from '../../shared/charts/bars/ZoomableGroupedBarChart';
import AnalysisTopNControl from '../session/selection/AnalysisTopNControl';
import { RANKED_DISPLAY_MAX, RANKED_PAGE_SIZE, rankedDisplayOptions } from '../session/selection/rankedDisplay';
import PaginationControls from '../../shared/data-display/PaginationControls';
import { escapeTooltipText } from '../../shared/lib/tooltipHtml';
import { GROUP_COLORS } from '../../shared/charts/palettes/groupPalette';
import AbundanceView from './SpeciesAbundanceView';

const DEFAULT_TOP_N = 20;
const LEGACY_RANKED_CONTROL = { min: 1, max: RANKED_DISPLAY_MAX, defaultValue: DEFAULT_TOP_N };
const formatNumber = value => value == null || !Number.isFinite(value) ? '未提供'
  : value !== 0 && Math.abs(value) < 0.000001 ? value.toExponential(3)
    : value.toLocaleString('zh-CN', { maximumFractionDigits: 6 });
const compactNumber = value => Math.abs(value) >= 1e9 ? `${(value / 1e9).toFixed(1)}B`
  : Math.abs(value) >= 1e6 ? `${(value / 1e6).toFixed(1)}M`
    : Math.abs(value) >= 1e3 ? `${(value / 1e3).toFixed(1)}K` : formatNumber(value);
function abbreviateFeatureName(label) {
  const text = String(label || 'Unknown');
  if (/^K\d{5}/.test(text)) return text;
  const parts = text.replace(/\s+/g, '_').split('_').filter(Boolean);
  return parts.length >= 2 ? `${parts[0][0]}. ${parts.slice(1).join('_')}` : text;
}
function taxonomyHtml(fullName) {
  return String(fullName).split('|').map(part => escapeTooltipText(part.replace(/^([a-z])__/, (_, level) => `${level}: `))).join('<br/>');
}

export default function BarChart({ data, featureLabel = '物种', abundanceScale, researchObjects, workspaceKind, poolActions }) {
  const isProjection = Array.isArray(data?.items) && Array.isArray(data?.series);
  const relative = (data?.dataSemantics?.abundanceScale || abundanceScale) === 'relative_abundance';
  const legacyCount = Array.isArray(data) ? data.length : 0;
  const [ranking, setRanking] = useState({ limit: DEFAULT_TOP_N, mode: 'top', page: 1 });
  const topN = Math.min(ranking.limit, rankedDisplayOptions(legacyCount).max);
  const selectedCount = ranking.mode === 'all' ? legacyCount : topN;
  const pageCount = Math.max(1, Math.ceil(selectedCount / RANKED_PAGE_SIZE));
  const page = Math.min(ranking.page, pageCount);
  const start = (page - 1) * RANKED_PAGE_SIZE;
  const end = Math.min(start + RANKED_PAGE_SIZE, selectedCount);
  const model = useMemo(() => {
    const source = isProjection ? data.items : Array.isArray(data) ? data.slice(start, end) : [];
    const series = isProjection ? data.series.map(series => ({ ...series, color: series.color || '#2563eb' }))
      : [{ key: 'AD', label: 'AD 均值', color: GROUP_COLORS.AD }, { key: 'NC', label: 'NC 均值', color: GROUP_COLORS.NC }];
    const items = source.map(item => ({ ...item, id: item.featureId ?? (item.feature || item.species), label: item.feature || item.species,
      fullName: item.fullName || item.feature || item.species,
      values: Object.fromEntries(series.map(series => [series.key, isProjection ? item.values?.[series.key]?.mean ?? null
        : (series.key === 'AD' ? item.adMean : item.ncMean) ?? null]).map(([key, value]) => [key, value == null ? null : value * (relative ? 100 : 1)])) }));
    return { title: `${featureLabel}丰度对比`, featureLabel, items, series,
      axisName: `${isProjection && data.scope?.mode === 'sample' ? '样本' : '平均'}${relative ? '相对丰度（%）' : '丰度'}`,
      formatValue: value => `${formatNumber(value)}${relative && value != null ? '%' : ''}`, formatAxis: compactNumber, abbreviateLabel: abbreviateFeatureName,
      tooltipAppearance: 'light',
      tooltipFormatter: params => {
        const entry = Array.isArray(params) ? params[0] : params;
        const item = items[entry?.dataIndex];
        if (!item) return '';
        const value = item.values[series[entry.seriesIndex]?.key];
        return `<b>${escapeTooltipText(item.label)}</b><br/>${item.fullName !== item.label ? `${taxonomyHtml(item.fullName)}<br/>` : ''}${escapeTooltipText(entry.seriesName)}: ${formatNumber(value)}${relative && value != null ? '%' : ''}`;
      } };
  }, [data, isProjection, start, end, featureLabel, relative]);
  if (!model.items.length || !model.series.length) return <div className="placeholder">
    <p>{researchObjects?.mode === 'explicit' ? `当前自选${featureLabel}暂无可展示丰度数据` : `暂无${featureLabel}丰度数据`}</p>
  </div>;
  if (workspaceKind && isProjection) return <AbundanceView taxonomy={workspaceKind === 'taxonomy'} model={model} relative={relative}
    projection={data.projection} scope={data.scope} poolActions={poolActions} />;
  return <div className="chart-plain">
    {!isProjection && <div className="chart-toolbar chart-toolbar--bar">
      <AnalysisTopNControl control={LEGACY_RANKED_CONTROL} label="展示数量" featureLabel={featureLabel}
        value={topN} availableCount={legacyCount} rankedMode={ranking.mode}
        onChange={(limit, mode) => setRanking({ limit, mode, page: 1 })} />
      <p className="chart-toolbar__summary">{pageCount > 1 ? `第 ${start + 1}–${end} 项 · 共 ${selectedCount} 项`
        : ranking.mode === 'all' ? `全部匹配 · ${legacyCount} 个${featureLabel}` : `前 ${topN} 个${featureLabel} · 全量 ${legacyCount}`}</p>
      {pageCount > 1 && <PaginationControls page={page} pageCount={pageCount} ariaLabel="排名结果分页"
        onPageChange={next => setRanking(current => ({ ...current, page: next }))} />}
    </div>}
    <ZoomableGroupedBarChart model={model}
      barStyleConfig={{ key: featureLabel === 'KO' ? 'function-abundance' : 'species-abundance', defaultTransposed: true, ...(relative ? { suffix: '%' } : {}) }}
      exportConfig={{ title: '导出图像', fileName: `${featureLabel}-abundance-comparison`, format: 'svg' }} />
  </div>;
}
