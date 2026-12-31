import { WorkspaceSlot } from '../../shared/charts/frame/WorkspaceSlots';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { fetchJson } from '../../shared/api/client';
import ChartDataDownloads from '../../shared/charts/export/ChartDataDownloads';
import ChartContextBar from '../../shared/charts/frame/ChartContextBar';
import ChartSupplement from '../../shared/charts/frame/ChartSupplement';
import ChartFrame from '../../shared/charts/frame/ChartFrame';
import ChartStyleToolbar from '../../shared/charts/appearance/ChartStyleToolbar';
import useChartStylePreferences from '../../shared/charts/appearance/useChartStylePreferences';
import CollapsibleResultSection from '../../shared/charts/frame/CollapsibleResultSection';
import { useColorVision } from '../../shared/accessibility/ColorVisionContext';
import ClientDataTable from '../../shared/data-display/ClientDataTable';
import ResultAction from '../../shared/data-display/ResultAction';
import useDebouncedValue from '../../shared/lib/useDebouncedValue';
import SegmentedControl from '../../shared/ui/selection/SegmentedControl';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import JointMatrixViews, { readableDotRows } from './JointMatrixViews';
import { JointRankDensity, JointRankNavigation } from './JointRankViewport';
import JointMatrixRaster from './JointMatrixRaster';
import JointPairDetail from './JointPairDetail';
import JointPairPicker from './JointPairPicker';
import JointPointShapeControl from './JointPointShapeControl';
import JointSignificanceDots from './JointSignificanceDots';
import JointCorrelationComparison, { CORRELATION_RANK_WINDOW } from './JointCorrelationComparison';
import { correlationBinBounds } from './jointCorrelationBins';
import { jointRankWindow } from './jointRankWindow';
import JointMatrixPool, { poolItem } from './JointMatrixPool';
import useJointResult from './useJointResult';
import useJointAssociationTests from './useJointAssociationTests';
import { JOINT_DOT_SIGN_GROUPS, jointDotBackground, jointDotFields, jointDotPalettes, resolveJointDotStyle } from './jointDotStyle';
import { JOINT_HEATMAP_DEFAULTS, jointHeatmapAxisLabel, jointHeatmapFields, jointHeatmapPalettes } from './jointHeatmapStyle';
import { JOINT_MATRIX_VIEWS } from './definition';
import { associationEffectValues, catalogEntries, downloadJointCsv, formatCorrelation, JOINT_EFFECT_COLUMNS, JOINT_METRICS,
  matchJointCatalog, metricValue } from './jointAssociationModel';
import './joint-association.css';

const EMPTY_POOL_STATE = {};
const DEFAULT_MATRIX_COUNT = 100;
const DOT_SOURCES = [['explore', '候选排名'], ['primary', '主分析通过'], ['both', '两种分层均通过']];
const VIEWS = [
  { id: 'matrix', label: '多配对总览', description: '浏览对象池中已应用的物种与 KO 配对。' },
  { id: 'species', label: '物种 → KO', description: '从选定物种出发，查看它与对象池中已应用 KO 的关联。' },
  { id: 'ko', label: 'KO → 物种', description: '从选定 KO 出发，查看它与对象池中已应用物种的关联。' },
];
const formatCount = value => value.toLocaleString('zh-CN');
const DOT_DETAIL_LIMIT = 200;
const WHOLE_RANKING = { offset: 0, span: 0 };
const INITIAL_COMPARISON_RANKING = { offset: 0, span: CORRELATION_RANK_WINDOW };

function appliedPool(entries, selection, directoryScope) {
  const pool = selection ?? { mode: 'explicit', items: entries.slice(0, DEFAULT_MATRIX_COUNT).map(poolItem) };
  if (!directoryScope || directoryScope.mode === 'pool') return pool;
  // Recover the chart's applied selection from the old, separate directory controls.
  const matches = matchJointCatalog(entries, directoryScope.query || '');
  const included = directoryScope.mode === 'all' ? matches : matches.slice(0, directoryScope.count ?? DEFAULT_MATRIX_COUNT);
  const includedIds = new Set(included.map(item => item.value));
  const retained = pool.items.filter(item => !includedIds.has(item.featureId));
  return { mode: 'explicit', items: [...included.map(poolItem), ...retained.map(item => ({ ...item, included: false }))] };
}

function EffectHeadings({ activeMetric }) {
  return JOINT_METRICS.map(metric => <th scope="col" key={metric.id} aria-sort={metric.id === activeMetric ? 'other' : undefined}>{metric.label}</th>);
}

function EffectCells({ row, activeMetric }) {
  return JOINT_METRICS.map(metric => <td key={metric.id} className={metric.id === activeMetric ? 'joint-association-active-metric' : undefined}
    title={metricValue(row, metric.id) == null ? '无法计算' : undefined}>{formatCorrelation(metricValue(row, metric.id))}</td>);
}

function MatrixResults({ matrix, metric, viewKey, context, sampleCodes, onPairChange, onOpenPair, selectedSpecies, selectedKo,
  matrixView = 'heatmap', controls, hasObjects, raster, axes, features, dotToolbar, dotStyle, dotPalette,
  viewport, onViewportChange, request }) {
  const chartTitle = JOINT_MATRIX_VIEWS.find(item => item.key === matrixView)?.label;
  const sectionClass = `joint-matrix-section joint-matrix-section--${matrixView}`;
  const ranked = matrixView !== 'heatmap';
  const dotPlot = matrixView === 'dots';
  const slopePlot = matrixView === 'slope';
  const [tableOpen, setTableOpen] = useState(false);
  const [comparisonView, setComparisonView] = useState('overview');
  const [binSelection, setBinSelection] = useState(null);
  const [binPosition, setBinPosition] = useState(null);
  const settledBinPosition = useDebouncedValue(binPosition, 120);
  const showRankInterval = !slopePlot || comparisonView === 'ranking';
  const displayMetric = slopePlot ? JOINT_METRICS.find(item => item.id === 'groupDifference') : metric;
  const data = matrix.data;
  const activeBin = slopePlot && binSelection?.scope === viewKey ? binSelection.bin : null;
  const binRanking = showRankInterval && activeBin;
  const binViewport = binPosition?.selection === binSelection ? binPosition : INITIAL_COMPARISON_RANKING;
  const requestedBinViewport = settledBinPosition?.selection === binSelection ? settledBinPosition : INITIAL_COMPARISON_RANKING;
  const overview = useJointResult(context.runKey, 'matrix-correlation-overview', { speciesIds: axes.species, koIds: axes.ko, sampleCodes },
    Boolean(slopePlot && !showRankInterval && data?.estimableCount));
  const binKey = activeBin ? `${viewKey}:${activeBin.adBin}/${activeBin.ncBin}` : null;
  const binResult = useJointResult(context.runKey, 'matrix-ranked', {
    speciesIds: axes.species, koIds: axes.ko, sampleCodes, metric: 'groupDifference', limit: CORRELATION_RANK_WINDOW,
    offset: requestedBinViewport.offset, span: requestedBinViewport.span,
    ...(activeBin && { correlationBin: { adBin: activeBin.adBin, ncBin: activeBin.ncBin } }),
  }, Boolean(binRanking), binKey);
  const rankSource = binRanking ? binResult : matrix;
  const rankData = rankSource.data;
  const activeWindow = ranked && rankData ? jointRankWindow(binRanking ? binViewport : viewport, rankData.estimableCount) : null;
  const busy = showRankInterval && (rankSource.isPending || rankSource.isPlaceholderData
    || Boolean(activeWindow && (activeWindow.offset !== rankData.offset || activeWindow.span !== rankData.span)));
  const [downloadState, setDownloadState] = useState(null);
  const activeDownload = downloadState?.key === viewKey ? downloadState : null;
  const preferences = useChartStylePreferences('joint-association-heatmap');
  const { colorBlindFriendly } = useColorVision();
  const paletteOptions = useMemo(() => jointHeatmapPalettes(colorBlindFriendly), [colorBlindFriendly]);
  const styleFields = useMemo(() => jointHeatmapFields(paletteOptions), [paletteOptions]);
  const heatmapStyle = { ...JOINT_HEATMAP_DEFAULTS, ...preferences.values };
  const palette = paletteOptions.find(option => option.value === heatmapStyle.palette) || paletteOptions[0];
  const styleToolbar = matrixView === 'heatmap' && <ChartStyleToolbar compact label="热图样式"
    fields={styleFields} values={heatmapStyle} onChange={preferences.update} onReset={preferences.reset} />;
  const heatmapAxes = matrixView === 'heatmap' && <span aria-live="polite">{jointHeatmapAxisLabel(heatmapStyle.transposed)}</span>;
  const species = useMemo(() => new Map(data?.species?.map(item => [item.id, item.name || item.id])), [data]);
  const download = (result, rankedWindow = false, bin = null) => downloadJointCsv(
    bin ? 'joint-correlation-bin-pairs-window' : rankedWindow ? 'joint-ranked-pairs-window' : 'joint-species-ko-matrix',
    [...(rankedWindow ? ['rank', 'ranked_by_metric'] : []), ...(bin ? ['rank_scope', 'ad_rho_lower', 'ad_rho_upper', 'nc_rho_lower', 'nc_rho_upper', 'bin_pair_count'] : []),
      'species_id', 'species_name', 'ko_id', 'ko_name', 'paired_n', 'ad_n', 'nc_n', 'adjusted_n', 'co_detected_n', ...JOINT_EFFECT_COLUMNS],
    result.cells.map((cell, index) => [...(rankedWindow ? [result.offset + index + 1, result.metric] : []),
      ...(bin ? ['correlation_bin', ...correlationBinBounds(bin.adBin, bin.bins), ...correlationBinBounds(bin.ncBin, bin.bins), result.estimableCount] : []), cell.speciesId,
      features.species.get(cell.speciesId)?.name, cell.koId, features.ko.get(cell.koId)?.name, result.sampleCount,
      result.groupCounts.AD, result.groupCounts.NC, result.adjustedSampleCount, cell.coDetected, ...associationEffectValues(cell)]), context, sampleCodes);
  const downloadMatrix = async () => {
    setDownloadState({ key: viewKey, pending: true });
    try {
      const result = await fetchJson(`/api/joint/${encodeURIComponent(context.runKey)}/matrix`, {
        method: 'POST', body: { speciesIds: axes.species, koIds: axes.ko, sampleCodes },
      });
      download(result);
      setDownloadState(null);
    } catch (error) {
      setDownloadState({ key: viewKey, error: error.message || '下载失败，请重试。' });
    }
  };
  const downloadOverview = () => {
    const { cells, bins, estimableCount } = overview.data;
    downloadJointCsv('joint-ad-nc-correlation-distribution',
      ['ad_rho_lower', 'ad_rho_upper', 'nc_rho_lower', 'nc_rho_upper', 'pair_count', 'first_rank_by_abs_delta_rho',
        'bins_per_axis', 'estimable_pair_count', 'candidate_pair_count', 'ad_n', 'nc_n'],
      cells.map(({ adBin, ncBin, count, firstRank }) => [...correlationBinBounds(adBin, bins), ...correlationBinBounds(ncBin, bins), count, firstRank,
        bins, estimableCount, data.candidateCount, data.groupCounts.AD, data.groupCounts.NC]), context, sampleCodes);
  };
  const rankedRange = ranked && rankData?.span ? `${formatCount(rankData.offset + 1)}–${formatCount(rankData.offset + rankData.span)}` : '0';
  const canDownloadMatrix = axes.species.length <= 100 && axes.ko.length <= 100;
  const density = dotPlot && data?.density;
  const detailRows = readableDotRows(dotStyle);
  const dotBackground = jointDotBackground(dotStyle);
  const rasterSize = axes.species.length * axes.ko.length * 2;
  const rasterError = raster && data && data.byteLength !== rasterSize ? '热图数据尺寸不一致，请重试。' : null;
  const plot = data && hasObjects && !raster && !slopePlot ? (density ? <JointRankDensity data={data} metric={displayMetric} background={dotBackground} colors={dotPalette.colors} busy={busy}
    detailRows={detailRows} onChange={onViewportChange} /> : <JointMatrixViews data={data} metric={displayMetric} view={matrixView} ranked={ranked}
    selectedSpecies={selectedSpecies} selectedKo={selectedKo} onPairChange={onPairChange} viewKey={ranked ? `${viewKey}:${data.offset}` : viewKey}
    heatmapStyle={heatmapStyle} heatmapPalette={palette} dotStyle={dotStyle} dotPalette={dotPalette} busy={busy} />) : null;
  const methods = <ResultAction kind="info" title="关联指标与样本口径">
    <p className="joint-association-note">{context.methods?.correlation} {context.methods?.adjusted} {context.methods?.groupDifference}</p>
    <p className="joint-association-note">零值保留。{context.methods?.estimability} 无法估计时系数留空。关联值用于选择候选，功能注释可在证据页查看。</p>
  </ResultAction>;
  return <ChartFrame title={chartTitle || "物种与 KO 关联矩阵"} layout="document" audit={methods}
    controls={dotToolbar && (!hasObjects || !data || matrix.error) ? <>{controls}{dotToolbar}</> : controls}
    loading={hasObjects && matrix.isPending} error={matrix.error?.message || rasterError} onRetry={matrix.refetch}>
    {raster && data && !rasterError ? <CollapsibleResultSection primary title={chartTitle} className={sectionClass} actions={<WorkspaceSlot name="style">{styleToolbar}</WorkspaceSlot>}
      summary={`${axes.species.length.toLocaleString('zh-CN')} 个物种 × ${axes.ko.length.toLocaleString('zh-CN')} 个 KO`}>
      <div className="joint-association-content">
        <WorkspaceSlot name="summary"><ChartContextBar label="范围与口径" summary={<>
          <strong>{metric.title}</strong><span>{sampleCodes.length || context.samples.length} 个配对样本</span>{heatmapAxes}
        </>}>
          <p>灰色表示当前关联指标无法计算。开启「隐藏空行列」可收起全部为灰色的物种或 KO。点击单格查看配对明细。</p>
        </ChartContextBar></WorkspaceSlot>
        <JointMatrixRaster buffer={data} axes={axes} features={features} metric={metric} viewKey={viewKey} onPairChange={onPairChange}
          heatmapStyle={heatmapStyle} palette={palette} selectedSpecies={selectedSpecies} selectedKo={selectedKo} />
      </div>
    </CollapsibleResultSection> : data && hasObjects && !raster ? <div className="joint-association-content">
      <CollapsibleResultSection primary title={chartTitle} className={sectionClass}
        summary={ranked ? `${formatCount(data.candidateCount)} 个候选配对`
          : `${data.species.length} 个物种 × ${data.kos.length} 个 KO`}
        actions={<><WorkspaceSlot name="style">{styleToolbar}</WorkspaceSlot>
          <ChartDataDownloads label={ranked ? '下载配对数据' : '下载矩阵数据'} actions={ranked ? [
            ...(showRankInterval ? [{ label: binRanking ? '格内当前区间配对 CSV' : '当前区间配对 CSV',
              onClick: () => download(rankData, true, binRanking || null), disabled: !rankData?.cells.length || busy || rankSource.isError }]
              : [{ label: '相关分布计数 CSV', onClick: downloadOverview, disabled: !overview.data?.cells.length }]),
            ...(canDownloadMatrix ? [{ label: '矩阵全部对象对 CSV', onClick: downloadMatrix, disabled: busy || activeDownload?.pending }] : []),
          ] : [{ label: '矩阵全部对象对 CSV', onClick: () => download(data) }]}
            description={slopePlot && !showRankInterval ? '分布计数按两组系数等宽分格。区间包含左端点，两个轴的末格也包含 +1。'
              : density ? '放大至配对明细后，可下载区间内的精确配对及其全局名次。'
                : '导出当前范围的相关系数、组间差值及共同检出样本数。'} />
        </>}>
        <div className="joint-association-content" aria-busy={busy || undefined}>
          {activeDownload?.error && <p className="joint-association-note" role="alert">{activeDownload.error}</p>}
          <WorkspaceSlot name="summary"><ChartContextBar label="范围与口径" summary={<>
            <strong>{displayMetric.title}</strong><span>{data.sampleCount} 个配对样本</span>
            <span>AD {data.groupCounts.AD} / NC {data.groupCounts.NC}</span>
            {heatmapAxes}
            {ranked && <span>可计算 {formatCount(data.estimableCount)} 对</span>}
            {ranked && showRankInterval && !rankSource.isError && <span>{busy ? '正在读取区间…' : `${binRanking ? '格内名次' : '当前名次'} ${rankedRange}`}</span>}
            {dotPlot && !density && dotStyle.sizeByDetection && <span className="joint-dot-size-note">点大小表示共同检出样本数</span>}
            {slopePlot && <span>组内 Spearman ρ · 描述性比较</span>}
          </>}>
            <p>{matrixView === 'dots'
              ? '在整个候选集合内按关联指标的绝对值排名。缩小查看配对密度，放大可读到单个配对。标签间隔可在「更多设置」中调整。'
              : slopePlot ? '在 AD 和 NC 样本中分别计算未经协变量调整的 Spearman ρ，保留丰度零值。Δρ = AD ρ − NC ρ，仅纳入两组均可计算的配对。'
                : '灰色表示相关系数无法计算。点击单元格可查看配对明细。'}</p>
            {slopePlot ? <p>差值排名用于筛选候选，幅度相同时优先显示共同检出样本数较多的配对。组间差异尚未进行统计检验。「配对显著性」检验的是物种与 KO 的关联。图中不同配对可能共享样本、物种或 KO。</p>
              : ranked && <p>采用当前样本范围计算。绝对值相同时优先列出共同检出样本数较多的配对。排名用于探索相关强度，显著性检验可在「配对显著性」中查看。</p>}
          </ChartContextBar></WorkspaceSlot>
          {!slopePlot && displayMetric.id === 'groupDifference' && (!data.groupCounts.AD || !data.groupCounts.NC) &&
            <p className="joint-association-note">同时选入 AD 和 NC 样本可计算组间相关差值。</p>}
          {dotToolbar}
          {dotPlot && <JointRankNavigation key={viewKey} data={data} runKey={context.runKey} request={request} rankingKey={viewKey}
            viewport={viewport} metric={displayMetric} background={dotBackground} colors={dotPalette.colors}
            detailRows={detailRows} onChange={onViewportChange}>{plot}</JointRankNavigation>}
          {slopePlot && <JointCorrelationComparison key={binKey || viewKey} scopeData={data} rankData={rankData} overview={overview}
            activeBin={activeBin} rankingError={binRanking ? binResult.error : null} onRetryRanking={binResult.refetch}
            onSelectBin={bin => {
              setBinSelection({ scope: viewKey, bin });
              setComparisonView('ranking');
            }} onClearBin={() => setBinSelection(null)}
            view={comparisonView} onViewChange={setComparisonView} onViewportChange={binRanking
              ? (offset, span) => setBinPosition({ selection: binSelection, offset, span }) : onViewportChange} onPairChange={onPairChange}
            onOpenPair={onOpenPair} busy={busy} />}
          {!ranked && plot}
        </div>
      </CollapsibleResultSection>
      {!density && !slopePlot && <ChartSupplement><ResultAction open={tableOpen} onOpenChange={setTableOpen} title={ranked ? '当前区间数据表' : '矩阵数据表'} summary={`${data.cells.length} 个对象对`}>
        <ClientDataTable rows={data.cells} pageSize={ranked ? DOT_DETAIL_LIMIT : undefined} ariaLabel="关联矩阵对象对" renderRow={row => <tr key={`${row.speciesId}:${row.koId}`}>
          <td>{species.get(row.speciesId)}</td><td>{row.koId}</td><td>{row.coDetected}</td><EffectCells row={row} activeMetric={displayMetric.id} />
          <td><button type="button" className="analysis-button joint-association-row-action" aria-pressed={selectedSpecies === row.speciesId && selectedKo === row.koId}
            disabled={busy} aria-label={`查看 ${species.get(row.speciesId)} 与 ${row.koId} 配对`} onClick={() => { setTableOpen(false); onPairChange({ speciesId: row.speciesId, koId: row.koId }); }}>查看配对</button></td>
        </tr>}>
          <thead><tr><th scope="col">物种</th><th scope="col">KO</th><th scope="col">共同检出 n</th><EffectHeadings /><th scope="col">操作</th></tr></thead>
        </ClientDataTable>
      </ResultAction></ChartSupplement>}
    </div> : <EmptyState message="请在「研究对象」中为物种和 KO 各勾选至少一项，再应用选择。" />}
  </ChartFrame>;
}

export default function JointAssociation({ runKey, context, sampleCodes, selectedSpecies: requestedSpecies, selectedKo: requestedKo, onPairChange, onOpenEvidence, focusedSample,
  onSampleSelect, focusPairOnLoad = false, dotSource = 'explore', dotSearch = '', onDotSourceChange, onDotSearchChange, onTestDotSelect,
  browseState, onBrowseChange, view = 'matrix', onViewChange, matrixView = 'heatmap' }) {
  const [localBrowse, setLocalBrowse] = useState({});
  const [dotViewport, setDotViewport] = useState(null);
  const settledViewport = useDebouncedValue(dotViewport, 120);
  const { colorBlindFriendly } = useColorVision();
  const dotPreferences = useChartStylePreferences('joint-association-dots');
  const dotStyle = useMemo(() => resolveJointDotStyle(dotPreferences.values), [dotPreferences.values]);
  const dotPalettes = useMemo(() => jointDotPalettes(colorBlindFriendly), [colorBlindFriendly]);
  const dotPalette = dotPalettes.find(option => option.value === dotStyle.palette) || dotPalettes[0];
  const dotFields = useMemo(() => jointDotFields(dotPalettes, dotStyle), [dotPalettes, dotStyle]);
  const browse = browseState ?? localBrowse;
  const { metricId, poolSelections, poolDrafts = EMPTY_POOL_STATE, poolAxis = 'species' } = browse;
  const metric = JOINT_METRICS.find(item => item.id === metricId) ?? JOINT_METRICS[0];
  const viewDescriptionId = useId();
  const metricDescriptionId = useId();
  const updateBrowse = patch => onBrowseChange ? onBrowseChange(patch) : setLocalBrowse(previous => ({ ...previous, ...patch }));
  const chartRef = useRef(null);
  const pairRef = useRef(null);
  const pendingPairJump = useRef(null);
  const features = useMemo(() => ({ species: new Map(context.species.map(item => [item.id, item])),
    ko: new Map(context.kos.map(item => [item.id, item])) }), [context.species, context.kos]);
  const entries = useMemo(() => ({ species: catalogEntries(context.species, '物种'), ko: catalogEntries(context.kos, 'KO') }), [context.species, context.kos]);
  const heatmap = matrixView === 'heatmap';
  const legacyScopes = (heatmap ? browse.heatmapScopes : browse.comparisonScopes) ?? EMPTY_POOL_STATE;
  const pools = useMemo(() => ({
    species: appliedPool(entries.species, poolSelections?.species, legacyScopes.species),
    ko: appliedPool(entries.ko, poolSelections?.ko, legacyScopes.ko),
  }), [entries, poolSelections, legacyScopes]);
  const dotPlot = matrixView === 'dots';
  const showDotSources = dotPlot && view === 'matrix';
  const significance = showDotSources && dotSource !== 'explore';
  const tests = useJointAssociationTests(runKey, significance);
  const [appliedSpeciesIds, appliedKoIds] = useMemo(() => ['species', 'ko'].map(axis =>
    pools[axis].items.filter(item => item.included !== false).map(item => item.featureId)), [pools]);
  const validSpecies = features.species.has(requestedSpecies);
  const validKo = features.ko.has(requestedKo);
  const selectedSpecies = validSpecies ? requestedSpecies : view === 'species' ? appliedSpeciesIds[0] ?? entries.species[0]?.value : '';
  const selectedKo = validKo ? requestedKo : view === 'ko' ? appliedKoIds[0] ?? entries.ko[0]?.value : '';
  const speciesIds = view === 'species' && selectedSpecies ? [selectedSpecies] : appliedSpeciesIds;
  const koIds = view === 'ko' && selectedKo ? [selectedKo] : appliedKoIds;
  const raster = heatmap && (speciesIds.length > 100 || koIds.length > 100);
  const hasPair = Boolean(selectedSpecies && selectedKo);
  const invalidSelection = Boolean((requestedSpecies && !validSpecies) || (requestedKo && !validKo));
  const slope = matrixView === 'slope';
  const comparisonMetric = slope ? 'groupDifference' : metric.id;
  const comparisonKey = heatmap ? null : JSON.stringify([runKey, matrixView, comparisonMetric, sampleCodes, speciesIds, koIds]);
  const defaultViewport = slope ? INITIAL_COMPARISON_RANKING : WHOLE_RANKING;
  const readViewport = state => state?.key === comparisonKey ? state : defaultViewport;
  const viewport = readViewport(dotViewport);
  const requestedViewport = readViewport(settledViewport);
  const matrixBody = { speciesIds, koIds, sampleCodes, ...(raster && { metric: metric.id }),
    ...(!heatmap && { metric: comparisonMetric, limit: slope ? CORRELATION_RANK_WINDOW : DOT_DETAIL_LIMIT,
      offset: requestedViewport.offset, span: requestedViewport.span }) };
  const matrix = useJointResult(runKey, heatmap ? (raster ? 'matrix-raster' : 'matrix') : 'matrix-ranked', matrixBody,
    Boolean(!significance && speciesIds.length && koIds.length), comparisonKey);
  const pairSampleCodes = significance ? tests.data?.sampleCodes : sampleCodes;
  const showPair = hasPair && (!significance || Boolean(pairSampleCodes?.length));
  const pair = useJointResult(runKey, 'pair', { speciesId: selectedSpecies, koId: selectedKo, sampleCodes: pairSampleCodes }, showPair);
  const currentScope = `${runKey}:${pairSampleCodes?.join(',') || ''}`;
  const jumpToPair = () => {
    pairRef.current?.focus({ preventScroll: true });
    pairRef.current?.scrollIntoView({ block: 'start' });
  };
  const openPairFromComparison = row => {
    if (row.speciesId === selectedSpecies && row.koId === selectedKo) jumpToPair();
    else {
      pendingPairJump.current = row;
      onPairChange(row);
    }
  };
  useEffect(() => {
    const target = pendingPairJump.current;
    if (target && target.speciesId === selectedSpecies && target.koId === selectedKo) {
      pendingPairJump.current = null;
      jumpToPair();
    } else if (focusPairOnLoad && pair.data) jumpToPair();
  }, [focusPairOnLoad, pair.data, selectedSpecies, selectedKo]);
  const chartTitle = JOINT_MATRIX_VIEWS.find(item => item.key === matrixView)?.label;
  const returnToChart = () => {
    chartRef.current?.focus({ preventScroll: true });
    chartRef.current?.scrollIntoView({ block: 'start' });
  };
  const pairDetail = showPair ? <section ref={pairRef} tabIndex={-1} aria-label="当前配对" className="joint-association-pair">
    <JointPairDetail pair={pair} context={context} sampleCodes={pairSampleCodes} speciesId={selectedSpecies} koId={selectedKo}
      onOpenEvidence={onOpenEvidence} onSampleSelect={onSampleSelect} focusedSample={focusedSample}
      backToChart={significance ? undefined : { label: chartTitle, onClick: returnToChart }}
      viewKey={`${currentScope}:${selectedSpecies}:${selectedKo}`} />
  </section> : invalidSelection ? <div className="joint-association-toolbar" role="status">
    <span>链接中的部分对象在此版本下不可用。</span>
    <button type="button" className="analysis-button" onClick={() => onPairChange({
      speciesId: validSpecies ? selectedSpecies : null, koId: validKo ? selectedKo : null,
    })}>清除不可用选择</button>
  </div> : null;
  const picker = <JointPairPicker context={context} speciesId={selectedSpecies} koId={selectedKo} onPairChange={onPairChange}
    onJump={jumpToPair} embedded compact fixedAxis={view} />;
  const dotSources = showDotSources && <div className="joint-association-choice">
    <span aria-hidden="true">配对来源</span>
    <SegmentedControl compact role="group" aria-label="关联点图配对来源">
      {DOT_SOURCES.map(([id, label]) => <button key={id} type="button" aria-pressed={dotSource === id}
        onClick={() => onDotSourceChange(id)}>{label}</button>)}
    </SegmentedControl>
  </div>;
  const dotToolbar = dotPlot && <div className="chart-toolbar-line joint-dot-toolbar chart-frame__action-strip--fill">
    {dotSources}
    <WorkspaceSlot name="style"><ChartStyleToolbar compact fields={dotFields} values={dotStyle} onChange={dotPreferences.update} onReset={dotPreferences.reset}>
      <JointPointShapeControl label="点形" groups={JOINT_DOT_SIGN_GROUPS} symbols={{ negative: dotStyle.negativeSymbol, positive: dotStyle.positiveSymbol }}
        colors={dotPalette.colors} onChange={dotPreferences.update} />
    </ChartStyleToolbar></WorkspaceSlot>
  </div>;
  const showMetricChoices = !slope;
  const toolbar = <div className="joint-association-browser">
    <div className="joint-association-toolbar">
      <div className="joint-association-choice">
        <span aria-hidden="true">浏览方式</span>
        <SegmentedControl compact role="group" aria-label="关联浏览方式" aria-describedby={viewDescriptionId}>
          {VIEWS.map(({ id, label }) => <button type="button" key={id} aria-pressed={view === id} onClick={() => {
            if (view !== id) onViewChange(id);
          }}>{label}</button>)}
        </SegmentedControl>
      </div>
      {showMetricChoices && <div className="joint-association-choice">
        <span aria-hidden="true">关联指标</span>
        <SegmentedControl compact role="group" aria-label="关联指标" aria-describedby={metricDescriptionId}>
          {JOINT_METRICS.map(item => <button type="button" key={item.id} aria-pressed={metric.id === item.id} onClick={() => updateBrowse({ metricId: item.id })}>{item.label}</button>)}
        </SegmentedControl>
      </div>}
    </div>
    <WorkspaceSlot name="filterRow">
      <p className="joint-association-note joint-association-browser__summary">
        <span id={viewDescriptionId}>{VIEWS.find(item => item.id === view)?.description}</span>
        {showMetricChoices && <span id={metricDescriptionId}>{metric.description}</span>}
      </p>
    </WorkspaceSlot>
  </div>;
  if (significance) return <div className="joint-association joint-association--workspace">
    <JointSignificanceDots result={tests} dotToolbar={dotToolbar} dotStyle={dotStyle} dotPalette={dotPalette}
      context={context} source={dotSource} search={dotSearch} onSearchChange={onDotSearchChange}
      selectedSpecies={selectedSpecies} selectedKo={selectedKo} onPairChange={cell => {
        if (cell.speciesId === selectedSpecies && cell.koId === selectedKo) jumpToPair();
        else onTestDotSelect(cell);
      }} />
    {pairDetail}
  </div>;

  return <div className="joint-association joint-association--workspace">
    <JointMatrixPool pools={pools} drafts={poolDrafts} entries={entries} fixedAxis={view} plotAxes={{ species: speciesIds, ko: koIds }}
      active={poolAxis} onAxisChange={axis => updateBrowse({ poolAxis: axis })}
      onDraft={(axis, draft) => updateBrowse({ poolDrafts: { ...poolDrafts, [axis]: draft } })}
      onReset={axis => updateBrowse({ poolDrafts: { ...poolDrafts, [axis]: null } })}
      onApply={(axis, pool) => updateBrowse({ poolSelections: { ...poolSelections, [axis]: pool }, poolDrafts: { ...poolDrafts, [axis]: null },
        ...(browse.heatmapScopes?.[axis] && { heatmapScopes: { ...browse.heatmapScopes, [axis]: null } }),
        ...(browse.comparisonScopes?.[axis] && { comparisonScopes: { ...browse.comparisonScopes, [axis]: null } }) })}>
      <div className="joint-association-results">
        <div ref={chartRef} tabIndex={-1} role="region" aria-label={`${chartTitle}工作区`} className="joint-association-chart">
          <MatrixResults matrix={matrix} metric={metric} context={context} sampleCodes={sampleCodes} dotToolbar={dotToolbar} dotStyle={dotStyle} dotPalette={dotPalette}
            raster={raster} axes={{ species: speciesIds, ko: koIds }} features={features}
            controls={<>{toolbar}
              <div className="joint-matrix-settings">
                <div className="joint-matrix-setup">
                  <span className="joint-matrix-settings__label" aria-hidden="true">{view === 'matrix' ? '配对查询' : '对象选择'}</span>
                  {picker}
                </div>
              </div>
            </>} hasObjects={Boolean(speciesIds.length && koIds.length)}
            selectedSpecies={selectedSpecies} selectedKo={selectedKo} onPairChange={onPairChange} onOpenPair={openPairFromComparison} matrixView={matrixView}
            request={matrixBody} viewport={viewport} onViewportChange={(offset, span) => setDotViewport({ key: comparisonKey, offset, span })}
            viewKey={comparisonKey ?? JSON.stringify([currentScope, speciesIds, koIds])} />
        </div>
        {pairDetail}
      </div>
    </JointMatrixPool>
  </div>;
}
