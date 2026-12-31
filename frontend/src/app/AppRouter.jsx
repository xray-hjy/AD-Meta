import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import ProjectionLoadingState from '../analysis/session/projections/ProjectionLoadingState';
import LoadingState from '../shared/ui/feedback/LoadingState';
import HomePage from '../pages/home/HomePage';

const AnalysisWorkspacePage = lazy(() => import('../analysis/workspace/AnalysisWorkspacePage'));
const GmrepoPage = lazy(() => import('../modules/gmrepo/GmrepoPage'));
const FeatureEvidencePage = lazy(() => import('../modules/gmrepo/evaluation/FeatureEvidencePage'));
const CandidateComparisonPage = lazy(() => import('../modules/gmrepo/comparison/CandidateComparisonPage'));

function AnalysisRedirect({ domain }) {
  const { search, hash } = useLocation();
  const params = new URLSearchParams(search);
  if (domain) params.set('domain', domain);
  return <Navigate replace to={{ pathname: '/analysis/abundance', search: params.toString(), hash }} />;
}

export default function AppRouter() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route index element={<HomePage />} />
        <Route path="reference/gmrepo" element={<Suspense fallback={<LoadingState variant="page" message="正在打开 GMrepo 参考资源…" />}><GmrepoPage /></Suspense>} />
        <Route path="reference/gmrepo/evidence" element={<Suspense fallback={<LoadingState variant="page" message="正在打开外部证据评估…" />}><FeatureEvidencePage /></Suspense>} />
        <Route path="reference/gmrepo/comparison" element={<Suspense fallback={<LoadingState variant="page" message="正在打开多候选对照…" />}><CandidateComparisonPage /></Suspense>} />
        <Route path="reference/gmrepo/evidence/:genusId" element={<Suspense fallback={<LoadingState variant="page" message="正在打开外部证据评估…" />}><FeatureEvidencePage /></Suspense>} />
        <Route path="analysis/mag" element={<AnalysisRedirect domain="mag" />} />
        <Route
          path="analysis/abundance"
          element={
            <Suspense fallback={<ProjectionLoadingState fullPage message="正在打开分析工作区…" />}>
              <AnalysisWorkspacePage />
            </Suspense>
          }
        />
        <Route path="analysis" element={<AnalysisRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
