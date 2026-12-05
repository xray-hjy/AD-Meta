import { useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getGmrepoSpeciesMappings } from './referenceApi';
import { EvidenceContext } from './EvidenceLink';
import EvidenceMappingAction from './EvidenceMappingAction';

export function useSpeciesMappings(items, { runKey, artifactKey, sourceRevision } = {}) {
  const context = useContext(EvidenceContext);
  const subjectIds = [...new Set(items.map(item => String(item.featureId)))].sort();
  const request = {
    runKey: runKey || context?.runKey,
    artifactKey: artifactKey || context?.artifactKey,
    sourceRevision: sourceRevision || context?.sourceRevision,
    subjectIds,
  };
  return useQuery({
    queryKey: ['gmrepo', 'species-mappings', request],
    enabled: !!(request.runKey && request.artifactKey && request.sourceRevision && subjectIds.length),
    queryFn: ({ signal }) => getGmrepoSpeciesMappings(request, { signal }),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}

export function SpeciesMappingNotice({ mappings }) {
  if (mappings.isFetching) return null;
  const pending = Object.values(mappings.data?.items || {}).some(item => item.status === 'pending');
  if (!mappings.isError && !pending) return null;
  return <div className="evidence-mapping__notice" role="status">
    <span>{mappings.isError ? 'GMrepo 属级参考核查失败。' : 'GMrepo 属级参考正在准备。'}</span>
    <button type="button" className="analysis-button" onClick={() => mappings.refetch()}>重新核查参考</button>
  </div>;
}

export default function SpeciesEvidence({ mappings, subjectId, ...link }) {
  const mapping = !mappings.isError && !mappings.isFetching ? mappings.data?.items[subjectId] : null;
  return <EvidenceMappingAction {...link} subjectId={subjectId} referenceRevision={mappings.data?.referenceRevision}
    status={mappings.isFetching ? 'loading' : mapping?.status} genusName={mapping?.genusName}
    reason={mapping?.reason || mappings.error?.message} />;
}
