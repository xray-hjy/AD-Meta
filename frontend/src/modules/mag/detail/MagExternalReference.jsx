import { useQuery } from '@tanstack/react-query';
import { Link, useInRouterContext, useLocation } from 'react-router-dom';
import { getGmrepoCatalog, getGmrepoMagMapping } from '../../../analysis/evidence-links/referenceApi';
import { safeAnalysisReturn } from '../../../analysis/evidence-links/EvidenceLink';
import EvidenceMappingAction from '../../../analysis/evidence-links/EvidenceMappingAction';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import LoadingState from '../../../shared/ui/feedback/LoadingState';

function ReferenceDirectoryLink({ revision, onOpen }) {
  const location = useLocation();
  const params = new URLSearchParams({ section: 'genera', revision,
    returnTo: safeAnalysisReturn(location.pathname + location.search) });
  return <Link to={`/reference/gmrepo?${params}`} className="analysis-button" onClick={onOpen}>浏览 GMrepo 参考菌属</Link>;
}

function MagReferenceResult({ magId, revision, scope, onOpen }) {
  const catalog = useQuery({ queryKey: ['gmrepo', 'catalog'], retry: false, queryFn: ({ signal }) => getGmrepoCatalog({ signal }),
    staleTime: 0, refetchOnWindowFocus: true });
  const referenceRevision = catalog.data?.provenance.fingerprint || '';
  const request = { subjectId: magId, sourceRevision: revision, revision: referenceRevision };
  const resolved = useQuery({ queryKey: ['gmrepo', 'mag-mapping', request], enabled: !!referenceRevision, retry: false,
    staleTime: 0, refetchOnWindowFocus: true, queryFn: ({ signal }) => getGmrepoMagMapping(request, { signal }) });
  const result = resolved.data;
  const error = catalog.error || resolved.error;
  if (catalog.isFetching || resolved.isFetching) return <LoadingState message="正在核查所属菌属的外部参考…" />;
  if (error) return <ErrorState title="菌属参考读取失败" message={error.message} onRetry={async () => {
    if (catalog.error || error.status === 409) {
      const refreshed = await catalog.refetch();
      if (refreshed.error || refreshed.data?.provenance.fingerprint !== referenceRevision) return;
    }
    await resolved.refetch();
  }} />;
  if (catalog.isPending || resolved.isPending) return <LoadingState message="正在核查所属菌属的外部参考…" />;
  if (result?.subjectType !== 'mag' || result.subjectId !== magId || result.sourceRevision !== revision ||
      result.referenceRevision !== referenceRevision || result.status === 'source_unavailable' || result.status === 'source_version_mismatch') {
    return <ErrorState title="菌属参考核查失败" message={result?.reasons?.[0] || '返回的对象或版本与当前选择不一致。'} onRetry={resolved.refetch} />;
  }
  if (result.status === 'pending') return <div className="evidence-mapping__notice" role="status">
    <span>GMrepo 属级参考正在准备。</span>
    <button type="button" className="analysis-button" onClick={() => resolved.refetch()}>重新核查参考</button>
  </div>;
  const representative = result.representativeMag;
  const mapped = result.status === 'mapped' && result.genus;
  return <>
    {representative && representative !== magId ? <p className="mag-muted">分类对应来自聚类代表 MAG {representative}。</p> : null}
    {mapped ? <h4>所属菌属的外部参考 · {mapped.name}</h4> : result.sourceGenus && <h4>已核对菌属 · {result.sourceGenus}</h4>}
    <EvidenceMappingAction subjectType="mag" subjectId={magId} sourceRevision={revision} referenceRevision={referenceRevision}
      status={mapped ? 'mapped' : result.status === 'mapped' ? 'needs_review' : result.status}
      genusName={mapped?.name} reason={result.reasons[0]}
      context={{ scope, magId, representative, source: 'MAG 分类证据', tab: 'taxonomy' }} onOpen={onOpen} />
    {!mapped && result.status !== 'crosswalk_unavailable' ? <ReferenceDirectoryLink revision={referenceRevision} onOpen={onOpen} /> : null}
  </>;
}

export default function MagExternalReference({ overview, ...props }) {
  const routed = useInRouterContext();
  return <section className="mag-external-reference" aria-label="菌属参考">
    {overview.capabilities.crosswalk && routed ? <MagReferenceResult {...props} /> :
      <EvidenceMappingAction status="needs_review" reason="当前 MAG 发布版本尚未接入 NCBI 分类对应表。" />}
  </section>;
}
