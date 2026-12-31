import { useQuery } from '@tanstack/react-query';
import { listAnalysisRuns } from './runCatalog';

export default function useAnalysisRuns({ includeFeatureCounts = false } = {}) {
  const query = useQuery({
    queryKey: ['analysis-runs', { includeFeatureCounts }],
    queryFn: ({ signal }) => listAnalysisRuns({ signal, includeFeatureCounts }),
  });
  return {
    data: Array.isArray(query.data) ? query.data : [],
    loading: query.isPending,
    error: query.error?.message || null,
    reload: query.refetch,
  };
}
