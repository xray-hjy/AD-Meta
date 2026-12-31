import OrdinationFilterControls from '../../modules/species/ordination/OrdinationFilterControls';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { preferredRunDataset, resolveAnalysisSource } from '../session/runs/resolveAnalysisSource';
import { useLocation, useSearchParams } from 'react-router-dom';
import { queryClient } from '../../shared/api/queryClient';
import { getChartDefinition, resolveChartMeta } from '../catalog/chartRegistry';
import {
  defaultProjectionState,
  loadProjectionState,
  projectionSearchUpdates,
  readProjectionState,
  scopeLinkError,
  saveProjectionState,
} from '../session/scope/analysisScope';
import { normalizeAnalysisParameters, validateAnalysisScope } from '../session/scope/analysisPolicy';
import AppShell from '../../shared/layout/AppShell';
import ChartFrame from '../../shared/charts/frame/ChartFrame';
import ChartContextBar from '../../shared/charts/frame/ChartContextBar';
import speciesName from '../abundance/speciesName';
import BoxplotFeatureLookup from '../../modules/species/boxplot/BoxplotFeatureLookup';
import AnalysisScopeToolbar from '../session/scope/AnalysisScopeToolbar';
import AnalysisTopNControl from '../session/selection/AnalysisTopNControl';
import { RANKED_DISPLAY_MAX, RANKED_PAGE_SIZE } from '../session/selection/rankedDisplay';
import PaginationControls from '../../shared/data-display/PaginationControls';
import ResearchObjectSelector from '../session/selection/ResearchObjectSelector';
import ProjectionDisclosure from '../session/projections/ProjectionDisclosure';
import ProjectionLoadingState from '../session/projections/ProjectionLoadingState';
import ProjectionAuditPanel from '../session/results/ProjectionAuditPanel';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import ErrorState from '../../shared/ui/feedback/ErrorState';
import StyledSelect from '../../shared/ui/selection/StyledSelect';
import MainWorkspace from '../../shared/layout/MainWorkspace';
import Sidebar from './Sidebar';
import DatasetDescription, { DatasetSemanticsNotice } from '../datasets/DatasetDescription';
import TopBar from './TopBar';
import ComparisonHeader from '../abundance/SpeciesAbundanceHeader';
import CompleteResultsPanel from '../session/results/CompleteResultsPanel';
import { EvidenceContext } from '../evidence-links/EvidenceLink';
import useActiveChart from '../catalog/useActiveChart';
import usePublishedDatasetChart, { publishedDatasetChartOptions } from '../datasets/usePublishedDatasetChart';
import useDatasetSummary from '../datasets/useDatasetSummary';
import useDatasetDescription from '../datasets/useDatasetDescription';
import useAnalysisRuns from '../session/runs/useAnalysisRuns';
import useAnalysisSamples from '../session/scope/useAnalysisSamples';
import useAnalysisProjection, {
  analysisProjectionQueryOptions,
} from '../session/projections/useAnalysisProjection';
import useFeatureSelection, { addFeaturesToPool, editFeaturePool, EMPTY_FEATURES, getFeaturePool, readSavedFeaturePool } from '../session/selection/useFeatureSelection';

const FunctionExploration = lazy(() => import('../../modules/function/exploration/FunctionExploration'));

const ATTACHED_SOURCE = Object.freeze({});
const OBJECT_PLOT_LIMITS = { abundance: 500, heatmap: 500, differential_ko: 100 };
const OBJECT_POOL_CHARTS = {
  taxonomy: { species: '丰度对比', boxplot: '丰度箱线图', heatmap: '差异热图' },
  ko: { species: 'KO 丰度对比', differential_ko: 'KO 差异特征' },
};

function getPlottedObjects(kind, data) {
  if (!data) return EMPTY_FEATURES;
  if (kind === 'boxplot') return data.items ?? EMPTY_FEATURES;
  if (kind === 'heatmap') return (data.featureIds ?? []).map((featureId, index) => ({
    featureId, fullName: data.stats?.[index]?.fullName || data.colLabels?.[index] || featureId,
    shortName: data.colLabels?.[index] || featureId,
  }));
  return (data.items ?? []).flatMap(item => {
    const featureId = item.featureId ?? item.koId;
    if (featureId == null) return [];
    const fullName = item.fullName || item.feature || item.koName || featureId;
    return [{ featureId, fullName, shortName: item.displayName || item.shortName || item.koName || fullName }];
  });
}

function renderChartComponent(chartType, chartData, summary, context = {}) {
  const definition = getChartDefinition(chartType);
  if (!definition || !chartData) return null;

  const ChartComponent = definition.component;
  const featureKind = summary?.featureKind || 'taxonomy';
  const featureLabel = summary?.featureLabel || '物种';
  let chart;
  switch (chartType) {
    case 'ditingOverview':
    case 'ditingEffects':
    case 'ditingDistribution':
      chart = <ChartComponent key={`${context.slug}:${context.revision}:${definition.mode}`} slug={context.slug}
        revision={context.revision} mode={definition.mode} />;
      break;
    case 'phylum':
      chart = <ChartComponent projection={context.compositionProjection} data={chartData} featureKind={featureKind} featureLabel={featureLabel} />;
      break;
    case 'differential_ko':
      chart = <>
        <ChartComponent data={chartData} researchObjects={context.researchObjects} />
        <Suspense fallback={null}>
          <FunctionExploration slug={context.slug} revision={context.revision} projection={context.functionProjection} />
        </Suspense>
      </>;
      break;
    case 'koContribution':
      chart = <ChartComponent data={chartData} />;
      break;
    case 'sunburst':
    case 'treemap':
    case 'sankey':
    case 'radialtree':
      chart = (
        <ChartComponent
          data={chartData}
          title={summary?.datasetName}
          projection={context.taxonomyProjection}
          featureKind={featureKind}
          mode={definition.mode}
        />
      );
      break;
    case 'pca':
    case 'pcoa':
      chart = <ChartComponent projection={context.ordinationProjection} data={chartData} featureKind={featureKind} featureLabel={featureLabel} />;
      break;
    case 'boxplot':
      chart = (
        <ChartComponent
          data={chartData}
          featureLabel={featureLabel}
          featureSelectionConfig={definition.analysisPolicy?.featureSelection}
          groupCounts={context.groupCounts}
          projection={context.boxplotProjection}
          featureLookup={context.boxplotFeatureLookup}
        />
      );
      break;
    case 'detection':
      chart = <ChartComponent data={chartData} projection={context.detectionProjection}
        ranking={context.detectionRanking} onInspectKO={context.onDetectionInspect} />;
      break;
    case 'heatmap':
      chart = <ChartComponent data={chartData} featureLabel={featureLabel} projection={context.heatmapProjection} onExplore={context.onHeatmapExplore} researchObjects={context.researchObjects} />;
      break;
    case 'species':
      chart = <ChartComponent data={chartData} featureLabel={featureLabel} abundanceScale={summary?.abundanceScale}
        workspaceKind={featureKind} researchObjects={context.researchObjects}
        poolActions={context.abundancePool} />;
      break;
    default:
      chart = <ChartComponent data={chartData} />;
  }
  return <Suspense fallback={<ProjectionLoadingState toolbar message="正在加载图表组件…" />}>{chart}</Suspense>;
}

function App({ datasetsState, onDomainChange }) {
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const runsState = useAnalysisRuns();
  const requestedRun = searchParams.get('run') || '';
  const requestedDataset = searchParams.get('dataset') || '';
  const requestedChart = searchParams.get('chart') || 'species';
  const requestedChartDefinition = getChartDefinition(requestedChart);
  const projectionSelection = useMemo(
    () => readProjectionState(searchParams, requestedChartDefinition?.analysisPolicy),
    [requestedChartDefinition?.analysisPolicy, searchParams]
  );
  const { activeRun, scopedDatasets, activeDataset, activeArtifact, selectedDataset, descriptionRevision, datasetSemantics } = useMemo(
    () => resolveAnalysisSource(runsState.data, datasetsState.data, { runKey: requestedRun, datasetSlug: requestedDataset }),
    [runsState.data, datasetsState.data, requestedRun, requestedDataset]
  );
  const catalogsReady = !datasetsState.loading && !runsState.loading && !datasetsState.error && !runsState.error;
  const invalidRun = searchParams.has('run') && (searchParams.getAll('run').length !== 1 || requestedRun !== activeRun?.key);
  const invalidDataset = searchParams.has('dataset') && (searchParams.getAll('dataset').length !== 1 || !requestedDataset || requestedDataset !== activeDataset);
  const sourceError = catalogsReady && (invalidRun || invalidDataset || Boolean(activeRun && !activeDataset && searchParams.has('run')));
  const sourceReady = catalogsReady && !sourceError;
  const projectionStateContext = activeArtifact?.datasetRevision || activeArtifact?.key || '';

  const updateSelection = useCallback((updates, options = {}) => {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      Object.entries(updates).forEach(([key, value]) => {
        if (value == null || value === '') next.delete(key);
        else next.set(key, value);
      });
      return next;
    }, options);
  }, [setSearchParams]);

  const changeDataset = useCallback((slug, { chart = 'species' } = {}) => {
    const defaultState = defaultProjectionState(getChartDefinition(chart)?.analysisPolicy);
    updateSelection({
      dataset: slug,
      chart,
      rankView: null,
      ...projectionSearchUpdates(
        defaultState.scope,
        defaultState.topN,
        defaultState.parameters
      ),
    });
  }, [updateSelection]);

  const changeRun = useCallback(runKey => {
    const run = runsState.data.find(item => item.key === runKey);
    const targetDataset = preferredRunDataset(run, activeDataset);
    const defaultState = defaultProjectionState(getChartDefinition('species')?.analysisPolicy);
    const updates = {
      run: runKey,
      chart: 'species',
      rankView: null,
      ...projectionSearchUpdates(
        defaultState.scope,
        defaultState.topN,
        defaultState.parameters
      ),
    };
    if (targetDataset) updates.dataset = targetDataset;
    updateSelection(updates);
  }, [activeDataset, runsState.data, updateSelection]);

  const summaryState = useDatasetSummary(sourceReady ? activeDataset : '');
  const featureKind = summaryState.data?.featureKind ?? activeArtifact?.featureKind ?? selectedDataset?.featureKind
    ?? (requestedChartDefinition?.availableFor?.length === 1 ? requestedChartDefinition.availableFor[0] : undefined);
  const featureLabel = summaryState.data?.featureLabel ?? activeArtifact?.featureLabel
    ?? (featureKind === 'ko' ? 'KO' : featureKind === 'taxonomy' ? '物种' : '特征');
  const { activeChart, charts } = useActiveChart(
    summaryState.data,
    searchParams.get('chart'),
    { featureKind, featureLabel }
  );
  const activeChartDefinition = getChartDefinition(activeChart);
  const chartDataKey = activeChartDefinition?.dataKey || activeChart;
  const projectionKind = activeChartDefinition?.projection || '';
  const abundance = projectionKind === 'abundance';
  const lookupRef = useRef(null);
  const bindLookup = useCallback(node => { lookupRef.current = node; }, []);
  const isBoxplot = projectionKind === 'boxplot';
  const rankedControl = activeChartDefinition?.analysisPolicy?.controls?.find(control => control.rankedDisplay);
  const supportsRankedDisplay = Boolean(rankedControl);
  const legacyTopNMax = rankedControl?.legacyMax ?? 500;
  const objectLimit = OBJECT_PLOT_LIMITS[projectionKind];
  const hasObjectPool = isBoxplot || Boolean(objectLimit);
  const isOrdination = ['pca', 'pcoa'].includes(projectionKind);
  const objectSelection = useFeatureSelection(
    activeRun?.key,
    activeArtifact?.key,
    activeChart,
    hasObjectPool,
    objectLimit
  );
  const requestedRankPage = Number(searchParams.get('rankPage'));
  const rankPage = Number.isSafeInteger(requestedRankPage) ? Math.max(1, requestedRankPage) : 1;
  const rankedMode = projectionSelection.rankedMode || 'top';
  const fullHeatmap = projectionKind === 'heatmap' && searchParams.get('rankView') === 'full';
  const rankLimit = isBoxplot && !searchParams.has('topN')
    ? Math.max(1, Math.min(RANKED_DISPLAY_MAX, objectSelection.applied.limit)) : projectionSelection.topN;
  const rankedActive = supportsRankedDisplay && (!hasObjectPool || objectSelection.applied.mode === 'ranked');
  const scopeSupported = !projectionKind
    || (activeChartDefinition?.supportedScopes || []).includes(projectionSelection.scope.mode);
  const chartError = searchParams.has('chart') && (searchParams.getAll('chart').length !== 1
    || !searchParams.get('chart') || !requestedChartDefinition
    || ((featureKind || summaryState.data) && !charts.some(chart => chart.key === requestedChart)));
  const scopeFormatError = scopeLinkError(searchParams, projectionSelection.scope);
  const samplesState = useAnalysisSamples(
    activeRun?.key,
    activeArtifact?.key,
    Boolean(sourceReady && !chartError && !scopeFormatError && projectionKind)
  );
  const samplesReady = Boolean(sourceReady && activeArtifact && !samplesState.loading && !samplesState.error);
  const scopeError = scopeFormatError || (activeChartDefinition?.attachedSource && projectionSelection.scope.mode !== 'cohort'
    ? '该通路图使用全部样本，无法应用链接中的样本范围。'
    : projectionKind && samplesReady && scopeLinkError(searchParams, projectionSelection.scope, samplesState.data));
  const linkError = sourceError || chartError || scopeError;
  // Only catalog and sample lookups may run while validating a deep link.
  const linkReady = Boolean(sourceReady && !linkError && summaryState.data && !summaryState.error
    && (!projectionKind || samplesReady));
  const descriptionState = useDatasetDescription(activeDataset, descriptionRevision, descriptionOpen && linkReady);
  useEffect(() => {
    if (!linkReady || !scopedDatasets.length) return;
    // A lazy page can still finish loading after BrowserRouter has pushed the
    // next destination. Never replace that destination with the old defaults.
    if (location.pathname !== window.location.pathname || location.search !== window.location.search) return;
    const updates = {};
    if (activeRun && !requestedRun) updates.run = activeRun.key;
    if (!requestedDataset) updates.dataset = activeDataset;
    if (Object.keys(updates).length) updateSelection(updates, { replace: true });
  }, [activeDataset, activeRun, requestedDataset, requestedRun, scopedDatasets.length, updateSelection, linkReady, location]);
  const scopeValidation = useMemo(() => {
    if (
      !projectionKind
      || !activeRun
      || !activeArtifact
      || samplesState.loading
      || samplesState.error
    ) {
      return { valid: true, reason: '' };
    }
    return validateAnalysisScope(
      activeChartDefinition?.analysisPolicy,
      projectionSelection.scope,
      samplesState.data
    );
  }, [activeArtifact, activeChartDefinition?.analysisPolicy, activeRun, projectionKind, projectionSelection.scope, samplesState.data, samplesState.error, samplesState.loading]);
  const projectionEnabled = Boolean(
    projectionKind
      && linkReady
      && scopeSupported
      && scopeValidation.valid
      && objectSelection.ready
    );
  const projectionRequest = useMemo(() => ({
    scope: projectionSelection.scope,
    topN: supportsRankedDisplay ? Math.min(legacyTopNMax, rankLimit) : projectionSelection.topN,
    ...(projectionKind === 'abundance'
      ? { ranking: 'mean_abundance' }
      : { parameters: projectionSelection.parameters }),
    ...(isBoxplot || (hasObjectPool && objectSelection.request.mode === 'explicit') ? { selection: objectSelection.request } : {}),
    ...(rankedActive ? { rankedDisplay: {
      mode: rankedMode, limit: rankLimit, page: fullHeatmap ? 1 : rankPage, pageSize: projectionKind === 'detection' ? 25 : RANKED_PAGE_SIZE,
      ...(fullHeatmap ? { unpaged: true } : {}),
    } } : {}),
  }), [hasObjectPool, isBoxplot, objectSelection.request, projectionKind, projectionSelection, rankLimit, rankPage, rankedActive, rankedMode, supportsRankedDisplay, legacyTopNMax, fullHeatmap]);
  const attachedSource = Boolean(activeChartDefinition?.attachedSource);
  const chartState = usePublishedDatasetChart(activeDataset, chartDataKey, linkReady && !projectionKind && !attachedSource);
  const projectionState = useAnalysisProjection(
    activeRun?.key,
    activeArtifact?.key,
    projectionKind,
    projectionRequest,
    projectionEnabled
  );
  const activeDataState = projectionKind ? projectionState : chartState;
  const activeChartData = projectionEnabled
    ? projectionKind === 'abundance'
      ? projectionState.data
      : projectionState.data?.payload ?? null
    : projectionKind ? null : attachedSource ? ATTACHED_SOURCE : activeDataState.data;
  const plottedObjects = useMemo(() => hasObjectPool ? getPlottedObjects(projectionKind, activeChartData) : EMPTY_FEATURES,
    [activeChartData, hasObjectPool, projectionKind]);
  const rankedDisplay = projectionState.data?.projection?.rankedDisplay;
  const fullRanking = Boolean(rankedDisplay?.unpaged);
  const pagedRanking = Boolean(rankedDisplay && (fullRanking || rankedDisplay.mode === 'all' || rankedDisplay.pageCount > 1));
  const rankedPoolSeed = pagedRanking ? EMPTY_FEATURES : plottedObjects;
  const chartRanks = useMemo(() => {
    if (!rankedDisplay) return null;
    return activeChartData?.featureRanks ?? Object.fromEntries(plottedObjects.map((item, index) => [
      String(item.featureId), item.rank ?? rankedDisplay.offset + index + 1,
    ]));
  }, [activeChartData?.featureRanks, plottedObjects, rankedDisplay]);
  const objectPool = useMemo(() => getFeaturePool(objectSelection.value, rankedPoolSeed), [objectSelection.value, rankedPoolSeed]);
  const researchObjects = projectionState.data?.projection?.featureSelection;
  const featureLookup = hasObjectPool ? { pool: objectPool,
    onPoolChange: edit => objectSelection.update(current => editFeaturePool(current, rankedPoolSeed, edit)),
    applying: projectionState.fetching,
    rankBasis: projectionKind === 'abundance' ? 'abundance_comparison' : null,
    globalRanks: activeChartData?.featureRanks,
    rankLimit: rankedDisplay?.selectedCount,
    onRankPage: rankedDisplay && !fullRanking ? rank => updateSelection({ rankPage: Math.ceil(rank / rankedDisplay.pageSize) }, { replace: true }) : null } : null;

  const changeProjection = useCallback((scope, topN, parameters = {}, mode = projectionSelection.rankedMode) => {
    saveProjectionState(
      window.sessionStorage,
      activeRun?.key,
      projectionStateContext,
      activeChart,
      { scope, topN, parameters, rankedMode: mode }
    );
    updateSelection(projectionSearchUpdates(scope, topN, parameters, mode));
  }, [activeChart, activeRun?.key, projectionSelection.rankedMode, projectionStateContext, updateSelection]);

  const canRemember = projectionEnabled && !projectionState.error && !projectionState.refreshError;
  // Navigation and hover must resolve exactly the same sample scope. Only the
  // source chart's applied scope travels; the target owns its Top N and filters.
  const nextChartSelection = useCallback((chart, definition) => {
    const policy = definition.analysisPolicy;
    const stored = definition.projection
      ? loadProjectionState(window.sessionStorage, activeRun?.key, projectionStateContext, chart)
      : null;
    const initial = stored || defaultProjectionState(policy);
    const inheritScope = !stored && definition.projection && abundance && featureKind === 'taxonomy' && canRemember
      && validateAnalysisScope(policy, projectionSelection.scope, samplesState.data).valid;
    return {
      scope: inheritScope ? projectionSelection.scope : initial.scope,
      rankedMode: initial.rankedMode,
      ...normalizeAnalysisParameters(policy, initial.topN, initial.parameters),
    };
  }, [activeRun?.key, projectionStateContext, canRemember, abundance, featureKind, projectionSelection.scope, samplesState.data]);

  const changeChart = useCallback(chart => {
    const definition = getChartDefinition(chart);
    if (!definition || sourceError || (chart === activeChart && !linkError)) return;
    if (canRemember) {
      saveProjectionState(window.sessionStorage, activeRun.key, projectionStateContext, activeChart, projectionSelection);
    }
    const { scope, topN, parameters, rankedMode } = nextChartSelection(chart, definition);
    updateSelection({ chart, rankView: null, ...projectionSearchUpdates(scope, topN, parameters, rankedMode) });
  }, [activeChart, activeRun, sourceError, linkError, canRemember, projectionStateContext, projectionSelection, nextChartSelection, updateSelection]);

  const prefetchChart = useCallback(chartKey => {
    if (!linkReady || chartKey === activeChart) return;
    const definition = getChartDefinition(chartKey);
    if (!definition || definition.prefetchPolicy === 'on_navigation') return;
    if (definition.projection) {
      if (!activeRun?.key || !activeArtifact?.key || !projectionKind) return;
      const initial = nextChartSelection(chartKey, definition);
      if (!validateAnalysisScope(definition.analysisPolicy, initial.scope, samplesState.data).valid
        || initial.scope.sampleCodes?.some(code => !samplesState.data.some(sample => sample.sampleCode === code))) return;
      // A saved object pool may override ranked mode when the target mounts.
      if (readSavedFeaturePool(activeRun.key, activeArtifact.key, chartKey).length) return;
      const control = definition.analysisPolicy?.controls?.find(item => item.rankedDisplay);
      const ranked = Boolean(control);
      const request = {
        scope: initial.scope,
        topN: ranked ? Math.min(control.legacyMax ?? 500, initial.topN) : initial.topN,
        ...(definition.projection === 'abundance'
          ? { ranking: 'mean_abundance' }
          : { parameters: initial.parameters }),
        ...(definition.projection === 'boxplot' ? {
          selection: {
            mode: 'ranked',
            ranking: 'mean_abundance',
            limit: definition.analysisPolicy?.featureSelection?.defaultLimit || 30,
            featureIds: [],
          },
        } : {}),
        ...(ranked ? { rankedDisplay: { mode: initial.rankedMode || 'top', limit: initial.topN, page: 1, pageSize: definition.projection === 'detection' ? 25 : RANKED_PAGE_SIZE } } : {}),
      };
      queryClient.prefetchQuery(analysisProjectionQueryOptions(
        activeRun.key,
        activeArtifact.key,
        definition.projection,
        request
      ));
      return;
    }
    const dataKey = definition?.dataKey || chartKey;
    if (!activeDataset || !dataKey) return;
    queryClient.prefetchQuery({
      ...publishedDatasetChartOptions(activeDataset, dataKey),
      staleTime: 60_000,
    });
  }, [activeArtifact, activeDataset, activeRun, activeChart, linkReady, projectionKind, samplesState.data, nextChartSelection]);

  const loading = datasetsState.loading
    || runsState.loading
    || summaryState.loading
    || (Boolean(projectionKind) && samplesState.loading)
    || (hasObjectPool && !objectSelection.ready)
    || activeDataState.loading;
  const error = datasetsState.error
    || runsState.error
    || summaryState.error
    || (projectionKind ? samplesState.error : null)
    || activeDataState.error;
  const retry = datasetsState.error
    ? datasetsState.reload
    : runsState.error ? runsState.reload
      : summaryState.error ? summaryState.reload
        : samplesState.error ? samplesState.reload : activeDataState.reload;
  const scopeUnavailable = Boolean(projectionKind && !scopeSupported);
  const analysisRunUnavailable = Boolean(
    projectionKind
      && !runsState.loading
      && !runsState.error
      && runsState.data.length === 0
  );
  const analysisArtifactUnavailable = Boolean(
    projectionKind && activeRun && activeDataset && !activeArtifact
  );
  const scopeInvalid = Boolean(
    projectionKind
      && !analysisRunUnavailable
      && !analysisArtifactUnavailable
      && scopeSupported
      && !samplesState.loading
      && !scopeValidation.valid
  );
  const chartBody = analysisRunUnavailable
    ? <EmptyState message="尚未登记分析运行，请先同步分析运行清单。" />
    : analysisArtifactUnavailable
      ? <EmptyState message="当前分析运行未登记该数据集的分析产物。" />
      : scopeUnavailable
    ? <EmptyState message="当前图表不支持所选分析范围，请在上方选择可用范围。" />
    : scopeInvalid
      ? <EmptyState message={scopeValidation.reason} />
      : renderChartComponent(activeChart, activeChartData, summaryState.data, {
        slug: activeDataset, revision: descriptionRevision,
        groupCounts: projectionState.data?.projection?.groupCounts,
        boxplotProjection: isBoxplot ? projectionState.data : null,
        boxplotFeatureLookup: isBoxplot ? { ...featureLookup, triggerRef: bindLookup } : null,
        abundancePool: abundance ? {
          pool: objectPool,
          disabled: !projectionEnabled || projectionState.fetching,
          add: feature => featureLookup.onPoolChange(current => addFeaturesToPool(current, [feature], objectLimit)),
        } : null,
        researchObjects,
        ordinationProjection: ['pca', 'pcoa'].includes(projectionKind) ? projectionState.data : null,
        compositionProjection: projectionKind === 'composition' ? projectionState.data : null,
        taxonomyProjection: ['taxonomy', 'taxonomy_sankey'].includes(projectionKind) ? projectionState.data : null,
        detectionProjection: projectionKind === 'detection' ? projectionState.data : null,
        detectionRanking: { limit: rankLimit, mode: rankedMode },
        onDetectionInspect: id => setSearchParams(current => { const next = new URLSearchParams(current); next.set('chart', 'differential_ko'); ['topN', 'rankedMode', 'rankPage'].forEach(key => next.delete(key)); next.set('functionKind', 'ko'); next.set('functionObject', id); next.set('functionScope', JSON.stringify(projectionState.data?.scope || { mode: 'cohort' })); return next; }),
        functionProjection: projectionKind === 'differential_ko' ? projectionState.data : null,
        heatmapProjection: projectionKind === 'heatmap' ? projectionState.data : null,
        onHeatmapExplore: () => changeProjection(projectionSelection.scope, projectionSelection.topN, { ...projectionSelection.parameters, viewMode: 'exploratory' }),
      });
  const activeChartMeta = useMemo(
    () => resolveChartMeta(activeChart, {
      featureKind,
      featureLabel,
      summary: summaryState.data,
      chartData: activeChartData,
      topN: projectionSelection.topN,
      parameters: projectionSelection.parameters,
    }) || charts.find(chart => chart.key === activeChart) || charts[0],
    [activeChart, activeChartData, charts, featureKind, featureLabel, projectionSelection.parameters, projectionSelection.topN, summaryState.data]
  );
  const runKey = activeRun?.key;
  const artifactKey = activeArtifact?.key;
  const projectionSourceReady = Boolean(linkReady && runKey && artifactKey);
  const topNControl = activeChartMeta?.controls?.find(control => control.key === 'topN');
  const rankedAvailable = rankedDisplay?.availableCount ?? (projectionKind === 'abundance'
    ? projectionState.data?.projection?.nonzeroFeatureCount : projectionState.data?.projection?.sourceFeatureCount) ?? null;
  const renderTopN = (inPool = false) => <AnalysisTopNControl control={topNControl}
    value={supportsRankedDisplay ? rankedDisplay?.limit || rankLimit : projectionSelection.topN}
    label={inPool ? `对象面板 Top N ${featureLabel}` : undefined}
    featureLabel={featureLabel}
    availableCount={supportsRankedDisplay ? rankedAvailable : projectionState.data?.projection?.sourceCategoryCount
      ?? projectionState.data?.projection?.eligibleFeatureCount ?? projectionState.data?.projection?.sourceFeatureCount ?? null}
    loading={projectionState.fetching || projectionState.refreshing}
    disabled={!projectionSourceReady}
    active={!hasObjectPool || objectSelection.applied.mode === 'ranked'}
    rankedMode={supportsRankedDisplay ? rankedMode : undefined}
    onChange={(next, mode) => {
      if (hasObjectPool) objectSelection.applyRanked();
      changeProjection(projectionSelection.scope, next, projectionSelection.parameters, mode);
    }}
  />;
  const otherChartPools = useMemo(() => hasObjectPool && runKey && artifactKey
    ? Object.entries(OBJECT_POOL_CHARTS[featureKind] || {}).filter(([chart]) => chart !== activeChart)
      .map(([chart, label]) => ({ chart, label, items: readSavedFeaturePool(runKey, artifactKey, chart) }))
      .filter(({ items }) => items.length)
    : [], [activeChart, artifactKey, featureKind, hasObjectPool, runKey]);
  const objectControls = hasObjectPool && projectionSourceReady ? <ResearchObjectSelector
    key={`${activeRun.key}:${activeArtifact.key}:${activeChart}`}
    runKey={activeRun.key}
    artifactKey={activeArtifact.key}
    scope={projectionSelection.scope}
    value={objectSelection.value}
    onChange={objectSelection.update}
    onApply={objectSelection.apply}
    onReset={objectSelection.reset}
    isDirty={objectSelection.isDirty}
    dirtyCount={objectSelection.dirtyCount}
    applying={projectionState.fetching}
    disabled={!projectionEnabled}
    refreshError={projectionState.refreshError}
    plottedItems={plottedObjects}
    rankedItems={rankedPoolSeed}
    pool={objectPool}
    sourceFeatureCount={projectionState.data?.projection?.sourceFeatureCount}
    featureLabel={featureLabel}
    evidenceEnabled={featureKind === 'taxonomy'}
    config={activeChartDefinition?.analysisPolicy?.featureSelection}
    poolItemName={abundance && featureKind === 'taxonomy' ? speciesName : undefined}
    filterBulkSelection
    showRankedControls={isBoxplot}
    pagedRanking={pagedRanking}
    ranks={chartRanks}
    maxSelected={objectLimit}
    notDisplayed={researchObjects?.notDisplayed}
    poolActions={otherChartPools.length ? <label className="boxplot-selector-pool-filter saved-pool-select">带入已保存对象
      <StyledSelect aria-label="带入已保存对象" value="" disabled={!projectionEnabled || projectionState.fetching}
        onChange={event => {
          const source = otherChartPools.find(({ chart }) => chart === event.target.value);
          if (source) featureLookup.onPoolChange(current => addFeaturesToPool(current, source.items, objectLimit));
        }}>
        <option value="" disabled>选择图表</option>
        {otherChartPools.map(({ chart, label, items }) => <option key={chart} value={chart}>{label} · {items.length} 项</option>)}
      </StyledSelect>
    </label> : null}
  /> : null;
  const projectedControlsVisible = Boolean(projectionKind && (projectionSourceReady || loading));
  const projectionControls = projectedControlsVisible ? (
    <AnalysisScopeToolbar
      scopeContext={`${activeRun?.key}:${projectionStateContext}:${activeChart}`}
      showTopN={false}
      initializing={!projectionSourceReady}
      scope={projectionSelection.scope}
      topN={supportsRankedDisplay ? rankLimit : projectionSelection.topN}
      parameters={projectionSelection.parameters}
      primaryParameterKeys={projectionKind === 'heatmap'
        ? projectionSelection.parameters?.viewMode === 'exploratory'
          ? ['viewMode', 'explorationRanking'] : ['viewMode', 'qValueMax', 'log2FcMinAbs']
        : null}
      samples={samplesState.data}
      samplesLoading={!projectionSourceReady || samplesState.loading}
      featureLabel={featureLabel}
      supportedScopes={activeChartMeta?.supportedScopes}
      controls={activeChartMeta?.controls}
      scopeRequirement={activeChartMeta?.scopeRequirement}
      analysisPolicy={isOrdination ? { ...activeChartMeta?.analysisPolicy, controls: [] } : activeChartMeta?.analysisPolicy}
      renderDraftControls={isOrdination ? draftScope => <OrdinationFilterControls
        key={`${activeRun?.key}:${activeArtifact?.key}:${projectionKind}:${JSON.stringify(projectionSelection.scope)}`}
        runKey={activeRun?.key} artifactKey={activeArtifact?.key} kind={projectionKind}
        {...draftScope} topN={projectionSelection.topN} parameters={projectionSelection.parameters}
        applying={projectionState.fetching || projectionState.refreshing}
        applyFailed={Boolean(projectionState.refreshError)}
        onChange={changeProjection} /> : null}
      onChange={changeProjection}
    />
  ) : null;
  const projectionDisclosure = projectionKind && (loading || (projectionEnabled && projectionState.data)) ? (
    <ProjectionDisclosure
      key={`${activeDataset}:${activeChart}`}
      data={projectionEnabled ? projectionState.data : null}
      pendingScope={loading ? projectionSelection.scope : null}
      fetching={projectionState.fetching}
      dataSemantics={datasetSemantics}
    />
  ) : null;
  const chartDisclosure = projectionDisclosure || (!attachedSource && datasetSemantics ? (
    <ChartContextBar summary="当前数据">
      <DatasetSemanticsNotice
        abundanceScale={datasetSemantics.abundanceScale}
        normalization={datasetSemantics.normalization}
      />
    </ChartContextBar>
  ) : null);
  const descriptionContent = (
    <DatasetDescription
      id="community-dataset-description"
      data={descriptionState.data}
      availableFeatureCount={descriptionState.data?.availableFeatureCount ?? activeArtifact?.featureCount}
      loading={descriptionState.loading}
      error={descriptionState.error}
      revision={descriptionRevision}
      onRetry={descriptionState.reload}
    />
  );
  const appliedScope = projectionState.data?.scope ?? projectionSelection.scope;
  const singleSeriesTitle = abundance && appliedScope.mode === 'group'
    ? `${appliedScope.groups[0]} 组${featureLabel}平均丰度`
    : abundance && appliedScope.mode === 'sample' ? '单样本' + featureLabel + '丰度' : null;
  const projectionAudit = projectionEnabled && projectionState.data ? (
    <ProjectionAuditPanel
      runKey={activeRun?.key}
      artifactKey={activeArtifact?.key}
      projectionKind={projectionKind}
      projectionRequest={projectionRequest}
      projectionData={projectionState.data}
    />
  ) : null;

  let mainContent;
  if (datasetsState.error || runsState.error) {
    mainContent = <ErrorState title="分析数据加载失败" message={datasetsState.error || runsState.error}
      onRetry={() => { datasetsState.reload(); runsState.reload(); }} />;
  } else if (catalogsReady && linkError) {
    const reason = sourceError
      ? invalidRun ? `找不到指定的分析版本「${requestedRun || '空'}」。` : `该版本未提供数据集「${requestedDataset || '空'}」。`
      : chartError ? `此数据集不支持图表「${searchParams.get('chart')}」。` : scopeError;
    mainContent = <div className="state-view state-view--error" role="alert">
      <span className="state-view__icon" aria-hidden="true">!</span>
      <p>无法还原分析链接</p><small>{reason} 未加载替代结果。</small>
      {sourceError || chartError
        ? activeDataset && <button type="button" className="analysis-button" onClick={() =>
          setSearchParams({ ...(activeRun ? { run: activeRun.key } : {}), dataset: activeDataset, chart: 'species' })}>
          {sourceError ? '打开可用版本' : '打开丰度图'}</button>
        : <button type="button" className="analysis-button" onClick={() =>
          updateSelection({ scope: 'cohort', group: null, samples: null, rankPage: null })}>查看全部样本</button>}
    </div>;
  } else if (!activeDataset && !datasetsState.loading && !runsState.loading && datasetsState.data.length === 0) {
    mainContent = <EmptyState message="暂无已发布分析数据" />;
  } else if (error && !loading) {
    mainContent = <ErrorState message={error} onRetry={retry} />;
  } else {
    mainContent = (
        <ChartFrame
        sectioned
        renderHeader={props => <ComparisonHeader {...props}
          descriptionOpen={descriptionOpen} onDescriptionChange={setDescriptionOpen} />}
        chartControls={projectionControls && !isOrdination ? <>{renderTopN()}
          {objectLimit ? <BoxplotFeatureLookup triggerRef={lookupRef} key={`${activeRun?.key}:${activeArtifact?.key}:${activeChart}`}
            featureLabel={featureLabel} evidenceEnabled={featureKind === 'taxonomy'}
            disabled={!projectionEnabled} maxSelected={objectLimit}
            projection={{ runKey: activeRun?.key, artifactKey: activeArtifact?.key, scope: projectionState.data?.scope ?? projectionSelection.scope }}
            items={plottedObjects} featureLookup={featureLookup}
            applyHint={['heatmap', 'differential_ko'].includes(projectionKind)
              ? '确认对象后，图表展示所选对象中符合当前结果条件的项目。' : undefined} /> : null}
        </> : null}
        title={singleSeriesTitle || (projectionKind === 'abundance' && researchObjects?.mode === 'explicit'
          ? `自选${featureLabel}丰度对比` : projectionKind === 'abundance' && rankedDisplay?.mode === 'all'
            ? `全部匹配${featureLabel}丰度对比` : activeChartMeta?.title || activeChartMeta?.label || '图表')}
        subtitle={projectionKind === 'abundance' && researchObjects?.mode === 'explicit'
          ? '按当前样本范围比较所选对象的丰度。' : activeChartMeta?.frameSubtitle || activeChartMeta?.subtitle}
          loading={loading}
          refreshing={projectionState.refreshing}
          refreshError={projectionState.refreshError}
          error={error}
        onRetry={retry}
        empty={!scopeUnavailable && !scopeInvalid && !loading && !error && !chartBody}
        layout={activeChartMeta?.layout || 'fit'}
        controls={projectionControls}
        selectionPanel={hasObjectPool ? { controls: objectControls || <ProjectionLoadingState compact message="正在读取研究对象…" />,
          featureLabel, count: objectPool.length,
          onLookup: projectionEnabled && projectionControls && (objectLimit || isBoxplot) ? () => lookupRef.current?.click() : null,
          rankingControl: supportsRankedDisplay ? renderTopN(true) : null,
          initiallyCollapsed: true, editing: objectSelection.isDirty, summary: <>
          {loading ? <span>正在读取研究对象与图表结果</span> : <>
            <span>对象池 {objectPool.length} 个 · 当前图表 {plottedObjects.length} 个</span>
            {pagedRanking && <span>排名浏览 {rankedDisplay.selectedCount.toLocaleString()} 个</span>}
            <span>{projectionState.refreshing ? '正在计算，图表仍为上一版本' : projectionState.refreshError ? '计算失败，图表仍为上一版本' : objectSelection.isDirty ? '有修改尚未应用' : '选择已应用'}</span>
          </>}
        </> } : null}
        description={<>{activeChartMeta?.frameSubtitle && <p className="chart-frame__subtitle">{activeChartMeta.frameSubtitle}</p>}{descriptionContent}</>}
        disclosure={chartDisclosure}
        audit={<>{projectionAudit}{!attachedSource && activeRun && activeArtifact ? <CompleteResultsPanel key={`${activeRun.key}:${activeArtifact.key}`} runKey={activeRun.key} artifactKey={activeArtifact.key} contextNote={projectionKind === 'composition' ? '本区查询全数据集的样本 × 物种已存储记录，不是门级或组均值。门级样本矩阵与组汇总 CSV 位于上方完整门级结果下载。' : null} /> : null}</>}
        loadingState={<ProjectionLoadingState toolbar message={!projectionKind || !projectionSourceReady || samplesState.loading
          ? '正在读取分析数据…' : '正在按所选范围计算展示数据…'} />}
      >
        {projectionKind !== 'detection' && rankedDisplay && (rankedDisplay.selectedCount > 0 || fullRanking) && pagedRanking && (
          <div className="chart-control-strip ranked-display-pagination">
            <span role="status">{rankedDisplay.mode === 'all' ? '全部匹配' : `Top ${rankedDisplay.limit.toLocaleString()}`}
              {fullRanking ? ` · 当前显示全部 ${rankedDisplay.selectedCount.toLocaleString()} 项`
                : ` · 当前显示第 ${(rankedDisplay.offset + 1).toLocaleString()}–${Math.min(rankedDisplay.offset + rankedDisplay.pageSize, rankedDisplay.selectedCount).toLocaleString()} 项 / 共 ${rankedDisplay.selectedCount.toLocaleString()} 项`}</span>
            <div className="ranked-display-pagination__actions">
              {projectionKind === 'heatmap' && (fullRanking || rankedDisplay.pageCount > 1) && <button type="button" className="analysis-button"
                disabled={projectionState.fetching} onClick={() => updateSelection({ rankView: fullRanking ? null : 'full' })}>
                {fullRanking ? '返回分页' : '查看整批热图'}
              </button>}
              {!fullRanking && <PaginationControls page={rankedDisplay.page} pageCount={rankedDisplay.pageCount} disabled={projectionState.fetching}
                ariaLabel="排名结果分页" onPageChange={page => updateSelection({ rankPage: page }, { replace: true })} />}
            </div>
          </div>
        )}
        {chartBody}
      </ChartFrame>
    );
  }

  const navigation = {
    featureKind, datasets: sourceError ? [] : scopedDatasets, charts: sourceError ? [] : charts,
    activeChart: linkError ? '' : activeChart, onDatasetChange: changeDataset,
    onDomainChange, onChartChange: changeChart,
  };
  return (
    <EvidenceContext.Provider value={{ sourceRevision: descriptionRevision, datasetSlug: activeDataset,
      runKey: activeRun?.key, artifactKey: activeArtifact?.key, sourceChart: activeChart,
      featureKind: summaryState.data?.featureKind, scope: projectionState.data ? {
        scope: projectionState.data.scope,
        topN: projectionState.data.projectionRequest?.topN ?? projectionState.data.projection?.topN ?? projectionSelection.topN,
        parameters: projectionState.data.projectionRequest?.parameters ?? projectionSelection.parameters,
        ...(researchObjects ? { selection: { mode: researchObjects.mode, selectedCount: researchObjects.selectedCount } } : {}),
      } : projectionSelection }}>
    <AppShell
      compactNavigation
      tone={featureKind === 'ko' ? 'function' : 'species'}
      topbar={
        <TopBar
          featureKind={featureKind}
          navigation={navigation}
          resultsLoading={!linkError && (loading || projectionState.refreshing)}
          resultError={error || projectionState.refreshError}
          resultUnavailable={Boolean(linkError) || scopeInvalid || scopeUnavailable || analysisArtifactUnavailable || !activeDataset}
          summary={summaryState.data}
          runs={runsState.data}
          runsLoading={runsState.loading}
          runsError={runsState.error}
          activeRun={sourceError && invalidRun ? null : activeRun}
          activeArtifact={activeArtifact}
          displayedSampleCount={abundance ? projectionState.data?.projection?.sampleCount : undefined}
          onRunChange={changeRun}
        />
      }
      sidebar={
        <Sidebar
          {...navigation}
          featureLabel={featureLabel}
          summary={sourceError ? null : activeArtifact ? {
            ...summaryState.data,
            featureLabel: activeArtifact.featureLabel ?? summaryState.data?.featureLabel,
            featureKind: activeArtifact.featureKind ?? summaryState.data?.featureKind,
            totalFeatures: activeArtifact.importedFeatureCount ?? activeArtifact.featureCount
              ?? summaryState.data?.totalFeatures ?? summaryState.data?.totalSpecies,
            totalSpecies: null,
            totalSamples: activeArtifact.sampleCount ?? summaryState.data?.totalSamples,
            adSamples: activeArtifact.groupCounts?.AD ?? summaryState.data?.adSamples,
            ncSamples: activeArtifact.groupCounts?.NC ?? summaryState.data?.ncSamples,
          } : summaryState.data}
          onChartPrefetch={prefetchChart}
        />
      }
      main={<MainWorkspace chartKey={activeChart}>{mainContent}</MainWorkspace>}
    />
    </EvidenceContext.Provider>
  );
}

export default App;
