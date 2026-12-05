import { useQuery } from '@tanstack/react-query';
import { listScopedAnalysisFeatures } from './scopeApi';

export default function useScopedFeatures(runKey, artifactKey, request, enabled = true) {
  const query = useQuery({
    queryKey: ['analysis-features', runKey, artifactKey, request],
    queryFn: ({ signal }) => listScopedAnalysisFeatures(runKey, artifactKey, request, { signal }),
    enabled: Boolean(enabled && runKey && artifactKey),
    staleTime: request.gmrepoReferenceStatus ? 0 : 15 * 60_000,
    gcTime: 60 * 60_000,
    placeholderData: previous => previous,
  });
  return {
    data: query.data || null,
    loading: query.isPending,
    fetching: query.isFetching,
    placeholder: query.isPlaceholderData,
    error: query.error?.message || null,
    retry: query.refetch,
  };
}
