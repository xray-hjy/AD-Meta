import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  getMagDistribution,
  getMagFeatures,
  getMagQuality,
  getMagRobustness,
  getMagSelectedFeatures,
  getMagSamples,
  getMagTaxonomy,
  magDownloadUrl,
  magRobustnessDownloadUrl,
} from '../api/mag';
import ChartFrame from '../../../shared/charts/frame/ChartFrame';
import ChartContextBar from '../../../shared/charts/frame/ChartContextBar';
import ChartDataDownloads from '../../../shared/charts/export/ChartDataDownloads';
import ProjectionDisclosure from '../../../analysis/session/projections/ProjectionDisclosure';
import ProjectionLoadingState from '../../../analysis/session/projections/ProjectionLoadingState';
import SelectionWorkspace from '../../../shared/data-display/SelectionWorkspace';
import ResearchObjectSelector from '../../../analysis/session/selection/ResearchObjectSelector';
import { RANKED_PAGE_SIZE } from '../../../analysis/session/selection/rankedDisplay';
import { addFeatureToPool, editFeaturePool, getFeaturePool, EMPTY_FEATURES } from '../../../analysis/session/selection/useFeatureSelection';
import DataTableViewport, { QUERY_TABLE_PAGE_SIZE } from '../../../shared/data-display/DataTableViewport';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import CollapsibleResultSection from '../../../shared/charts/frame/CollapsibleResultSection';
import ResultDisclosure from '../../../shared/data-display/ResultDisclosure';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import LoadingState from '../../../shared/ui/feedback/LoadingState';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import { formatMagNumber, distributionRange, downloadDistributionCsv } from '../abundance/magDistributionView';
import MagFeatureTable, { MAG_COLUMNS } from '../abundance/MagFeatureTable';
import MagCatalogExplorer from '../abundance/MagCatalogExplorer';
import MagSearchInput, { MagEntityPicker } from '../abundance/MagSearchInput';
import { getMagComparisonSelection } from '../abundance/magComparisonSelection';
import { fullCohortLabel } from '../abundance/magRobustnessLabels';
import MagAnalysisAudit from '../provenance/MagAnalysisAudit';
import MagHeatmapWorkspace from '../heatmap/MagHeatmapWorkspace';
import MagFunctionPlan from '../annotation/MagFunctionPlan';
import MagSampleScopeForm from '../scope/MagSampleScopeForm';
import { MagCandidateBrowser, MagChartControls, MagChartExportMenu, MagColumnSettings, MagDistributionRangeControl, MagListSort, MagRankedCountControl } from '../charts/MagToolbar';
import { MAG_RESULT_TITLES, MAG_VIEWS, RESEARCH_VIEWS, SAMPLE_SCOPED_VIEWS } from './magViews';
import MagWorkspaceLoading from './MagWorkspaceLoading';

const MagChart = lazy(() => import('../charts/MagCharts'));
const MagLineageView = lazy(() => import('../lineage/MagLineageView'));
const MagSourceResults = lazy(() => import('./MagSourceResults'));
const number = formatMagNumber;
const TAXONOMY_RANKS = [
  ['domain', '域'], ['phylum', '门'], ['class', '纲'], ['order', '目'],
  ['family', '科'], ['genus', '属'], ['species', '种'],
];

function DownloadIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3v11m0 0 4-4m-4 4-4-4M4 16v5h16v-5" /></svg>;
}

function SampleTable({ items, distribution = false, selectedSample }) {
  return <DataTableViewport ariaLabel="MAG 样本数据" className={distribution ? 'mag-sample-table' : ''} resizable>
    <thead><tr>{['样本 ID', 'disease', '年龄', '性别', 'HPC_Batch', ...(distribution ? ['丰度 %'] : ['映射 %', '未映射 %', '超过阈值的 MAG 数'])].map(v => <th scope="col" key={v}>{v}</th>)}</tr></thead>
    <tbody>{items.map(s => <tr key={s.sampleId} data-sample-id={s.sampleId} tabIndex={-1} className={selectedSample === s.sampleId ? 'mag-sample-selected' : undefined}>
      <td>{s.sampleId}</td><td>{s.disease}</td><td>{s.age}</td><td>{s.gender}</td><td>{s.batch}</td>
      {distribution ? <td>{number(s.abundancePercent)}</td> : <><td>{number(s.mappedPercent)}</td><td>{number(s.unmappedPercent)}</td><td>{s.aboveThresholdMagCount}</td></>}
    </tr>)}</tbody>
  </DataTableViewport>;
}

function DistributionSummary({ data }) {
  const row = data.feature;
  return <section className="mag-distribution-summary" aria-label="所选 MAG 证据摘要">
    <div className="mag-stat-grid">
      <span><strong>{number(row.adMeanPercent)} / {number(row.ncMeanPercent)}%</strong> AD / NC 均值</span>
      <span><strong>{number(row.adMedianPercent)} / {number(row.ncMedianPercent)}%</strong> AD / NC 中位数</span>
      <span><strong>{number(row.adAboveThresholdPercent)} / {number(row.ncAboveThresholdPercent)}%</strong> AD / NC 丰度 &gt; {data.provenance.filters.abundanceThresholdPercent}% 的样本比例</span>
      <span><strong>{number(row.rankBiserial)}</strong> 秩效应量（正值：AD 较高）</span>
      <span><strong>{number(row.qValue)}</strong> BH-FDR q · 检验族 {data.provenance.testedFeatureCount} 个 MAG</span>
      <span><strong>{number(row.completenessPercent)}% / {number(row.contaminationPercent)}%</strong> 完整度 / 污染率</span>
    </div>
  </section>;
}

const magPoolItem = (magId, taxonomy) => ({ featureId: magId, shortName: magId, fullName: taxonomy ? `${taxonomy} · ${magId}` : magId });

export default function MagWorkspaceResults({ overview, scope, view, setView, selectedMag, setSelectedMag, onDetail,
  heatmapCandidate, onHeatmapCandidate, onScopeChange, showAdjusted, setShowAdjusted, research }) {
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [draftQuery, setDraftQuery] = useState('');
  const [sortBy, setSortBy] = useState('meanPercent');
  const [direction, setDirection] = useState('desc');
  const [chartSortBy, setChartSortBy] = useState('meanPercent');
  const [topN, setTopN] = useState(20);
  const [taxonomyTopN, setTaxonomyTopN] = useState(20);
  const [rankPage, setRankPage] = useState(null);
  const [heatmapRankTarget, setHeatmapRankTarget] = useState(null);
  const [comparisonZoomToolbarTarget, setComparisonZoomToolbarTarget] = useState(null);
  const [taxonomyRank, setTaxonomyRank] = useState('phylum');
  const [taxonSelection, setTaxonSelection] = useState(null);
  const [brushSelection, setBrushSelection] = useState([]);
  const [distributionFocus, setDistributionFocus] = useState(false);
  const [selectedSample, setSelectedSample] = useState('');
  const [poolSearch, setPoolSearch] = useState('');
  const [heatmapPool, setHeatmapPool] = useState({ ids: null, sequence: 0 });
  const [plottedHeatmapIds, setPlottedHeatmapIds] = useState(EMPTY_FEATURES);
  const sampleSection = useRef(null);
  const [format, setFormat] = useState('svg');
  const [size, setSize] = useState('standard');
  const columnStorageKey = `admeta:mag:columns:${overview.provenance.dataFingerprint}`;
  const [visibleColumns, setVisibleColumns] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(columnStorageKey));
      if (Array.isArray(saved)) return ['magId', ...MAG_COLUMNS.map(column => column.key).filter(key => key !== 'magId' && saved.includes(key))];
    } catch { /* Use all columns when preferences are unavailable. */ }
    return MAG_COLUMNS.map(column => column.key);
  });
  useEffect(() => {
    try { localStorage.setItem(columnStorageKey, JSON.stringify(visibleColumns)); }
    catch { /* Column controls remain usable without browser storage. */ }
  }, [columnStorageKey, visibleColumns]);
  const params = { ...scope, revision: overview.provenance.dataFingerprint };
  const staticParams = { revision: overview.provenance.dataFingerprint };
  const featureParams = { ...params, query, sortBy, direction, limit: QUERY_TABLE_PAGE_SIZE, offset: (page - 1) * QUERY_TABLE_PAGE_SIZE };
  const featuresEnabled = view === 'features' || view === 'distribution';
  const features = useQuery({ queryKey: ['mag', 'features', featureParams], queryFn: ({ signal }) => getMagFeatures(featureParams, { signal }), enabled: featuresEnabled, placeholderData: previous => previous });
  const robustness = useQuery({ queryKey: ['mag', 'robustness', staticParams.revision],
    queryFn: ({ signal }) => getMagRobustness(staticParams, { signal }), enabled: featuresEnabled && showAdjusted, staleTime: 60_000 });
  const cohortResult = showAdjusted && robustness.data?.release === staticParams.revision ? robustness.data : null;
  const adjustedSummary = cohortResult?.status === 'ready' && cohortResult.summary?.release === staticParams.revision ? cohortResult.summary : null;
  const adjustedByMag = useMemo(() => adjustedSummary ? new Map(cohortResult.items.map(row => [row.magId, row])) : null, [adjustedSummary, cohortResult]);
  const rankKey = JSON.stringify(view === 'taxonomy' ? [view, staticParams, taxonomyRank, taxonomyTopN] : [view, params, query, chartSortBy, topN]);
  const rankingPage = rankPage?.key === rankKey ? rankPage.page : 1;
  const chartOffset = (rankingPage - 1) * RANKED_PAGE_SIZE;
  const chartParams = { ...params, query, sortBy: chartSortBy, direction: 'desc', limit: topN, offset: chartOffset };
  const rankedComparison = useQuery({ queryKey: ['mag', 'comparison', chartParams],
    queryFn: ({ signal }) => getMagComparisonSelection(chartParams, { signal }),
    enabled: view === 'features', placeholderData: previous => previous });
  const manualMode = research.request.mode === 'explicit';
  const manualIds = research.request.featureIds;
  const savedIds = research.applied.items.filter(item => item.included !== false).map(item => item.featureId);
  const firstDistributionMag = savedIds[0] || features.data?.items[0]?.magId || '';
  const manualComparison = useQuery({ queryKey: ['mag', 'comparison', params, manualIds],
    queryFn: ({ signal }) => getMagSelectedFeatures(params, manualIds, { signal }),
    enabled: view === 'features' && research.ready && manualMode, placeholderData: previous => previous });
  const comparison = manualMode ? manualComparison : rankedComparison;
  useEffect(() => {
    if (view === 'distribution' && !selectedMag && firstDistributionMag) setSelectedMag(firstDistributionMag);
  }, [view, selectedMag, firstDistributionMag, setSelectedMag]);
  const magId = selectedMag || firstDistributionMag;
  const selectSample = sampleId => {
    setSelectedSample(sampleId);
    const section = sampleSection.current;
    section?.querySelector('button[aria-expanded="false"]')?.click();
    requestAnimationFrame(() => {
      const row = [...(section?.querySelectorAll('[data-sample-id]') || [])].find(element => element.dataset.sampleId === sampleId);
      row?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); row?.focus({ preventScroll: true });
    });
  };
  const distribution = useQuery({ queryKey: ['mag', 'distribution', params, magId], queryFn: ({ signal }) => getMagDistribution(magId, params, { signal }), enabled: view === 'distribution' && Boolean(magId) });
  const mapping = useQuery({ queryKey: ['mag', 'samples', params], queryFn: ({ signal }) => getMagSamples(params, { signal }), enabled: view === 'mapping' });
  const taxonomyParams = { ...staticParams, rank: taxonomyRank, topN: taxonomyTopN, chartOffset, chartLimit: RANKED_PAGE_SIZE };
  const taxonomy = useQuery({ queryKey: ['mag', 'taxonomy', taxonomyParams],
    queryFn: ({ signal }) => getMagTaxonomy(taxonomyParams, { signal }), enabled: view === 'taxonomy', placeholderData: previous => previous });
  const quality = useQuery({ queryKey: ['mag', 'quality', staticParams.revision], queryFn: ({ signal }) => getMagQuality(staticParams, { signal }), enabled: view === 'quality' });
  const active = { features: comparison, distribution, taxonomy, quality, mapping }[view];
  const data = active?.data || (view === 'features' && manualMode ? rankedComparison.data : null);
  const chartIsManual = view === 'features' && manualMode && Boolean(manualComparison.data);
  const plottedItems = view === 'heatmap' ? plottedHeatmapIds.map(id => magPoolItem(id))
    : view === 'features' ? (data?.items || []).map(row => magPoolItem(row.magId, row.taxonomyName))
      : data?.feature ? [magPoolItem(data.feature.magId, data.feature.taxonomyName)] : EMPTY_FEATURES;
  const matchedCount = rankedComparison.data?.total ?? 0;
  const selectedRankedCount = topN === 0 ? matchedCount : Math.min(topN, matchedCount);
  const chartRanks = useMemo(() => {
    if (manualMode || view !== 'features') return null;
    return Object.fromEntries((rankedComparison.data?.rankedIds ?? []).map((id, index) => [id, index + 1]));
  }, [manualMode, view, rankedComparison.data?.rankedIds]);
  const pagedRanking = view === 'features' && !manualMode && (topN === 0 || selectedRankedCount > RANKED_PAGE_SIZE);
  const rankedItems = manualMode || pagedRanking ? EMPTY_FEATURES : plottedItems;
  const pool = getFeaturePool(research.value, rankedItems);
  const poolIds = new Set(pool.map(item => item.featureId));
  const useRankedForHeatmap = view === 'features' && !manualMode;
  const heatmapTransferIds = useRankedForHeatmap ? plottedItems.map(item => item.featureId) : savedIds;
  const comparisonCountProps = { topN, manual: manualMode, matchedCount, loading: rankedComparison.isFetching,
    onTopNChange: value => { setTopN(value); setRankPage(null); research.applyRanked(); } };
  const addResearchMag = (id, taxonomy) => {
    if (poolIds.has(id)) return;
    research.update(current => editFeaturePool(current, rankedItems,
      selection => addFeatureToPool(selection, magPoolItem(id, taxonomy))));
  };
  const openDistribution = id => {
    setSelectedMag(id);
    setDistributionFocus(false);
    setSelectedSample('');
    setView('distribution');
  };
  const openHeatmap = ids => {
    onHeatmapCandidate('');
    setHeatmapPool(previous => ({ ids, sequence: previous.sequence + 1 }));
    setView('heatmap');
  };
  const applyResearch = () => {
    const ids = pool.filter(item => item.included !== false).map(item => item.featureId);
    research.apply();
    if (view === 'heatmap') openHeatmap(ids);
    if (view === 'distribution' && !ids.includes(magId)) openDistribution(ids[0]);
  };
  const clearHeatmapTransfer = useCallback(() => {
    setHeatmapPool(previous => previous.ids ? { ...previous, ids: null } : previous);
  }, []);
  const workspace = chart => RESEARCH_VIEWS.has(view) ? <SelectionWorkspace
    initiallyCollapsed={window.innerWidth < 1380} editing={research.isDirty}
    summary={<><span>对象池 {pool.length} 个 MAG</span><span>{view === 'features' && !chartIsManual ? '按丰度排名' : `当前图表 ${plottedItems.length} 个 MAG`}</span></>}
    controls={<div className="mag-research-selection">
      <label>查找代表 MAG<MagSearchInput revision={params.revision} value={poolSearch} onChange={setPoolSearch} taxa={false}
        label="查找代表 MAG" onSelect={id => { addResearchMag(id); setPoolSearch(''); }} placeholder="输入 MAG ID 或 GTDB 分类名称" /></label>
      <div className="mag-research-selection__actions">
        {view === 'distribution' && savedIds.length > 0 && <label>池内 MAG <StyledSelect aria-label="池内 MAG" value={savedIds.includes(magId) ? magId : ''}
          onChange={event => openDistribution(event.target.value)}><option value="" disabled>选择已应用 MAG</option>
          {savedIds.map(id => <option key={id} value={id}>{id}</option>)}</StyledSelect></label>}
        <button type="button" className="analysis-button" disabled={!heatmapTransferIds.length} onClick={() => openHeatmap(heatmapTransferIds)}>
          {useRankedForHeatmap ? (pagedRanking ? '用当前排名批次绘制热图' : '用当前排名结果绘制热图') : '用已应用对象绘制热图'}</button>
      </div>
      <ResearchObjectSelector value={research.value} onChange={research.update} onApply={applyResearch} onReset={research.reset}
        plottedItems={plottedItems} pool={pool} rankedItems={rankedItems} featureLabel="MAG" showRankedControls={false} pagedRanking={pagedRanking}
        rankingControl={view === 'features' ? <MagRankedCountControl {...comparisonCountProps} ariaLabel="对象面板 Top N MAG" />
          : view === 'heatmap' ? <div ref={setHeatmapRankTarget} /> : null}
        ranks={chartRanks}
        isDirty={research.isDirty} dirtyCount={research.dirtyCount} applying={view === 'features' && manualMode && manualComparison.isFetching}
        refreshError={view === 'features' && manualMode ? manualComparison.error?.message : null} />
    </div>}>
    {chart}
  </SelectionWorkspace> : chart;
  if (view === 'heatmap') return workspace(<MagHeatmapWorkspace key={heatmapCandidate || heatmapPool.sequence} params={params} overview={overview}
    initialMagId={heatmapCandidate} initialMagIds={heatmapCandidate ? null : heatmapPool.ids} onSelect={onDetail} onPlottedIds={setPlottedHeatmapIds}
    onTransferApplied={clearHeatmapTransfer} rankingControlTarget={heatmapRankTarget} />);
  if (view === 'lineage') return <Suspense fallback={<MagWorkspaceLoading view={view} message="正在加载来源与去冗余视图…" />}><MagLineageView overview={overview} initialMagId={selectedMag} onDetail={onDetail} /></Suspense>;
  if (view === 'phylogeny' || (view === 'function' && (overview.capabilities.metabolism || overview.capabilities.arg || overview.capabilities.bgc))) return <Suspense fallback={<MagWorkspaceLoading view={view} message="正在加载 MAG 图表视图…" />}><MagSourceResults overview={overview} scope={scope} view={view} initialMagId={selectedMag} onDetail={onDetail} onNavigate={(next, id) => { setSelectedMag(id); setView(next); }} scopeControls={<MagSampleScopeForm value={scope} options={overview.options} onApply={onScopeChange} />} /></Suspense>;
  if (view === 'function') return <MagFunctionPlan />;
  const audit = data?.provenance || overview.provenance;
  const selectionError = view === 'distribution' && !magId ? features.error : null;
  const sampleScoped = SAMPLE_SCOPED_VIEWS.has(view);
  const empty = (sampleScoped && (overview.provenance.sampleCount === 0 || audit.sampleCount === 0))
    || (view === 'features' && data?.items.length === 0)
    || (view === 'distribution' && !magId && !features.isPending)
    || (view === 'taxonomy' && data?.items.length === 0)
    || (view === 'quality' && data?.items.length === 0);
  const downloadParams = { ...params, query, sortBy, direction, chartSortBy, view, topN, magId, limit: QUERY_TABLE_PAGE_SIZE, offset: (page - 1) * QUERY_TABLE_PAGE_SIZE };
  const auditParams = sampleScoped ? { ...downloadParams, ...(view === 'features' && !manualMode && { chartOffset, chartLimit: RANKED_PAGE_SIZE }) }
    : { ...staticParams, view, ...(view === 'taxonomy' && taxonomyParams) };
  const changeSort = event => { setSortBy(event.target.value); setDirection(event.target.value === 'qValue' || event.target.value === 'magId' ? 'asc' : 'desc'); setPage(1); };
  const selectMag = onDetail;
  const currentTaxon = taxonSelection?.rank === taxonomyRank ? taxonSelection.label : '';
  const onBrush = ids => setBrushSelection(previous => previous.join('|') === ids.join('|') ? previous : ids);
  const title = MAG_VIEWS.find(item => item.key === view).label;
  const selectedTaxonomy = data?.feature ? `${data.feature.taxonomyName || 'GTDB 分类未解析'}${data.feature.taxonomyRank ? `（${TAXONOMY_RANKS.find(([key]) => key === data.feature.taxonomyRank)?.[1]}级）` : ''}` : '';
  const range = view === 'distribution' && data ? distributionRange(data, distributionFocus) : null;
  const constantMappingCounts = view === 'mapping' && data && new Set(data.items.map(row => row.aboveThresholdMagCount)).size <= 1;
  const chartLoading = <ProjectionLoadingState toolbar message="正在读取 MAG 图表结果…" />;
  const subtitle = view === 'features' ? '比较 AD / NC 两组的候选 MAG 平均相对丰度。'
    : view === 'distribution' ? '查看单个 MAG 的组间丰度分布与样本明细。'
      : view === 'taxonomy' ? `按所选 GTDB 分类层级统计 ${audit.magCount} 个代表 MAG，比例以整个目录为分母。Top N 之外的分类计入“其他分类”。`
          : view === 'quality' ? `每个点代表一个 MAG；完整度和污染率来自 ${data?.method || 'CheckM2'}${data?.version ? ` ${data.version}` : ''}，覆盖当前代表 MAG 目录。`
            : '映射比例与超过所设丰度阈值的 MAG 数；该阈值不是生物学检出界限，映射比例也不是覆盖度、完整度或污染度。';
  const controls = <div className="analysis-controls">
    {(view === 'features' || view === 'distribution') ? <form className="analysis-filter-form mag-shared-search" aria-label="搜索 MAG" onSubmit={e => { e.preventDefault(); setQuery(draftQuery.trim()); setPage(1); }}>
      <label>MAG 搜索<MagSearchInput revision={params.revision} label="MAG 搜索" value={draftQuery} onChange={setDraftQuery}
        onSelect={value => { setQuery(value); setPage(1); }} placeholder="输入 MAG ID 或 GTDB 分类名称" /></label>
      <button type="submit" className="analysis-button">搜索</button>
      {query && <div className="mag-search-context"><span role={features.isFetching ? undefined : 'status'}><strong>{query}</strong> ·
        {features.isFetching ? <LoadingState variant="inline" message="查询中…" /> : ` ${features.data?.total ?? 0} 个 MAG`}</span>
        <button type="button" className="analysis-button" onClick={() => { setDraftQuery(''); setQuery(''); setPage(1); }}>清除搜索</button></div>}
    </form> : null}
  </div>;
  const taxonomyControls = view === 'taxonomy' && <div className="mag-inline-controls">
    <label>分类层级<StyledSelect aria-label="分类层级" value={taxonomyRank} onChange={event => setTaxonomyRank(event.target.value)}>{TAXONOMY_RANKS.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</StyledSelect></label>
    <MagRankedCountControl topN={taxonomyTopN} onTopNChange={value => { setTaxonomyTopN(value); setRankPage(null); }}
      matchedCount={taxonomy.data?.distinctTaxonCount ?? 0} loading={taxonomy.isFetching}
      ariaLabel="图表显示分类数" noun="分类" context="当前层级共有" />
    {currentTaxon && <button type="button" className="analysis-button" onClick={() => setTaxonSelection(null)}>清除分类选择</button>}
  </div>;
  const rankTotal = view === 'taxonomy' ? taxonomy.data?.chartItemCount ?? taxonomy.data?.items.length ?? 0 : selectedRankedCount;
  const rankPagination = rankTotal > 0 && (view === 'taxonomy' ? rankTotal > RANKED_PAGE_SIZE || taxonomyTopN === 0 : pagedRanking)
    ? <div className="chart-control-strip ranked-display-pagination">
      <span role="status">当前显示第 {chartOffset + 1}–{Math.min(chartOffset + RANKED_PAGE_SIZE, rankTotal)} 项 / 共 {rankTotal} 项</span>
      <PaginationControls page={rankingPage} pageCount={Math.ceil(rankTotal / RANKED_PAGE_SIZE)} disabled={active?.isFetching}
        ariaLabel="排名结果分页" onPageChange={next => setRankPage({ key: rankKey, page: next })} />
    </div> : null;
  const displayedFeatures = empty ? 0 : view === 'features' ? (data?.items.length || 0)
    : view === 'distribution' ? (data ? 1 : 0)
      : view === 'taxonomy' ? (data?.totalMagCount || 0)
          : view === 'quality' ? (data?.items.length || 0)
            : audit.magCount;
  const sampleScope = { mode: audit.excludedSampleCount ? 'subset' : 'cohort' };
  const disclosure = !sampleScoped ? <ChartContextBar summary={<><strong>代表 MAG 目录</strong><span>{audit.magCount} 个 MAG</span></>}>
    <p>分类与质量证据覆盖完整代表目录，独立于疾病分组、年龄、性别、批次和丰度阈值筛选。{view === 'taxonomy' ? '分类占比使用完整目录作为分母。点击分类柱定位下方成员表。' : ''}</p>
  </ChartContextBar> : view === 'mapping' ? <ChartContextBar summary={<>
    <strong>{audit.excludedSampleCount ? '当前筛选样本' : '全部样本'} · {audit.sampleCount} 个</strong>
    <span>AD {audit.groupCounts.AD} / NC {audit.groupCounts.NC}</span>
    {constantMappingCounts && <span>各样本超阈值 MAG 数相同，自动视图展示映射分布</span>}
  </>}>
    <p>丰度严格大于 {audit.filters.abundanceThresholdPercent}% 才计入阈值统计。映射分布按组排列，点的纵向微移用于区分重叠样本。</p>
  </ChartContextBar> : <ProjectionDisclosure pendingScope={sampleScope}
    dataSemantics={{ abundanceScale: '相对丰度（%）', normalization: '保留上游百分比，未再次标准化' }}
    data={data ? { scope: sampleScope, featureLabel: 'MAG',
    projection: { kind: view === 'distribution' ? 'mag_distribution' : 'mag', sampleCount: audit.sampleCount, groupCounts: audit.groupCounts, sourceFeatureCount: audit.magCount,
      returnedFeatureCount: displayedFeatures, truncatedFeatureCount: audit.magCount - displayedFeatures } } : null}
    summary={range ? <><strong title={data.feature.magId}>{selectedTaxonomy}</strong>
      <span>纵轴 {number(range.min)}–{number(range.max)}% · 视野外 AD {range.outside.AD} / NC {range.outside.NC} 个样本
        {range.fallback ? ' · 箱体和须均为零，保留完整范围' : ''}</span></> : !data ? <span>基于 {audit.sampleCount} 个样本</span> : null}
  >
    {range && <><p>箱体表示四分位范围，须为 1.5×IQR 内最远观测值。Mann–Whitney U 组间检验未做协变量校正。</p>
      <p>两个范围均使用全部 {data.samples.length} 个样本统计，包含零值。点击散点定位样本明细，导出图片标注当前纵轴范围。</p></>}
    {view === 'features' && <p>图表与候选表独立排序。点击柱条查看 MAG 研究证据。</p>}
  </ProjectionDisclosure>;
  return workspace(<ChartFrame title={title} subtitle={subtitle} layout="document" controls={featuresEnabled ? controls : empty || active.isError ? taxonomyControls : null}
    refreshing={view === 'features' && comparison.isFetching && Boolean(data)}
    refreshError={view === 'features' && data ? comparison.error?.message : null}
    error={!(view === 'features' && data) ? (active.error || selectionError)?.message : null}
    onRetry={() => { active.refetch(); if (featuresEnabled) features.refetch(); }} empty={empty}
    audit={<MagAnalysisAudit audit={audit} params={auditParams} catalog={!sampleScoped}
      selectedIds={view === 'features' && manualMode && manualComparison.data?.items.map(row => row.magId) || null} />}>
      {view === 'features' ? <CollapsibleResultSection title={MAG_RESULT_TITLES[view]} storageKey="admeta:mag:comparison:fold"
        className="mag-comparison-section" key={view} summary={data ? chartIsManual
          ? `自选对象 · 展示 ${data.items.length} 个 MAG` : `展示 ${data.items.length} / ${data.total ?? audit.magCount} 个匹配 MAG` : null}
        controls={<MagChartControls {...comparisonCountProps} chartSortBy={chartSortBy}
          onRankChange={value => { setChartSortBy(value); setRankPage(null); if (manualMode) research.applyRanked(); }} />}
        renderChartActions={actions => <MagChartExportMenu actions={actions} format={format} size={size} onFormatChange={setFormat} onSizeChange={setSize}
          pngLabel="PNG（按图形尺寸适配）" note="导出当前图表批次，不含导航面板。" />}>
        {disclosure}
        {rankPagination}
        <div className="mag-heatmap-navigation" ref={setComparisonZoomToolbarTarget} />
        {data ? <Suspense fallback={chartLoading}><MagChart view={view} data={data} format={format} size={size} onSelect={selectMag} toolbarTarget={comparisonZoomToolbarTarget} /></Suspense> : chartLoading}
      </CollapsibleResultSection> : view === 'distribution' ? <CollapsibleResultSection title={MAG_RESULT_TITLES[view]} storageKey="admeta:mag:distribution:fold" className="mag-distribution-section" key={view}
        actions={<><button type="button" className="analysis-button" disabled={!data} onClick={() => { onHeatmapCandidate(magId); setView('heatmap'); }}>加入热图清单并打开</button>
          {overview.capabilities?.lineage ? <button type="button" className="analysis-button" disabled={!data} onClick={() => setView('lineage')}>查看该 MAG 来源与去冗余</button> : null}</>}
        controls={<div className="mag-distribution-picker">
          <label>选择 MAG<MagEntityPicker revision={params.revision} label="选择 MAG" value={magId} onChange={id => { setSelectedMag(id); setDistributionFocus(false); setSelectedSample(''); }} /></label>
          <MagCandidateBrowser sortBy={sortBy} direction={direction} onSortChange={changeSort} onDirectionChange={value => { setDirection(value); setPage(1); }}
            total={features.data?.total} loading={features.isFetching} error={features.error?.message} onRetry={features.refetch}
            downloads={<><a className="analysis-button" href={magDownloadUrl('features', downloadParams)} download>下载全部候选 CSV</a>
              <a className="analysis-button" href={magDownloadUrl('matrix', params)} download>下载所选样本 × 全部 MAG</a></>} />
          <MagDistributionRangeControl focused={distributionFocus} onChange={setDistributionFocus} disabled={!data} />
        </div>}
        renderChartActions={actions => <MagChartExportMenu actions={actions} format={format} size={size} onFormatChange={setFormat} onSizeChange={setSize} ariaLabel="单 MAG 分布操作" />}>
        {disclosure}
        {data ? <><Suspense fallback={chartLoading}><MagChart view={view} data={data} format={format} size={size} onSelect={selectMag} distributionFocus={distributionFocus} onSampleSelect={selectSample} /></Suspense>
          <DistributionSummary data={data} /></> : chartLoading}
      </CollapsibleResultSection> : <CollapsibleResultSection title={MAG_RESULT_TITLES[view]}
        storageKey={`admeta:mag:${view}:fold`} className="mag-catalog-chart-section" key={view}
        controls={taxonomyControls}
        actions={view === 'mapping' ? <ChartDataDownloads actions={[
          { label: '下载全部候选 CSV', href: magDownloadUrl('features', downloadParams), download: true },
          { label: '下载样本映射与阈值 CSV', href: magDownloadUrl('samples', params), download: true },
        ]} /> : <a className="analysis-button" href={magDownloadUrl(view, staticParams)} download>{view === 'taxonomy' ? '下载完整分类 CSV' : '下载完整质量 CSV'}</a>}
        renderChartActions={actions => <MagChartExportMenu actions={actions} format={format} size={size} onFormatChange={setFormat} onSizeChange={setSize} ariaLabel={`${title}操作`} />}>
        {disclosure}
        {view === 'taxonomy' ? rankPagination : null}
        {data ? <Suspense fallback={chartLoading}><MagChart view={view} data={data} format={format} size={size}
          onSelect={view === 'taxonomy' ? label => setTaxonSelection({ rank: taxonomyRank, label }) : view === 'quality' ? selectMag : undefined}
          onBrush={view === 'quality' ? onBrush : undefined} selected={view === 'quality' ? brushSelection : undefined} /></Suspense> : chartLoading}
      </CollapsibleResultSection>}
    {data ? <>
      {featuresEnabled ? <CollapsibleResultSection title="MAG 结果列表" storageKey="admeta:mag:results:fold" className="result-section--table"
        summary={features.data ? `${features.data.total} 个 MAG · ${page} / ${Math.max(1, Math.ceil(features.data.total / QUERY_TABLE_PAGE_SIZE))} 页` : '正在读取列表'}
        actions={<><MagListSort sortBy={sortBy} direction={direction} onSortChange={changeSort} onDirectionChange={value => { setDirection(value); setPage(1); }} />
          <MagColumnSettings value={visibleColumns} onChange={setVisibleColumns} />
          <button type="button" className="analysis-button mag-adjustment-toggle" aria-pressed={showAdjusted}
            onClick={() => setShowAdjusted(!showAdjusted)}>显示协变量校正</button>
          <a className="analysis-button" href={magDownloadUrl('features', downloadParams)} download aria-label="下载全部候选 CSV" title="下载全部候选 CSV">
          <DownloadIcon />候选 CSV</a>
          <a className="analysis-button" href={magDownloadUrl('matrix', params)} download aria-label="下载所选样本 × 全部 MAG" title="下载所选样本 × 全部 MAG">
            <DownloadIcon />丰度矩阵</a></>}>
        {features.error ? <ErrorState message={`MAG 列表加载失败：${features.error.message}`} onRetry={features.refetch} /> : null}
        {features.isPending ? <LoadingState message="正在读取 MAG 结果列表..." /> : null}
        {features.data ? <>
        {features.isPlaceholderData && features.isFetching ? <p className="mag-muted">
          <LoadingState variant="inline" message={`正在加载第 ${page} 页，暂时保留上一版列表。`} />
        </p> : null}
        {showAdjusted && <div className="mag-adjusted-list-context" role={robustness.isPending ? undefined : 'status'}>
          {adjustedSummary ? <><strong>{fullCohortLabel(adjustedSummary)}</strong>
            <span>校正模型检验 {adjustedSummary.testedAdjusted} 个 MAG，{adjustedSummary.belowFdrAdjusted} 个达到 q &lt; {adjustedSummary.fdrAlpha}</span>
            <a href={magRobustnessDownloadUrl('associations', staticParams.revision)} download>下载完整队列主结果 CSV</a></>
            : robustness.isPending ? <LoadingState variant="inline" message="正在读取完整队列校正结果…" />
              : <><span>{cohortResult?.reason || (robustness.isError ? '校正结果读取失败。' : '当前数据修订暂无可用的完整队列校正结果。')}</span>
                <button type="button" className="analysis-button" disabled={robustness.isFetching} onClick={() => robustness.refetch()}>重新读取校正结果</button></>}
        </div>}
        <MagFeatureTable data={features.data} onSelect={selectMag} page={page} visibleColumns={visibleColumns} adjustedByMag={adjustedByMag} ranks={chartRanks}
          poolIds={poolIds} onAddToPool={addResearchMag} onViewDistribution={openDistribution}
          description={`点击查看 MAG 研究证据 · 当前范围 Mann–Whitney U（未校正）· 检验族 ${features.data.provenance.testedFeatureCount} 个 MAG · 搜索与排序不重新计算 q 值${view === 'features' ? ` · 图表${manualMode ? '自选' : topN === 0 ? '全部匹配' : ` Top ${topN}`} ${manualMode ? data.items.length : selectedRankedCount} 个 MAG，独立于列表分页` : ' · 分页不改变当前所选 MAG'}`}
          pagination={<PaginationControls page={page} pageCount={Math.ceil(features.data.total / QUERY_TABLE_PAGE_SIZE)} onPageChange={setPage} disabled={features.isFetching} ariaLabel="MAG 列表分页" />} />
        </> : null}
      </CollapsibleResultSection> : null}
      {view === 'distribution' ? <CollapsibleResultSection ref={sampleSection} title="样本丰度明细" storageKey="admeta:mag:distribution-samples:fold" className="result-section--table"
        summary={`${data.samples.length} 个样本 · AD ${audit.groupCounts.AD} / NC ${audit.groupCounts.NC}`}
        actions={<button type="button" className="analysis-button" onClick={() => downloadDistributionCsv(data)}>下载当前 MAG 样本丰度 CSV</button>}>
        <SampleTable items={data.samples} distribution selectedSample={selectedSample} />
      </CollapsibleResultSection> : null}
      {view === 'mapping' ? <CollapsibleResultSection title="样本映射明细" storageKey="admeta:mag:mapping-samples:fold" className="result-section--table"
        summary={`${data.items.length} 个样本 · 丰度 > ${audit.filters.abundanceThresholdPercent}%`}>
        <div className="mag-stat-grid mag-mapping-summary" aria-label="映射证据摘要">
        {['AD', 'NC'].map(group => { const rows = data.items.filter(row => row.disease === group); const average = key => rows.length ? rows.reduce((total, row) => total + row[key], 0) / rows.length : null;
          return <span key={group}><strong>{group} · {rows.length} 样本</strong>平均映射 {number(average('mappedPercent'))}% · 平均超阈值 {number(average('aboveThresholdMagCount'))} 个 MAG</span>; })}
        </div><SampleTable items={data.items} />
      </CollapsibleResultSection> : null}
      {view === 'taxonomy' ? <div className="mag-stat-grid" aria-label="MAG 分类统计">
        <span><strong>{data.distinctTaxonCount}</strong> 个所选层级分类</span>
        <span><strong>{data.resolvedMagCount}</strong> 个已解析</span>
        <span><strong>{data.unresolvedMagCount}</strong> 个未解析至该层级</span>
        {data.otherMagCount > 0 && <span><strong>{data.otherMagCount}</strong> 个计入其他分类</span>}
        <span><strong>{data.method}</strong>{data.version ? ` ${data.version}` : '（版本待补）'}</span>
      </div> : null}
      {view === 'taxonomy' ? <MagCatalogExplorer revision={staticParams.revision} kind="taxonomy" rank={taxonomyRank} taxon={currentTaxon}
        shownTaxa={data.items.filter(item => item.label !== '其他分类').map(item => item.label)} onSelect={onDetail} /> : null}
      {view === 'quality' ? <><div className="mag-stat-grid" aria-label="MAG 质量统计">
        <span><strong>{data.summary.totalMagCount}</strong> 个代表 MAG</span>
        <span><strong>{data.summary.referenceBandCount}</strong> 个位于参考区间</span>
        <span><strong>{number(data.summary.completenessMinPercent)}–{number(data.summary.completenessMaxPercent)}%</strong> 完整度</span>
        <span><strong>{number(data.summary.contaminationMinPercent)}–{number(data.summary.contaminationMaxPercent)}%</strong> 污染率</span>
      </div><ResultDisclosure title="质量参考区间与判读"><p>{data.referenceBand.label}；图中阈值不替代包含 rRNA/tRNA 等条件的完整 MIMAG 质量标准。</p></ResultDisclosure>
        <MagCatalogExplorer revision={staticParams.revision} kind="quality" selected={brushSelection} onSelect={onDetail} /></> : null}
    </> : null}
  </ChartFrame>);
}
