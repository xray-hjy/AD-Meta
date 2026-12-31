import { pathwayHeight } from '../../../shared/charts/viewport/plotHeight';
import { WorkspaceSlot } from '../../../shared/charts/frame/WorkspaceSlots';
import { pathwaySelection, pathwayGroupSummary, pathwayCsv } from './pathwayResearch';
import FunctionExploration from '../exploration/FunctionExploration';
import { ditingSourceDownloadUrl, getDitingPathways } from '../api/diting';
import { useCallback, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { rankedDisplayOptions } from '../../../analysis/session/selection/rankedDisplay';
import AnalysisTopNControl from '../../../analysis/session/selection/AnalysisTopNControl';
import { HeatmapChart } from 'echarts/charts';
import { TitleComponent, VisualMapComponent } from 'echarts/components';
import ChartStyleToolbar from '../../../shared/charts/appearance/ChartStyleToolbar';
import ChartDataDownloads from '../../../shared/charts/export/ChartDataDownloads';
import ChartSupplement from '../../../shared/charts/frame/ChartSupplement';
import useChartStylePreferences from '../../../shared/charts/appearance/useChartStylePreferences';
import { useChartFrameToolbarTarget } from '../../../shared/charts/frame/ChartFrameActionsContext';
import { AD_NC_PALETTE_FIELD, EXTENDED_AD_NC_PALETTES, adNcGroupColors, resolveAdNcPalette } from '../../../shared/charts/palettes/adNcPalettes';
import { echarts } from '../../../shared/charts/echarts/EChartBase';
import { exportEChart } from '../../../shared/charts/export/chartExport';
import { downloadBlob } from '../../../shared/lib/download';
import ResearchChartSurface from '../../../shared/charts/surfaces/ResearchChartSurface';
import { NumericHeatmapSurface } from '../../../shared/charts/heatmap/HeatmapSurface';
import DitingPathwayFacetDialog from './DitingPathwayFacetDialog';
import { PathwayChartTypeControl, PathwayGroupControl, PathwaySampleControl, PathwayTransformControl } from './DitingPathwayDisplayControls';
import { buildPathwayOption, HEAT_PALETTES, PATHWAY_ABUNDANCE_PALETTES, PATHWAY_VIEWS, pathwayFacetBounds, pathwayFacetHeight, prepareHeatmap } from './ditingPathwayOptions';
import { distributionStatus, formatPathwayValue as fmt, formatProbability as prob } from './ditingPathwayMath';
import ProjectionLoadingState from '../../../analysis/session/projections/ProjectionLoadingState';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import EmptyState from '../../../shared/ui/feedback/EmptyState';
import ResultDisclosure from '../../../shared/data-display/ResultDisclosure';
import ResultAction from '../../../shared/data-display/ResultAction';
import ClientDataTable from '../../../shared/data-display/ClientDataTable';
import { DatasetSemanticsNotice } from '../../../analysis/datasets/DatasetDescription';
import './diting-pathways.css';

echarts.use([HeatmapChart, VisualMapComponent, TitleComponent]);
const EMPTY = [], PAGE_SIZE = 6;
const PATHWAY_RANK_CONTROL = { defaultValue: 15, presets: [10, 15, 20, 30, 50, 100, 200, 500],
  summaryText: '按当前搜索和排序选取，应用后替换共享通路对象池。' };
const VIEW_KEYS = { overview: 'pathwayOverview', effects: 'pathwayEffects', distribution: 'pathwayDistribution' };
const DEFAULT_STYLE = {
  palette: EXTENDED_AD_NC_PALETTES[0].value,
  heatPalette: HEAT_PALETTES[0].value, heatAbundancePalette: PATHWAY_ABUNDANCE_PALETTES[0].value,
  heatScale: 'z', clustering: 'both', trees: true, sampleLabels: false, cellBorders: false,
  pointSize: '6', opacity: '0.65', fontSize: '11', grid: true, hover: true, labels: false,
  legend: true, outline: true, reference: true, smoothing: '1', fullNames: false, transposed: false,
};
const choice = (key, label, options, more = true) => ({ key, label, more, options: options.map(([value, text]) => ({ value, label: text })) });
const captions = {
  coverage: '每个点代表一个指标；横轴为全队列非零样本比例，纵轴为 log10(平均丰度 + 1)，颜色为 Cliff’s δ。全零指标在原点合并标记，点击查看列表。',
  dumbbell: '连接两组平均丰度位置；对数坐标先计算各组原值均值，再进行 log10(x + 1) 变换。均值差距不等同于显著差异。',
  forest: '点为 Cliff’s δ，横线为组内重采样 95% 百分位区间（不是全表同时区间，不能代替 BH q）；正值表示 AD 倾向较高。实心点表示全表 BH q < 0.05，空心点表示未达到该阈值。',
  significance: '横轴为 Cliff’s δ，纵轴为 −log10(BH q)；参考横线为 q = 0.05。灰色点未达到全表校正阈值，描边保留效应方向。',
  heatmap: '分组色条标记 AD / NC。聚类采用所选显示值的欧氏距离与平均连接法；样本在 AD、NC 组内分别聚类。恒定指标保留在排列末端，不参加指标聚类。',
  raincloud: '半密度、四分位箱线与全部样本点；密度在零边界进行反射修正。样本点可点击定位，密度形状随平滑设置变化。',
  violin: '对称密度轮廓、中央四分位箱线和全部样本点。点采用蜂群排布；密集零值可能局部重叠，ECDF 可直接核对零值比例。',
  swarm: '箱线须位于 1.5×IQR 范围内；全部样本以确定性的蜂群排布显示。极多相同值超出可用宽度时可能局部重叠，悬浮或定位可查看原值。',
  ecdf: '阶梯高度表示丰度小于等于横轴数值的样本比例；相同值合并为同一次跳跃，零值保留，不进行平滑。',
  ridge: '各通路共用同一丰度横轴；每组轮廓按自身峰值缩放，形状用于比较分布，不代表组样本量或通路之间的总量关系。',
};

function styleFields(view, values) {
  const heat = view === 'heatmap', density = ['violin', 'raincloud', 'ridge'].includes(view), scatter = !['heatmap', 'ridge', 'ecdf'].includes(view);
  const z = values.heatScale === 'z';
  return [
    ...(heat ? [{ key: z ? 'heatPalette' : 'heatAbundancePalette', label: '色带', type: 'palette',
      options: z ? HEAT_PALETTES : PATHWAY_ABUNDANCE_PALETTES,
      description: z ? '发散色带以 Z 分数零为中心。' : '连续色带从左到右对应低丰度到高丰度。' }] : []),
    { ...AD_NC_PALETTE_FIELD, label: heat ? '分组配色' : '配色', options: EXTENDED_AD_NC_PALETTES,
      description: heat ? '色块从左到右对应样本注释条中的 AD、NC。'
        : ['coverage', 'forest', 'significance'].includes(view) ? '左色表示 AD 倾向较高，右色表示 NC 倾向较高。' : AD_NC_PALETTE_FIELD.description },
    { key: 'hover', label: '悬浮', type: 'switch' },
    ...(!['ridge', 'heatmap', 'ecdf'].includes(view) ? [{ key: 'labels', label: ['coverage', 'significance'].includes(view) ? '指标标注' : ['raincloud', 'violin', 'swarm'].includes(view) ? '定位样本标注' : '数值标注', type: 'switch', more: true }] : []),
    ...(scatter ? [choice('pointSize', '点大小', [['4', '小'], ['6', '中'], ['9', '大']]), choice('opacity', '点透明度', [['0.35', '35%'], ['0.65', '65%'], ['1', '100%']]),
      ...(['forest', 'significance'].includes(view) ? [] : [{ key: 'outline', label: '点描边', type: 'switch', more: true }])] : []),
    ...(['forest', 'significance'].includes(view) ? [{ key: 'reference', label: '参考线', type: 'switch' }] : []),
    ...(density ? [choice('smoothing', '密度平滑', [['0.6', '较细'], ['1', '推荐'], ['1.6', '较平滑']], false)] : []),
    ...(heat ? [choice('heatScale', '热图数值', [['z', 'log 后通路 Z'], ['log', 'log10(x + 1)']], false),
      { key: 'transposed', label: '横纵轴互换', type: 'toggle' },
      choice('clustering', '聚类', [['both', '指标＋组内样本'], ['rows', '仅指标'], ['samples', '仅组内样本'], ['none', '不聚类']], false),
      { key: 'trees', label: '指标树枝', type: 'switch', more: true, disabled: ['none', 'samples'].includes(values.clustering) }, { key: 'sampleLabels', label: '样本标签', type: 'switch', more: true }] : []),
    ...(['forest', 'dumbbell', 'ridge', 'heatmap'].includes(view) ? [{ key: 'fullNames', label: '完整名称', type: 'switch', more: true }] : []),
    heat ? { key: 'cellBorders', label: '格子边界', type: 'switch', more: true } : { key: 'grid', label: '网格', type: 'switch', more: true },
    ...(['dumbbell', 'ridge', 'raincloud', 'violin', 'swarm', 'ecdf'].includes(view) ? [{ key: 'legend', label: '图例', type: 'switch', more: true }] : []),
    choice('fontSize', '文字大小', [['10', '小'], ['11', '中'], ['13', '大']]),
  ];
}

export default function DitingPathwayChart({ slug, revision, mode = 'overview' }) {
  const [params, setParams] = useSearchParams(), target = useChartFrameToolbarTarget();
  const [brushIds, setBrushIds] = useState(EMPTY), [tableOpen, setTableOpen] = useState(false), [exportStatus, setExportStatus] = useState(''), [functionOpen, setFunctionOpen] = useState(null);
  const [controlsTarget, setControlsTarget] = useState(null);
  const [locationOpen, setLocationOpen] = useState(false);
  const [poolOpen, setPoolOpen] = useState(false);
  const locationId = useId();
  const [facetDetail, setFacetDetail] = useState(null);
  const preferences = useChartStylePreferences(`diting-pathway-${mode}`);
  const view = PATHWAY_VIEWS[mode].some(([key]) => key === params.get(VIEW_KEYS[mode])) ? params.get(VIEW_KEYS[mode]) : (mode === 'distribution' ? 'swarm' : PATHWAY_VIEWS[mode][0][0]);
  const viewName = PATHWAY_VIEWS[mode].find(([key]) => key === view)[1];
  const search = params.get('pathwayQuery') || '', sort = params.get('pathwaySort') || 'mean';
  const group = ['AD', 'NC'].includes(params.get('pathwayGroup')) ? params.get('pathwayGroup') : 'all';
  const transform = params.get('pathwayTransform') === 'raw' ? 'raw' : 'log', highlighted = params.get('pathwaySample') || '';
  const limitParam = params.get('pathwayLimit');
  const allMatches = limitParam === 'all';
  const groupPalette = resolveAdNcPalette(preferences.values.palette, EXTENDED_AD_NC_PALETTES);
  const style = useMemo(() => ({ ...DEFAULT_STYLE, ...preferences.values, palette: groupPalette.value }), [preferences.values, groupPalette]);
  const colors = useMemo(() => adNcGroupColors(groupPalette), [groupPalette]);
  const update = useCallback(updates => setParams(current => { const next = new URLSearchParams(window.location.search || current);
    Object.entries(updates).forEach(([key, value]) => { if (value == null || value === '') next.delete(key); else next.set(key, String(value)); });
    return next; }, { replace: true }), [setParams]);
  const query = useQuery({ queryKey: ['diting-pathways', slug, revision], queryFn: ({ signal }) => getDitingPathways(slug, revision, signal),
    enabled: Boolean(slug && revision), staleTime: Infinity, retry: false });
  const payload = query.data, all = payload?.items || EMPTY;
  const ready = !query.error && all.length > 0;
  const samples = useMemo(() => (payload?.samples || []).map((sample, index) => ({ ...sample, index })), [payload]);
  const ranked = useMemo(() => [...all].sort((a, b) => (
    sort === 'effect' ? Math.abs(b.effect) - Math.abs(a.effect)
      : sort === 'q' ? a.qValue - b.qValue || Math.abs(b.effect) - Math.abs(a.effect) : b.mean - a.mean
  ) || a.id.localeCompare(b.id)), [all, sort]);
  const ranks = useMemo(() => new Map(ranked.map((item, index) => [item.id, index + 1])), [ranked]);
  const needle = search.toLowerCase();
  const filtered = useMemo(() => needle ? ranked.filter(item =>
    `${item.name} ${item.id}`.toLowerCase().includes(needle)) : ranked, [ranked, needle]);
  const rankOptions = rankedDisplayOptions(filtered.length);
  const limit = Math.min(rankOptions.max, Math.max(1, Number.parseInt(limitParam, 10) || 15));
  // Searching candidates only updates the list. Keep the chart and clustering
  // memoized until the actual pool, focus or page changes.
  const pool = params.get('pathways'), focus = params.get('pathway'), poolPage = params.get('pathwayPage');
  const { selected: selectedItems, focused: selected, page, pages: pageCount } = useMemo(
    () => pathwaySelection(all, pool, focus, poolPage, PAGE_SIZE), [all, pool, focus, poolPage]);
  const selectedIds = useMemo(() => new Set(selectedItems.map(item => item.id)), [selectedItems]);
  const universe = mode !== 'distribution' && params.get('pathwayUniverse') === 'all';
  const sortedPool = useMemo(() => [...selectedItems].sort((a, b) => ranks.get(a.id) - ranks.get(b.id)), [selectedItems, ranks]);
  const items = useMemo(() => mode === 'distribution' ? selectedItems.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE) : universe ? all : sortedPool,
    [mode, selectedItems, page, universe, all, sortedPool]);
  const heatSamples = useMemo(() => samples.filter(sample => group === 'all' || sample.group === group), [samples, group]);
  const heatmapModel = useMemo(() => view === 'heatmap' ? prepareHeatmap(items, heatSamples, style.clustering, style.heatScale) : null, [view, items, heatSamples, style.clustering, style.heatScale]);
  const facet = mode === 'distribution' && view !== 'ridge' && items.length > 1;
  const chartHeight = facet ? pathwayFacetHeight(items.length, 1200) : 620;
  const getFacets = useCallback(({ width, height }) => items.map((item, index) => ({
    id: item.id, label: item.name, item, bounds: pathwayFacetBounds(index, items.length, width, height),
  })), [items]);
  const openFacet = ({ item }, trigger, legendSelected) =>
    setFacetDetail({ item, trigger, revision, view, samples, style, group, transform, highlighted, legendSelected });
  const model = useMemo(() => ({ view, items, samples, style, colors, group: mode === 'effects' || view === 'coverage' ? 'all' : group, transform, highlighted, heatmapModel }),
    [view, items, samples, style, colors, mode, group, transform, highlighted, heatmapModel]);
  const option = useMemo(() => buildPathwayOption({ ...model, height: chartHeight }), [model, chartHeight]);
  const world = useMemo(() => ({ width: view === 'heatmap' ? Math.max(600, (style.transposed ? items.length : heatSamples.length) * 16) : 900,
    height: view === 'heatmap' ? Math.max(360, (style.transposed ? heatSamples.length : items.length) * 27) : ['forest', 'dumbbell'].includes(view) ? Math.max(400, items.length * 32) : view === 'ridge' ? Math.max(400, items.length * 90) : 500 }), [view, heatSamples.length, items.length, style.transposed]);
  const setPool = (ids, extra = {}) => update({ pathways: ids.join(',') || 'none', pathway: ids.includes(selected?.id) ? selected.id : ids[0] || null, pathwayPage: 0, pathwayUniverse: 'pool', ...extra });
  const toggleSelection = item => {
    const ids = new Set(selectedIds);
    if (ids.has(item.id)) ids.delete(item.id);
    else ids.add(item.id);
    setPool([...ids]);
  };
  const focusItem = id => {
    const ids = selectedItems.map(item => item.id); if (!ids.includes(id)) ids.push(id);
    update({ pathways: ids.join(','), pathway: id, pathwayPage: Math.floor(ids.indexOf(id)/PAGE_SIZE) });
  };
  const onSelect = data => {
    if (data?.sampleId && mode === 'distribution') { update({ pathwaySample: data.sampleId, ...(data.pathwayId ? {pathway:data.pathwayId} : {}) }); return; }
    if (data?.pathwayIds) { setBrushIds(data.pathwayIds); setTableOpen(true); return; }
    if (data?.pathwayId) focusItem(data.pathwayId);
  };
  const onBrush = ids => { setBrushIds(ids); if (ids.length) setTableOpen(true); };
  const exportSpec = useMemo(() => ({ fileName: `diting-${view}-${revision?.slice(0, 8)}-page${page + 1}`,
    suggestedSize: { width: view === 'heatmap' ? Math.max(1600, (style.transposed ? items.length : heatSamples.length) * 9 + 580) : 1600,
      height: ['forest', 'dumbbell', 'heatmap'].includes(view) ? Math.max(700, (view === 'heatmap' && style.transposed ? heatSamples.length : items.length) * 36 + 150) : Math.max(700, chartHeight) },
    displayHeight: width => pathwayFacetHeight(items.length, width),
    displayOption: size => buildPathwayOption({ ...model, ...size }),
    buildOption: ({ width, height }) => {
      const built = buildPathwayOption({ ...model, style: { ...style, fullNames: true }, width, height: height - 45 });
      const title = built.title || [{ text: `DiTing · ${viewName}`, left: 60, top: 6, textStyle: { fontSize: 16 } }];
      const heatmapLayout = view === 'heatmap' ? { grid: { ...built.grid, top: built.grid.top + 32 },
        visualMap: { ...built.visualMap, left: built.grid.left, top: built.visualMap.top + 32 } } : {};
      return { ...built, ...heatmapLayout, title, graphic: [{ type: 'text', left: 30, bottom: 8, style: { fill: '#637487', fontSize: 11,
        text: `DiTing 上游标准化丰度 · 显示 ${view==='heatmap'?`log 后 ${style.heatScale} / ${style.clustering}`:transform} · 可见组 ${model.group} · AD n=${samples.filter(s => s.group === 'AD').length} / NC n=${samples.filter(s => s.group === 'NC').length} · 全表 BH ${all.length} 项 · 版本 ${revision?.slice(0, 8)}${facet || view === 'ridge' ? ` · 已选 ${selectedItems.length} 项，第 ${page + 1}/${pageCount} 页` : ''}` } }] };
    } }), [view, revision, page, model, viewName, samples, all.length, facet, selectedItems.length, pageCount, heatSamples.length, items.length, chartHeight, style, transform]);
  const tableItems = brushIds.length ? filtered.filter(item => brushIds.includes(item.id)) : filtered;
  const save = (name, content, type) => downloadBlob(new Blob([content], { type }), name);
  const downloadResults = (selection = all, label = 'all') => {
    const columns = ['ID','Pathway','AD_n','AD_detected','AD_rate','AD_mean','AD_median','AD_Q1','AD_Q3','NC_n','NC_detected','NC_rate','NC_mean','NC_median','NC_Q1','NC_Q3','Cliffs_delta','CI_low','CI_high','p','BH_q','revision','BH_family','scope','unit','method'];
    const rows = selection.map(item => [item.id,item.name,...['AD','NC'].flatMap(g => { const v=pathwayGroupSummary(item,samples,g); return [v.n,v.detected,v.detected/v.n,v.mean,v.median,v.q1,v.q3]; }),item.effect,...item.ci,item.pValue,item.qValue,revision,all.length,'full paired revision cohort','upstream normalized abundance; not percent',payload.statistics.method]);
    save(`diting-statistics-${label}-${revision.slice(0,8)}.csv`,pathwayCsv([columns,...rows]),'text/csv;charset=utf-8');
  };
  const displayValue = (item,index) => view === 'heatmap' ? heatmapModel.values[heatmapModel.items.findIndex(row=>row.id===item.id)][index] : transform==='log'?Math.log10(item.values[index]+1):item.values[index];
  const displayTransform = view==='heatmap' ? `log10(x+1); ${style.heatScale==='z'?'full-cohort pathway Z, ddof=0, unclipped download':'no Z'}` : transform;
  const downloadVisible = () => save(`diting-visible-samples-${revision.slice(0,8)}.csv`,pathwayCsv([
    ['ID','Pathway','Sample','Group','RawValue','DisplayValue','Transform','Revision','StatisticsScope'],
    ...items.flatMap(item=>samples.flatMap((sample,index)=> (model.group === 'all' || sample.group === model.group) ? [[item.id,item.name,sample.id,sample.group,item.values[index],displayValue(item,index),displayTransform,revision,'full paired revision cohort; BH all pathways']] : []))]),'text/csv;charset=utf-8');
  const exportRecord = () => save('diting-analysis-record.json',JSON.stringify({ revision, source: payload.preprocessing, samples: payload.samples, statistics: payload.statistics,
    selectedIds: selectedItems.map(item=>item.id), focusedId:selected?.id, currentIds:items.map(item=>item.id), page:page+1, mode,view,universe,visibleGroup:model.group,transform,displayTransform,style,search,sort,
    cohortScope:'fixed full paired revision cohort',installedDitingVersion:'unknown',heatmapReference:'full cohort log transform and per-pathway standardization; within-group sample clustering' },null,2),'application/json');
  const exportSelected = async () => {
    setExportStatus('正在导出已选通路…');
    const width = 1800, height = view === 'ridge' ? Math.max(700, selectedItems.length * 100 + 160) : Math.max(700, Math.ceil(selectedItems.length / 2) * 380);
    const ok = await exportEChart({ getWidth: () => width, getHeight: () => height, getOption: () => option }, { format: 'svg', fileName: `diting-${view}-selected${selectedItems.length}-${revision.slice(0, 8)}`,
      minWidth: width, maxWidth: width, minHeight: height, maxHeight: height, prepareOption: () => ({ ...buildPathwayOption({ ...model, style: { ...style, fullNames: true }, items: selectedItems, width, height: height - 40 }), tooltip: { show: false },
        graphic: [{ type: 'text', left: 30, bottom: 10, style: { fill: '#637487', fontSize: 11, text: `DiTing 标准化丰度 · 已选 ${selectedItems.length} 项完整分面 · 可见组 ${model.group} / ${transform} · 独立轴（山脊共用轴） · 全队列全表 BH ${all.length} 项 · 版本 ${revision.slice(0, 8)}` } }] }) });
    setExportStatus(ok ? '已选通路完整分面已导出' : '导出失败，请重试');
  };
  const tools = <div className="diting-workspace-tools chart-frame__action-strip chart-frame__action-strip--fill" role="group" aria-label="通路图形与数据工具">
    <ChartStyleToolbar label="图形样式" fields={styleFields(view, style)} values={style} onChange={preferences.update} onReset={preferences.reset} />
    {ready && <ChartDataDownloads label="下载通路数据" actions={[
      { label: '导出当前已选通路统计', onClick: () => downloadResults(selectedItems, 'selected') },
      { label: '导出当前所见样本原值', onClick: downloadVisible },
      { label: '导出全部通路统计', onClick: () => downloadResults() },
      { label: '导出通路分析说明 JSON', onClick: exportRecord },
      { label: '下载通路原表', href: ditingSourceDownloadUrl(slug, revision, 'pathways') },
      { label: '下载 KO 原表', href: ditingSourceDownloadUrl(slug, revision, 'ko') },
    ]} description="样本原值按当前可见范围下载。通路统计使用完整队列，BH 校正覆盖全部指标。" />}
  </div>;
  const adCount = samples.filter(sample => sample.group === 'AD').length;
  const zeroCount = all.filter(item => item.values.every(value => value === 0)).length;
  const significantCount = all.filter(item => item.qValue < .05).length;
  const groupControl = mode !== 'effects' && view !== 'coverage';
  const distributionNotes = mode === 'distribution' ? items.flatMap(item => {
    const note = distributionStatus({ ...item, values: heatSamples.map(sample => item.values[sample.index]) });
    return note ? [{ id: item.id, name: item.name, note }] : [];
  }) : [];
  const highlightedSample = samples.find(sample => sample.id === highlighted);
  const openEvidence = () => {
    update({ functionKind: 'pathway', functionObject: selected.name, functionScope: JSON.stringify({ mode: 'cohort', groups: [], sampleCodes: [] }) });
    setFunctionOpen(selected.id);
  };

  let chartBody;
  if (query.isPending) chartBody = <ProjectionLoadingState message="正在读取通路展示数据…" />;
  else if (query.error) chartBody = <ErrorState message={query.error.message} onRetry={query.refetch} />;
  else if (!all.length) chartBody = <EmptyState message="当前版本没有可展示的通路。" />;
  else if (!items.length) chartBody = <EmptyState message="通路对象池为空，请从候选列表加入通路。" />;
  else if (controlsTarget) {
    const chart = <ResearchChartSurface key={`${slug}:${revision}:${view}:${items.map(item => item.id).join(',')}`} option={option} world={world}
      label={`DiTing ${viewName}`} resetKey={`${view}:${items.map(item => item.id).join(',')}:${group}:${transform}:${style.clustering}:${style.transposed}`}
      viewportHeight={pathwayHeight(view, view === 'heatmap' && style.transposed ? heatSamples.length : items.length)}
      getFacets={facet ? getFacets : undefined} onExpandFacet={openFacet} height={chartHeight} controlsTarget={controlsTarget}
      onSelect={onSelect} onBrush={['coverage', 'significance', 'forest', 'dumbbell'].includes(view) ? onBrush : undefined} exportSpec={exportSpec} />;
    chartBody = view === 'heatmap' ? <NumericHeatmapSurface grid={style.cellBorders}>{chart}</NumericHeatmapSurface> : chart;
  }

  return <div className="diting-workspace chart-plain">
    {target ? createPortal(tools, target) : tools}
    <section className="diting-research-context" aria-label="通路研究范围与对象状态">
      <div className="diting-scope-line">
        <strong>固定分析队列</strong>
        {ready && <span>{samples.length} 个样本 <span className="diting-context-detail">AD {adCount} · NC {samples.length - adCount}</span></span>}
        <span>当前可见组 <b>{model.group === 'all' ? 'AD / NC' : model.group}</b></span>
        {ready && <span className="diting-context-detail">统计使用完整队列，BH 校正覆盖全部 {all.length} 项</span>}
        <DatasetSemanticsNotice abundanceScale="normalized_abundance" normalization="DiTing 上游原值" />
      </div>
      {ready && <div className="diting-scope-line diting-scope-line--results">
        <span>功能指标 <b>{all.length}</b> <span className="diting-context-detail">全零 {zeroCount} 项</span></span>
        <span>当前图 <b>{items.length} 项</b> <span className="diting-context-detail">{universe ? '全部指标' : '共享对象池'}</span></span>
        <span>候选匹配 <b>{filtered.length} 项</b></span>
        <span>对象池已选 <b>{selectedItems.length} 项</b></span>
        <span>BH q &lt; 0.05 <b>{significantCount} 项</b></span>
      </div>}
    </section>

    <WorkspaceSlot name="filters"><div className="diting-setup">
      <section className="diting-panel diting-panel--location" aria-label="通路定位与对象池">
        <button type="button" className="diting-location-toggle" aria-expanded={locationOpen} aria-controls={locationId}
          onClick={() => setLocationOpen(value => !value)}>
          通路定位与对象池
          <span>{search ? `匹配 ${filtered.length} 项 · ` : ''}{locationOpen ? '收起' : '展开'}</span>
        </button>
        <div id={locationId} className="diting-location-controls">
          <div className="diting-location-fields">
            <label className="diting-field diting-search">搜索通路
              <input type="search" value={search} placeholder="英文原名、指标 ID 或基因文本" aria-label="搜索通路候选"
                onChange={event => update({ pathwayQuery: event.target.value })} />
            </label>
            <label className="diting-field">聚焦通路
              <StyledSelect value={selected?.id || ''} disabled={!selectedItems.length} onChange={event => focusItem(event.target.value)}
                aria-label="选择研究通路" title={selected?.name}>
                <option value="" disabled>{query.isPending ? '正在读取通路' : ready ? '对象池为空' : '暂无可选通路'}</option>
                {selectedItems.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </StyledSelect>
            </label>
          </div>
          <div className="diting-pool-controls">
            <label className="diting-field">候选排序
              <StyledSelect value={sort} onChange={event => update({ pathwaySort: event.target.value })} aria-label="通路排序">
                <option value="mean">平均丰度</option><option value="effect">效应量绝对值</option><option value="q">FDR q 值</option>
              </StyledSelect>
            </label>
            <AnalysisTopNControl control={PATHWAY_RANK_CONTROL} value={limit} featureLabel="通路" label="快捷选取通路"
              rankedMode={allMatches ? 'all' : 'top'} availableCount={filtered.length} loading={query.isFetching}
              disabled={!ready || !filtered.length} onChange={(next, mode) => {
                const all = mode === 'all';
                setPool(filtered.slice(0, all ? filtered.length : next).map(item => item.id), { pathwayLimit: all ? 'all' : next });
              }} />
          </div>
          <details className="diting-selection" inert={!ready} onToggle={event => setPoolOpen(event.currentTarget.open)}>
            <summary>共享通路对象池 {ready && <span>已选 {selectedItems.length} 项</span>}</summary>
            <div className="diting-selection-actions">
              <button type="button" className="analysis-button" disabled={!filtered.length}
                onClick={() => setPool([...new Set([...selectedItems.map(item => item.id), ...filtered.map(item => item.id)])])}>加入全部候选</button>
              <button type="button" className="analysis-button" disabled={!selected} onClick={() => setPool([selected.id])}>仅当前通路（替换对象池）</button>
              <button type="button" className="analysis-button" disabled={!selectedItems.length} onClick={() => setPool([])}>清空对象池</button>
            </div>
            {poolOpen && <div className="diting-selection-list">{filtered.map(item => <label key={item.id}>
              <input type="checkbox" aria-label={`选择 ${item.name}`} checked={selectedIds.has(item.id)}
                onChange={() => toggleSelection(item)} /><span>{item.name}</span>
              <span className="ranked-result-badge" title="当前排序的全局排名">Top {ranks.get(item.id)}</span>
            </label>)}</div>}
          </details>
        </div>
        {ready && !filtered.length && <div className="diting-search-status" role="status">
          <span>{items.length ? '无匹配候选，图形仍展示已选对象。' : '无匹配候选。'}</span>
          <button type="button" className="diting-row-link" onClick={() => update({ pathwayQuery: null })}>清空搜索</button>
        </div>}
      </section>

      <section className="diting-panel diting-panel--display" aria-label="图形操作与显示设置">
        <div className="diting-display-options">
          <PathwayChartTypeControl views={PATHWAY_VIEWS[mode]} value={view} onChange={key => {
            setBrushIds(EMPTY);
            update({ [VIEW_KEYS[mode]]: key });
          }} />
          {mode !== 'distribution' && <div className="diting-control-row">
            <span>展示范围</span>
            <SegmentedControl compact role="group" aria-label="通路展示范围">
              <button type="button" aria-pressed={!universe} aria-label="返回对象池视图"
                onClick={() => update({ pathwayUniverse: 'pool' })}>共享对象池</button>
              <button type="button" aria-pressed={universe} aria-label="单独查看全部指标概览"
                onClick={() => update({ pathwayUniverse: 'all' })}>全部指标</button>
            </SegmentedControl>
          </div>}
          {groupControl && <PathwayGroupControl value={group} onChange={value => update({ pathwayGroup: value, pathwaySample: '' })} />}
          {(mode === 'distribution' || view === 'dumbbell') && <PathwayTransformControl value={transform}
            label={view === 'dumbbell' ? '组均值坐标变换' : undefined} onChange={value => update({ pathwayTransform: value })} />}
          {mode === 'distribution' && view !== 'ridge' && <PathwaySampleControl value={highlighted} samples={heatSamples} disabled={!ready}
            onChange={value => update({ pathwaySample: value })} />}
        </div>
      </section>
    </div></WorkspaceSlot>

    <section className="diting-plot" aria-label="通路图表">
      <div className="diting-plot__header chart-toolbar-line">
        <h3>{viewName}</h3>
        {mode === 'distribution' && <div className="diting-plot-actions">
          {pageCount > 1 && <nav className="diting-pagination" aria-label="通路分面分页">
            <button type="button" className="analysis-button" disabled={page === 0}
              onClick={() => update({ pathwayPage: page - 1, pathway: selectedItems[(page - 1) * PAGE_SIZE].id })}>上一页</button>
            <span>第 {page + 1}/{pageCount} 页</span>
            <button type="button" className="analysis-button" disabled={page + 1 === pageCount}
              onClick={() => update({ pathwayPage: page + 1, pathway: selectedItems[(page + 1) * PAGE_SIZE].id })}>下一页</button>
          </nav>}
          {selectedItems.length > 1 && <button type="button" className="analysis-button"
            onClick={exportSelected}>导出全部已选通路 SVG</button>}
        </div>}
        <div ref={setControlsTarget} className="diting-canvas-controls chart-frame__action-strip" />
        {brushIds.length > 0 && <div className="diting-plot-actions" role="group" aria-label="框选通路结果">
          <span role="status">框选定位 {brushIds.length} 项</span>
          <button type="button" className="analysis-button"
            onClick={() => setPool([...new Set([...selectedItems.map(item => item.id), ...brushIds])])}>将框选项加入对象池</button>
        </div>}
      </div>
      {distributionNotes.length === 1 && <p className="diting-data-note">{distributionNotes[0].name}：{distributionNotes[0].note}</p>}
      {distributionNotes.length > 1 && <ResultAction kind="info" title={`${distributionNotes.length} 项分布提示`}>
        <ul>{distributionNotes.map(({ id, name, note }) => <li key={id}>{name}：{note}</li>)}</ul>
      </ResultAction>}
      {exportStatus && <p className="diting-data-note" role="status">{exportStatus}</p>}
      {chartBody}
    </section>

    {ready && selected && <section className="diting-focused-summary" aria-label="聚焦通路统计摘要">
      <div className="diting-focus-heading">
        <div><span>聚焦通路</span><h3>{selected.name}</h3></div>
        <button type="button" className="analysis-button" onClick={openEvidence}>查看聚焦通路相关 KO 与原值证据</button>
      </div>
      <div className="diting-focus-statistics">
        <span>p 值 <b>{prob(selected.pValue)}</b></span>
        <span>BH q 值 <b>{prob(selected.qValue)}</b></span>
        <span>Cliff’s δ <b>{selected.effect.toFixed(4)}</b></span>
        <span className="diting-context-detail">全队列统计 · BH 校正 {all.length} 项 · 未调整协变量</span>
      </div>
      <div className="diting-focus-groups">{['AD', 'NC'].map(groupKey => {
        const values = pathwayGroupSummary(selected, samples, groupKey);
        return <div key={groupKey}>
          <strong>{groupKey} 组 <span>{values.n} 个样本</span></strong>
          <dl>
            <div><dt>检出</dt><dd>{values.detected}/{values.n}（{(values.detected / values.n * 100).toFixed(2)}%）</dd></div>
            <div><dt>均值</dt><dd>{fmt(values.mean)}</dd></div>
            <div><dt>中位数</dt><dd>{fmt(values.median)}</dd></div>
            <div><dt>四分位</dt><dd>{fmt(values.q1)}–{fmt(values.q3)}</dd></div>
          </dl>
        </div>;
      })}</div>
      {highlightedSample && <p className="diting-data-note">
        定位样本 {highlightedSample.id} · {highlightedSample.group} · 原值 {fmt(selected.values[highlightedSample.index])}
      </p>}
    </section>}
    {ready && <ChartSupplement>
      <ResultAction kind="info" title="读图说明">
        <p>{captions[view]}{view === 'heatmap' && (style.heatScale === 'z'
          ? ' 数值先 log10(x + 1)，再按通路计算全队列 Z，颜色截断 ±3。转置保留标准化方向。组内聚类用于查看组内模式，组间分离需经独立检验。'
          : ' 颜色为 log10(x + 1)，以单项上游丰度为输入。')}</p>
        {mode === 'distribution' && <p>每页最多 {PAGE_SIZE} 项。单项分面使用独立丰度轴，山脊图共用丰度轴。</p>}
      </ResultAction>
      <ResultAction title="完整通路结果" summary={`${tableItems.length} 项 · ${brushIds.length ? '框选定位' : '与搜索和排序同步'}`} open={tableOpen} onOpenChange={setTableOpen}>
        {tableOpen && <ClientDataTable rows={tableItems} ariaLabel="DiTing 完整通路统计" renderRow={item => <tr key={item.id}><td><button className="diting-row-link" type="button" onClick={() => { setTableOpen(false); focusItem(item.id); }}>{item.name}</button></td><td>{fmt(item.groups.AD.mean)}</td><td>{fmt(item.groups.NC.mean)}</td><td>{item.effect.toFixed(3)}</td><td>{item.ci.map(v => v.toFixed(3)).join(' ～ ')}</td><td>{prob(item.pValue)}</td><td>{prob(item.qValue)}</td></tr>}><thead><tr>{['通路 / 功能指标', 'AD 平均丰度', 'NC 平均丰度', 'Cliff’s δ', '95% CI', 'p 值', 'BH q 值'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead></ClientDataTable>}
      </ResultAction>
      <ResultDisclosure title="KO 与通路证据联动" summary="固定全队列" open={Boolean(selected && functionOpen === selected.id)}
        onToggle={event => setFunctionOpen(event.currentTarget.open ? selected?.id || null : null)}>
        {selected && functionOpen === selected.id && <FunctionExploration slug={slug} revision={revision} pathwayId={selected.name} fixedCohort />}
      </ResultDisclosure>
      <ResultAction kind="info" title="数据与计算说明" summary="丰度 · 统计方法 · 数据版本">
        <div className="diting-method">
          <section>
            <h4>丰度与检出</h4>
            <p>DiTing 提供 {all.length} 项生物地球化学通路及功能指标，保留上游标准化丰度原值。指标可能共享基因，不能相加解释为总丰度百分比。</p>
            <p>以数值 &gt; 0 定义检出。低检出（含全零，非零样本比例低于 10%）{all.filter(item => item.values.filter(value => value > 0).length / samples.length < .1).length} 项，全部样本检出 {all.filter(item => item.values.every(value => value > 0)).length} 项。非零丰度仅表示指标检出，通路完整性与活性需要独立验证。</p>
            <a href="https://github.com/xuechunxu/DiTing" target="_blank" rel="noreferrer">功能范围与来源</a>
          </section>
          <section>
            <h4>组间统计</h4>
            <p>双侧 Mann–Whitney U 检验处理并列秩。Cliff’s δ 表示随机取一个 AD 与一个 NC 样本时丰度高低的概率差。95% 区间用组内 1,000 次 bootstrap（固定种子 20261016）。BH 校正覆盖全部 {all.length} 项，最小 BH q 为 {prob(Math.min(...all.map(item => item.qValue)))}。</p>
            <p>区间按通路分别估计，是否跨零不能代替 BH q 判断。搜索、选择、框选、分页、变换和平滑只影响展示。当前模型未调整年龄和性别等协变量。与 AD 的关系需结合研究问题解释。</p>
          </section>
          <section>
            <h4>分布图</h4>
            <p>小提琴、雨云和山脊使用零边界反射高斯核密度，带宽为稳健经验规则乘以所选平滑系数。轮廓按组峰值缩放。恒定值不绘制密度，ECDF 保留零值和并列值。</p>
          </section>
          <section>
            <h4>数据版本</h4>
            <p>原表保留 {payload.preprocessing.standardKoCount.toLocaleString()} 个标准 KO 和 {payload.preprocessing.additionalFunctionalGenes.length} 个附加功能基因标识。DiTing 安装版本未注明。</p>
            <dl><dt>通路 SHA256</dt><dd><code>{payload.preprocessing.pathwaySha256}</code></dd><dt>数据修订</dt><dd><code>{revision}</code></dd></dl>
          </section>
        </div>
      </ResultAction>
    </ChartSupplement>}
    {facetDetail && <DitingPathwayFacetDialog snapshot={facetDetail} defaultStyle={DEFAULT_STYLE}
      getStyleFields={styleFields} onClose={() => setFacetDetail(null)} />}
  </div>;
}
