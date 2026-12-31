import WorkspaceSheet from '../../../analysis/workspace/WorkspaceSheet';
import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../../../shared/api/client';
import AppShell from '../../../shared/layout/AppShell';
import MainWorkspace from '../../../shared/layout/MainWorkspace';
import ChartContextBar from '../../../shared/charts/frame/ChartContextBar';
import DataTableViewport from '../../../shared/data-display/DataTableViewport';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import { getMagDatasets } from '../../../analysis/cohorts/magCatalog';
import DatasetSummary from '../../../analysis/datasets/DatasetSummary';
import useFeatureSelection from '../../../analysis/session/selection/useFeatureSelection';
import AnalysisDomainNav from '../../../analysis/workspace/AnalysisDomainNav';
import ChartNav from '../../../analysis/workspace/ChartNav';
import TopBar from '../../../analysis/workspace/TopBar';
import { getMagOverview } from '../api/mag';
import MagDetailDrawer from '../detail/MagDetailDrawer';
import MagDatasetDescription from '../provenance/MagDatasetDescription';
import MagProcessingFlow from '../provenance/MagProcessingFlow';
import { magReleaseSelection } from '../releases/magReleaseSelection';
import useMagReleases from '../releases/useMagReleases';
import MagSampleScopeForm, { DEFAULT_MAG_SAMPLE_SCOPE } from '../scope/MagSampleScopeForm';
import MagWorkspaceLoading from './MagWorkspaceLoading';
import MagWorkspaceResults from './MagWorkspaceResults';
import { MAG_VIEWS, SAMPLE_SCOPED_VIEWS, viewsForCapabilities } from './magViews';
import './mag-workspace.css';

function readEvidenceReturn() {
  try {
    const shared = JSON.parse(new URLSearchParams(window.location.search).get('magFn') || 'null');
    if (/^[a-f0-9]{64}$/.test(shared?.release || '') && typeof shared.datasetKey === 'string') {
      return { datasetKey: shared.datasetKey, release: shared.release, scope: { ...DEFAULT_MAG_SAMPLE_SCOPE, ...shared.scope }, view: 'function', selectedMag: shared.state?.focusedMag || '' };
    }
  } catch { /* Ignore malformed shared links. */ }
  try { return JSON.parse(sessionStorage.getItem('admeta:evidence:mag-return') || 'null') || {}; } catch { return {}; }
}

export default function MagWorkspacePage({ datasets = [], onDatasetChange, onDomainChange }) {
  const resultsStart = useRef(null);
  const [restored] = useState(readEvidenceReturn);
  const [scope, setScope] = useState(restored.scope || DEFAULT_MAG_SAMPLE_SCOPE);
  const [selectedMag, setSelectedMag] = useState(restored.selectedMag || '');
  const [detailMag, setDetailMag] = useState(restored.detailMag || '');
  const [detailContext, setDetailContext] = useState({});
  const [heatmapCandidate, setHeatmapCandidate] = useState(restored.heatmapCandidate || '');
  const [params, setParams] = useSearchParams();
  const requestedView = params.get('magView') || restored.view;
  const view = MAG_VIEWS.some(item => item.key === requestedView) ? requestedView : 'features';
  function setView(key) {
    if (key === view) return;
    const next = new URLSearchParams(params);
    next.set('magView', key);
    setParams(next);
  }
  const [showAdjusted, setShowAdjusted] = useState(false);
  useEffect(() => { try { sessionStorage.removeItem('admeta:evidence:mag-return'); } catch { /* Optional browser storage. */ } }, []);
  const [release, setRelease] = useState(restored.release || '');
  const cohorts = useQuery({ queryKey: ['mag', 'datasets'], queryFn: ({ signal }) => getMagDatasets({ signal }) });
  const defaultDataset = cohorts.data?.items?.find(item => item.key === cohorts.data?.defaultDataset)?.key || cohorts.data?.items?.[0]?.key || '';
  const activeDataset = restored.datasetKey || defaultDataset;
  const cohortEntry = cohorts.data?.items?.find(item => item.key === activeDataset);
  const releases = useMagReleases(activeDataset);
  const overviewParams = { ...scope, dataset: activeDataset, release };
  const overview = useQuery({
    queryKey: ['mag', 'overview', overviewParams],
    queryFn: ({ signal }) => getMagOverview(overviewParams, { signal }),
    enabled: Boolean(activeDataset),
    placeholderData: (previous, previousQuery) => {
      const prior = previousQuery?.queryKey?.[2];
      return prior?.dataset === activeDataset && prior?.release === release ? previous : undefined;
    },
    retry: (failureCount, error) => failureCount < 1 && error instanceof ApiError && ['timeout', 'network'].includes(error.kind),
  });
  const audit = overview.data?.provenance;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const research = useFeatureSelection('mag', audit?.dataFingerprint, 'research');
  const linkedResults = Object.values(audit?.communityResults || (release ? {} : cohortEntry?.communityResults) || {});
  const cohortDatasets = datasets.filter(item => linkedResults.some(result => result.datasetSlug === item.slug));
  const views = viewsForCapabilities(overview.data?.capabilities);
  const readyLabels = [
    '丰度分析',
    overview.data?.capabilities?.taxonomy ? 'MAG分类' : null,
    overview.data?.capabilities?.quality ? 'MAG质量' : null,
    overview.data?.capabilities?.lineage ? '来源与去冗余' : null,
    overview.data?.capabilities?.arg ? 'ARG' : null,
    overview.data?.capabilities?.metabolism ? 'KO / CAZyme / MEROPS' : null,
    overview.data?.capabilities?.bgc ? 'BGC' : null,
    overview.data?.capabilities?.phylogeny ? '系统发育树' : null,
    '技术质控',
  ].filter(Boolean).join('、');
  const pendingLabels = [
    overview.data && !overview.data.capabilities?.taxonomy ? 'MAG分类' : null,
    overview.data && !overview.data.capabilities?.quality ? 'MAG质量' : null,
    overview.data && !overview.data.capabilities?.lineage ? '来源与去冗余' : null,
  ].filter(Boolean).join('、');
  const summary = audit ? {
    featureKind: 'mag',
    featureLabel: 'MAG',
    totalSamples: audit.sampleCount,
    totalFeatures: audit.magCount,
    adSamples: audit.groupCounts.AD,
    ncSamples: audit.groupCounts.NC,
  } : null;
  const { releaseRuns, activeRun } = magReleaseSelection(releases.data?.items || [], release, audit);
  const changeDataset = (slug, destination) => {
    const linked = linkedResults.find(result => result.datasetSlug === slug);
    onDatasetChange?.(slug, destination ? { ...linked, ...destination } : linked);
  };
  const navigation = {
    featureKind: 'mag', datasets: cohortDatasets, charts: views, activeChart: view,
    onDomainChange, onDatasetChange: changeDataset, onChartChange: setView,
  };
  const topbar = <TopBar
    navigation={navigation}
    featureKind="mag"
    summary={summary}
    workspaceSubtitle="MAG 解析"
    cohortName={cohortEntry?.name || '分析队列'}
    runs={releaseRuns}
    runsLoading={overview.isPending}
    resultsLoading={overview.isFetching}
    runsError={overview.error?.message || null}
    activeRun={activeRun}
    activeArtifact={summary ? { sampleCount: summary.totalSamples } : null}
    onRunChange={value => { setRelease(value); setDetailMag(''); setSelectedMag(''); setScope(DEFAULT_MAG_SAMPLE_SCOPE); setHeatmapCandidate(''); }}
  />;
  const sidebar = <aside className="sidebar" data-scroll-region="sidebar">
    <section className="sidebar-section"><div className="sidebar-section__header"><h3 className="sidebar-heading">数据概览</h3><span className="sidebar-section__status">当前队列</span></div>
      {cohorts.error && <p role="alert">{cohorts.error.message}</p>}
      <DatasetSummary summary={summary} />
    </section>
    <section className="sidebar-section"><div className="sidebar-section__header"><h3 className="sidebar-heading">分析模块</h3></div>
      <AnalysisDomainNav datasets={cohortDatasets} featureKind="mag" activeDomainKey="mag"
        onDatasetChange={changeDataset} onDomainChange={onDomainChange} />
    </section>
    <section className="sidebar-section sidebar-section--navigation"><h3 className="sidebar-heading">分析导航</h3>
      <ChartNav charts={views} activeChart={view} featureKind="mag" onChange={setView} />
    </section>
    <section className="sidebar-section"><h3 className="sidebar-heading">HPC_Batch 分组构成</h3><p className="mag-muted">筛选不是协变量校正；留意批次内组别比例。</p>
      {overview.data ? <DataTableViewport ariaLabel="批次分组构成"><thead><tr><th>批次</th><th>AD</th><th>NC</th></tr></thead><tbody>{overview.data.batches.map(b => <tr key={b.batch}><td>{b.batch}</td><td>{b.AD}</td><td>{b.NC}</td></tr>)}</tbody></DataTableViewport> : null}
    </section>
    <div className="mag-readiness" aria-label="MAG 模块数据就绪度">
      <strong>数据就绪度</strong>
      <span><i className="mag-readiness__dot mag-readiness__dot--ready" aria-hidden="true" />已接入：{readyLabels}</span>
      {pendingLabels && <span><i className="mag-readiness__dot" aria-hidden="true" />待核验：{pendingLabels}</span>}
      {overview.data && !overview.data.capabilities?.metabolism && <span><i className="mag-readiness__dot" aria-hidden="true" />待接入：MAG 层面的 KO / CAZyme 等结果</span>}
    </div>
  </aside>;
  return <AppShell tone="mag" compactNavigation topbar={topbar} sidebar={sidebar} main={<MainWorkspace chartKey="mag">
    <div className="analysis-workspace-stack mag-workspace" data-view={view}>
      {cohorts.error || (cohorts.isSuccess && !activeDataset) ? <ErrorState message={cohorts.error?.message || '尚未导入 MAG 原文件。请复制 raw 数据并执行队列导入。'} onRetry={cohorts.refetch} /> : overview.error ? <ErrorState message={overview.error.message} onRetry={overview.refetch} /> : <>
        <WorkspaceSheet source={<>
            <MagDatasetDescription inline key={`data-${release}`} provenance={audit} capabilities={overview.data?.capabilities} cohort={cohortEntry} pending={overview.isPending || overview.isPlaceholderData}>
              <MagProcessingFlow key={`flow-${audit?.dataFingerprint}`} provenance={audit} capabilities={overview.data?.capabilities}
                onNavigate={target => { setView(target); requestAnimationFrame(() => resultsStart.current?.scrollIntoView?.({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })); }}
                onCommunityNavigate={onDatasetChange ? link => onDatasetChange(link.datasetSlug, link) : undefined} />
            </MagDatasetDescription>
            <div ref={resultsStart} className="mag-results-anchor" />
          </>} scope={SAMPLE_SCOPED_VIEWS.has(view) && <section className="mag-filter-panel">
            <button type="button" className="mag-filter-panel__toggle" aria-controls={filtersId} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(open => !open)}>
              样本筛选<span>{audit ? `${audit.sampleCount} 个样本 · ` : ''}阈值 &gt; {scope.abundanceThresholdPercent}%</span>
              <span aria-hidden="true" className="mag-data-card__chevron">⌄</span>
            </button>
            <div id={filtersId} className="mag-filter-panel__fields">
              <MagSampleScopeForm value={scope} options={overview.data?.options} onApply={setScope} />
              <ChartContextBar label="筛选口径" summary={<span>当前丰度阈值 &gt; {scope.abundanceThresholdPercent}%</span>}>
                <p>阈值用于统计超过该值的样本比例或 MAG 数量。原始丰度和组间检验沿用当前样本范围，年龄、性别和批次筛选均作用于这一范围。</p>
              </ChartContextBar>
            </div>
          </section>}>
        {SAMPLE_SCOPED_VIEWS.has(view) && audit?.warnings.filter(w => w.includes('全部为 100%') || w.includes('少于 2')).map(w => <p className="mag-inline-notice" key={w}>{w}</p>)}
        {!audit ? <MagWorkspaceLoading view={view} message="正在准备 MAG 数据与样本范围…" /> : <>
        {views.some(item => item.key === view && item.status === 'planned')
          ? <ErrorState message="当前分析版本缺少此视图所需的数据，请切换版本或选择其他视图。" />
          : <MagWorkspaceResults key={JSON.stringify([scope, audit.dataFingerprint])} overview={overview.data} scope={scope} view={view} setView={setView} selectedMag={selectedMag} setSelectedMag={setSelectedMag}
          onDetail={(id, context = {}) => { setDetailContext(context); setDetailMag(id); }} heatmapCandidate={heatmapCandidate} onHeatmapCandidate={setHeatmapCandidate} onScopeChange={setScope}
          showAdjusted={showAdjusted} setShowAdjusted={setShowAdjusted} research={research} />}
        {detailMag && <MagDetailDrawer key={`${audit.dataFingerprint}:${detailMag}`} magId={detailMag} overview={overview.data} scope={scope} onClose={() => setDetailMag('')}
          initialTab={detailContext.tab || (restored.detailMag === detailMag ? restored.detailTab : 'abundance')}
          initialFeatureId={detailContext.featureId || ''} initialNamespace={detailContext.namespace || 'kofam_ko'}
          onEvidenceOpen={detailTab => { try { sessionStorage.setItem('admeta:evidence:mag-return', JSON.stringify({ datasetKey: activeDataset, release: audit.dataFingerprint, scope, selectedMag, detailMag, heatmapCandidate, view, detailTab })); } catch { /* Navigation still works. */ } }}
          onNavigate={(next, id) => { setSelectedMag(id); if (next === 'heatmap') setHeatmapCandidate(id); setView(next); setDetailMag(''); }} />}
        </>}
        </WorkspaceSheet>
      </>}
    </div>
  </MainWorkspace>} />;
}
