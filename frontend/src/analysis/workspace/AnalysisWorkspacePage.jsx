import { lazy, Suspense, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import ProjectionLoadingState from '../session/projections/ProjectionLoadingState';
import useDatasets from '../datasets/useDatasets';

const CommunityWorkspace = lazy(() => import('./CommunityWorkspace'));
const MagWorkspacePage = lazy(() => import('../../modules/mag/workspace/MagWorkspacePage'));
const JointWorkspace = lazy(() => import('../../modules/joint/JointWorkspace'));

export default function AnalysisWorkspacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const datasetsState = useDatasets();
  const activeDomain = searchParams.get('domain');

  const changeDomain = useCallback(domain => {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      if (domain === 'mag' || domain === 'joint') next.set('domain', domain);
      else next.delete('domain');
      return next;
    });
  }, [setSearchParams]);

  const changeDataset = useCallback((slug, context) => {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      next.delete('domain');
      next.set('dataset', slug);
      next.set('chart', 'species');
      if (context?.runKey) next.set('run', context.runKey);
      ['scope', 'group', 'samples', 'topN', 'rankedMode', 'rankPage', 'q', 'log2fc', 'prevalence', 'detection', 'pcoaFilter']
        .forEach(key => next.delete(key));
      return next;
    });
  }, [setSearchParams]);

  return (
    <Suspense fallback={<ProjectionLoadingState fullPage message="正在打开分析工作区…" />}>
      {activeDomain === 'mag' && <MagWorkspacePage datasets={datasetsState.data}
        onDatasetChange={changeDataset} onDomainChange={changeDomain} />}
      {activeDomain === 'joint' && <JointWorkspace datasets={datasetsState.data}
        onDatasetChange={changeDataset} onDomainChange={changeDomain} />}
      {activeDomain !== 'mag' && activeDomain !== 'joint' &&
        <CommunityWorkspace datasetsState={datasetsState} onDomainChange={changeDomain} />}
    </Suspense>
  );
}
