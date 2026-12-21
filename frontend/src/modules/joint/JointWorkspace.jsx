import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import Sidebar from '../../analysis/workspace/Sidebar';
import TopBar from '../../analysis/workspace/TopBar';
import useAnalysisRuns from '../../analysis/session/runs/useAnalysisRuns';
import AnalysisScopeToolbar from '../../analysis/session/scope/AnalysisScopeToolbar';
import { readProjectionState, projectionSearchUpdates } from '../../analysis/session/scope/analysisScope';
import { samplesForScope, scopeForMode } from '../../analysis/session/scope/analysisPolicy';
import ProjectionLoadingState from '../../analysis/session/projections/ProjectionLoadingState';
import { fetchJson } from '../../shared/api/client';
import ChartContextBar from '../../shared/charts/frame/ChartContextBar';
import ChartFrame from '../../shared/charts/frame/ChartFrame';
import AppShell from '../../shared/layout/AppShell';
import MainWorkspace from '../../shared/layout/MainWorkspace';
import ErrorState from '../../shared/ui/feedback/ErrorState';
import { JOINT_VIEWS } from './definition';
import './joint-workspace.css';

const JointOverview = lazy(() => import('./JointOverview'));
const JointAssociation = lazy(() => import('./JointAssociation'));
const JointAssociationTests = lazy(() => import('./JointAssociationTests'));
const JointPairAnalysis = lazy(() => import('./JointPairAnalysis'));
const JointEvidence = lazy(() => import('./JointEvidence'));
const JointCohorts = lazy(() => import('./JointCohorts'));

const SCOPES = ['cohort', 'group', 'subset'];
const PAIR_ANALYSIS_VIEWS = ['detection', 'batch'];
const SCOPE_FIELDS = { scope: 'jointScope', group: 'jointGroup', samples: 'jointSamples' };
const CLEAR_SAMPLE_LINK = { jointSampleLink: null, jointEvidenceKo: null };
const EMPTY = [];

function getScope(mode, group, samples) {
  const projection = new URLSearchParams({ scope: mode, group, samples });
  return readProjectionState(projection).scope;
}

function withSearch(params, updates) {
  const next = new URLSearchParams(params);
  Object.entries(updates).forEach(([key, value]) => {
    if (value) next.set(key, value);
    else next.delete(key);
  });
  return next;
}

export default function JointWorkspace({ datasets, onDatasetChange, onDomainChange }) {
  const [params, setParams] = useSearchParams();
  const [associationByRun, setAssociationByRun] = useState({});
  const runsState = useAnalysisRuns();
  const requestedRun = params.get('run') || '';
  const query = useQuery({
    queryKey: ['joint-context', requestedRun],
    queryFn: ({ signal }) => {
      const queryString = requestedRun ? `?${new URLSearchParams({ runKey: requestedRun })}` : '';
      return fetchJson(`/api/joint${queryString}`, { signal });
    },
  });

  const context = query.data;
  const runKey = context?.runKey;
  const catalogRun = runsState.data.find(run => run.key === runKey);
  const activeRun = context && {
    ...catalogRun,
    key: runKey,
    name: catalogRun?.name || context.runName || runKey,
    sampleCount: context.samples.length,
  };
  const runs = activeRun ? [activeRun] : EMPTY;
  const samples = useMemo(() => context?.samples.map(sample => ({ ...sample, phenotype: sample.group })) || EMPTY,
    [context]);
  const mode = params.get(SCOPE_FIELDS.scope) || 'cohort';
  const group = params.get(SCOPE_FIELDS.group) || '';
  const requestedCodes = params.get(SCOPE_FIELDS.samples) || '';
  const scope = useMemo(() => getScope(mode, group, requestedCodes), [mode, group, requestedCodes]);
  const selectedSamples = useMemo(() => samplesForScope(scope, samples), [scope, samples]);
  const sampleCodes = useMemo(() => scope.mode === 'cohort' ? EMPTY : selectedSamples.map(sample => sample.sampleCode),
    [scope.mode, selectedSamples]);
  const invalidScope = mode !== scope.mode || !SCOPES.includes(mode) || (
    scope.mode === 'subset' && selectedSamples.length !== new Set(scope.sampleCodes).size
  ) || !selectedSamples.length;

  const updateSearch = useCallback((updates, replace = true) => {
    setParams(current => {
      // Browser history advances before a lazy workspace finishes its transition.
      // Read both quick selections from the same current URL during rapid edits.
      const latest = new URLSearchParams(window.location.search);
      return withSearch(latest.get('domain') === 'joint' ? latest : current, updates);
    }, { replace, preventScrollReset: true });
  }, [setParams]);
  const changeScope = useCallback(nextScope => {
    const updates = projectionSearchUpdates(nextScope, 20);
    updateSearch({
      [SCOPE_FIELDS.scope]: nextScope.mode === 'cohort' ? null : updates.scope,
      [SCOPE_FIELDS.group]: updates.group,
      [SCOPE_FIELDS.samples]: updates.samples,
      jointSample: null,
      jointDetail: null,
      ...CLEAR_SAMPLE_LINK,
    });
  }, [updateSearch]);
  const changePair = useCallback(({ speciesId, koId }, preserveSampleLink = false) => {
    const updates = { jointDetail: null, ...(!preserveSampleLink && CLEAR_SAMPLE_LINK) };
    if (speciesId !== undefined) updates.jointSpecies = speciesId;
    if (koId !== undefined) updates.jointKo = koId;
    updateSearch(updates);
  }, [updateSearch]);
  const openTestPair = ({ speciesId, koId }, testedCodes) => {
    const testedScope = testedCodes.length === context.samples.length ? scopeForMode('cohort') : scopeForMode('subset', testedCodes);
    const updates = projectionSearchUpdates(testedScope, 20);
    updateSearch({
      [SCOPE_FIELDS.scope]: testedScope.mode === 'cohort' ? null : updates.scope,
      [SCOPE_FIELDS.group]: updates.group, [SCOPE_FIELDS.samples]: updates.samples,
      jointView: 'association-dots', jointBrowse: null, jointDotSource: null, jointSample: null, jointDetail: 'pair', jointSpecies: speciesId, jointKo: koId,
      ...CLEAR_SAMPLE_LINK,
    }, false);
  };
  const focusSample = useCallback(code => updateSearch({ jointSample: code, ...CLEAR_SAMPLE_LINK }), [updateSearch]);
  const openSampleAnalysis = useCallback(({ view, sampleCode, speciesId, koId }) => {
    const pairView = PAIR_ANALYSIS_VIEWS.includes(view);
    updateSearch({
      jointView: view,
      jointBrowse: null,
      jointDetail: null,
      jointSample: sampleCode,
      jointSampleLink: pairView ? 'pair' : view === 'evidence' ? 'ko' : 'sample',
      jointEvidenceKo: view === 'evidence' ? koId : null,
      ...(pairView && { jointSpecies: speciesId, jointKo: koId }),
    }, false);
    const main = document.getElementById('analysis-results');
    main?.focus({ preventScroll: true });
    main?.scrollTo({ top: 0 });
  }, [updateSearch]);
  const changeAssociationBrowse = useCallback(updates => {
    setAssociationByRun(current => ({ ...current, [runKey]: { ...current[runKey], ...updates } }));
  }, [runKey]);

  const selectedSpecies = params.get('jointSpecies') || '';
  const selectedKo = params.get('jointKo') || '';
  const requestedView = params.get('jointView');
  // Keep links to older association landing pages usable.
  const chartKey = ['association', 'association-overview'].includes(requestedView) ? 'association-heatmap' : requestedView;
  const chart = JOINT_VIEWS.find(view => view.key === chartKey);
  const activeView = chart?.key || 'summary';
  const pairAnalysisView = PAIR_ANALYSIS_VIEWS.includes(activeView);
  const matrixView = chart?.matrixView;
  const browse = params.get('jointBrowse');
  const associationView = browse === 'species' || browse === 'ko' ? browse : 'matrix';
  const requestedDotSource = params.get('jointDotSource');
  const dotSource = matrixView === 'dots' && associationView === 'matrix' && ['primary', 'both'].includes(requestedDotSource) ? requestedDotSource : 'explore';
  const fixedTestView = activeView === 'association-tests' || dotSource !== 'explore';
  const fullRunView = fixedTestView || activeView === 'cohorts' || activeView === 'evidence';
  const requestedSample = params.get('jointSample');
  const activeSample = (fixedTestView ? samples : selectedSamples).some(sample => sample.sampleCode === requestedSample) ? requestedSample : '';
  const sampleLink = params.get('jointSampleLink');
  const evidenceKo = params.get('jointEvidenceKo');
  const linkedSample = sampleLink && activeSample
    ? context?.samples.find(sample => sample.sampleCode === activeSample) : undefined;
  const linkedPairSample = pairAnalysisView && sampleLink === 'pair' ? linkedSample : undefined;
  const openChart = key => {
    if (key !== requestedView || browse) updateSearch({ jointView: key, jointBrowse: null, jointDetail: null }, false);
  };
  const openTestPlot = (source, search) => updateSearch({ jointView: 'association-dots', jointBrowse: null,
    jointDotSource: source, jointDotSearch: search.trim(), jointDetail: null, jointSample: null, ...CLEAR_SAMPLE_LINK }, false);
  const summary = context && {
    totalSamples: context.samples.length,
    totalFeatures: context.species.length + context.kos.length,
    adSamples: context.groupCounts.AD,
    ncSamples: context.groupCounts.NC,
  };
  const scopedCounts = selectedSamples.reduce((counts, sample) => {
    counts[sample.group] = (counts[sample.group] || 0) + 1;
    return counts;
  }, {});

  const activeError = query.error;
  const unavailable = [404, 409, 422].includes(activeError?.status);
  let content = <ProjectionLoadingState message="正在读取配对范围与特征目录…" />;
  if (activeError && !context) {
    content = <ChartFrame title="物种与 KO 联合分析" sectioned>
      <ErrorState title={unavailable ? '此分析版本暂无配对结果' : '配对数据读取失败'}
        message={activeError.message} onRetry={unavailable ? null : query.refetch} />
      {unavailable && requestedRun && <div className="joint-workspace__recovery">
        <button className="analysis-button" type="button" onClick={() => updateSearch({
          run: null, jointScope: null, jointGroup: null, jointSamples: null, jointSpecies: null, jointKo: null, jointSample: null,
          ...CLEAR_SAMPLE_LINK,
        })}>打开可用的联合版本</button>
      </div>}
    </ChartFrame>;
  } else if (context) {
    const viewProps = { runKey, sampleCodes };
    let view;
    if (activeView === 'cohorts') {
      view = <JointCohorts key={linkedSample?.sampleCode} context={context} linkedSample={linkedSample} />;
    } else if (activeView === 'association-tests') {
      view = <JointAssociationTests context={context} onPairOpen={openTestPair} onPlotOpen={openTestPlot} />;
    } else if (invalidScope && activeView !== 'evidence' && !fixedTestView) {
      view = <ChartFrame title="样本范围不可用" sectioned>
        <ErrorState title="请重新选择配对样本" message="当前链接中的范围无法在这一分析版本下完整恢复。" />
        <div className="joint-workspace__recovery"><button type="button" className="analysis-button"
          onClick={() => changeScope(scopeForMode('cohort'))}>查看全部样本</button></div>
      </ChartFrame>;
    } else if (matrixView) {
      view = <JointAssociation {...viewProps} context={context} selectedSpecies={selectedSpecies} selectedKo={selectedKo}
        onPairChange={changePair} focusedSample={activeSample} onSampleSelect={focusSample}
        focusPairOnLoad={params.get('jointDetail') === 'pair'}
        dotSource={dotSource} dotSearch={params.get('jointDotSearch') || ''}
        onDotSourceChange={source => updateSearch({ jointDotSource: source === 'explore' ? null : source, jointDetail: null,
          jointSample: null, ...CLEAR_SAMPLE_LINK }, false)}
        onDotSearchChange={search => updateSearch({ jointDotSearch: search })}
        onTestDotSelect={({ speciesId, koId }) => updateSearch({ jointSpecies: speciesId, jointKo: koId, jointDetail: 'pair',
          jointSample: null, ...CLEAR_SAMPLE_LINK })}
        browseState={associationByRun[runKey]} onBrowseChange={changeAssociationBrowse}
        view={associationView} onViewChange={next => updateSearch({ jointBrowse: next === 'matrix' ? null : next, jointDetail: null }, false)}
        matrixView={matrixView}
        onOpenEvidence={koId => updateSearch({ jointView: 'evidence', jointKo: koId, ...CLEAR_SAMPLE_LINK }, false)} />;
    } else if (activeView === 'evidence') {
      view = <JointEvidence runKey={runKey} cohortKey={context.cohortKey} koRevision={context.sources.ko.revision} koSource={context.sources.ko}
        koId={evidenceKo || selectedKo}
        onKoChange={koId => evidenceKo ? updateSearch({ jointEvidenceKo: koId, jointSampleLink: null }) : changePair({ koId })}
        kos={context.kos} linkedSample={sampleLink === 'sample' ? undefined : linkedSample} />;
    } else if (pairAnalysisView) {
      view = <JointPairAnalysis view={activeView} context={context} sampleCodes={sampleCodes}
        selectedSpecies={selectedSpecies} selectedKo={selectedKo}
        onPairChange={pair => changePair(pair, Boolean(linkedPairSample))}
        onClearSampleLink={() => updateSearch({ jointSample: null, ...CLEAR_SAMPLE_LINK })}
        linkedSample={linkedPairSample} />;
    } else {
      view = <JointOverview context={context} sampleCodes={sampleCodes} activeSample={activeSample} onSampleSelect={focusSample}
        onOpenSampleAnalysis={openSampleAnalysis}
        onApplySamples={codes => { if (codes.length >= 2) changeScope(scopeForMode('subset', codes)); }} />;
    }

    content = <div className="joint-workspace">
      <section className="joint-workspace__context" aria-labelledby="joint-workspace-title">
        <div className="joint-workspace__heading">
          <h1 id="joint-workspace-title">物种与 KO 联合分析</h1>
          <ChartContextBar inline label="数据版本" summary={<>
            <strong>{fullRunView ? context.samples.length : selectedSamples.length} 个配对样本</strong>
            <span>AD {(fullRunView ? context.groupCounts : scopedCounts).AD || 0} · NC {(fullRunView ? context.groupCounts : scopedCounts).NC || 0}</span>
            <span>{context.species.length.toLocaleString()} 个物种 · {context.kos.length.toLocaleString()} 个 KO</span>
          </>}>
            <dl className="joint-workspace__sources">
              <div><dt>物种</dt><dd>{context.sources.species.datasetSlug} · <code>{context.sources.species.revision}</code></dd></div>
              <div><dt>KO</dt><dd>{context.sources.ko.datasetSlug} · <code>{context.sources.ko.revision}</code></dd></div>
            </dl>
          </ChartContextBar>
          {activeView === 'evidence' && selectedSpecies && selectedKo && !evidenceKo &&
            <button type="button" className="analysis-button" onClick={() => openChart('association-heatmap')}>
              返回物种–KO 关联
            </button>}
        </div>
        {(matrixView || activeView === 'summary' || pairAnalysisView) && !invalidScope && !fixedTestView &&
          <AnalysisScopeToolbar scopeContext={runKey} scope={scope} topN={20} samples={samples} supportedScopes={SCOPES}
            featureLabel="联合特征" showTopN={false} onChange={changeScope}
            scopeDescription={linkedPairSample ? '图表按当前分析范围统计。联动样本用于筛选候选、定位和查看明细。' : undefined} />}
      </section>
      <Suspense fallback={<ProjectionLoadingState message="正在打开联合分析视图…" />}>{view}</Suspense>
    </div>;
  }

  return <AppShell tone="joint"
    topbar={<TopBar featureKind="joint" workspaceSubtitle="物种与 KO 联合分析" summary={summary} activeRun={activeRun}
      cohortName={context?.cohortName || context?.cohortKey} runs={runs} runsLoading={query.isPending}
      runsError={activeError?.message} resultsLoading={query.isPending} onRunChange={run => {
        if (run && run !== runKey) updateSearch({ run, jointSample: null, ...CLEAR_SAMPLE_LINK }, false);
      }} />}
    sidebar={<Sidebar featureKind="joint" featureLabel="联合特征" summary={summary} datasets={datasets}
      charts={JOINT_VIEWS} activeChart={activeView}
      onDatasetChange={onDatasetChange} onDomainChange={onDomainChange}
      onChartChange={openChart} />}
    main={<MainWorkspace chartKey="joint">{content}</MainWorkspace>}
  />;
}
