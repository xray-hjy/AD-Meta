import { lazy, Suspense, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import ProjectionLoadingState from '../session/projections/ProjectionLoadingState';
import useDatasets from '../datasets/useDatasets';
import { projectionSearchUpdates } from '../session/scope/analysisScope';
import ErrorState from '../../shared/ui/feedback/ErrorState';

const CommunityWorkspace = lazy(() => import('./CommunityWorkspace'));
const MagWorkspacePage = lazy(() => import('../../modules/mag/workspace/MagWorkspacePage'));
const JointWorkspace = lazy(() => import('../../modules/joint/JointWorkspace'));

export default function AnalysisWorkspacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const datasetsState = useDatasets();
  const activeDomain = searchParams.get('domain');

  const changeDomain = useCallback((domain, chart) => {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      if (domain === 'mag' || domain === 'joint') next.set('domain', domain);
      else next.delete('domain');
      if (chart && domain === 'mag') next.set('magView', chart);
      if (chart && domain === 'joint') {
        next.set('jointView', chart);
        next.delete('jointBrowse');
        next.delete('jointDetail');
      }
      return next;
    });
  }, [setSearchParams]);

  const changeDataset = useCallback((slug, context) => {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      next.delete('domain');
      next.set('dataset', slug);
      next.set('chart', context?.chart || 'species');
      if (context?.runKey) next.set('run', context.runKey);
      // Let the destination apply its own ranking and filter defaults.
      ['rankView', ...Object.keys(projectionSearchUpdates({ mode: 'cohort' }, 20))]
        .forEach(key => next.delete(key));
      return next;
    });
  }, [setSearchParams]);

  if (searchParams.getAll('domain').length > 1 || (activeDomain != null && !['mag', 'joint'].includes(activeDomain))) {
    return <div>
      <ErrorState title="无法还原分析链接" message="链接指定的分析模块无效或出现多次。" />
      <button type="button" className="analysis-button" onClick={() => changeDomain(null)}>打开群落分析</button>
    </div>;
  }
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
