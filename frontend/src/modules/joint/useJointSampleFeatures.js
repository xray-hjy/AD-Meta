import { useQuery } from '@tanstack/react-query';
import { fetchJson } from '../../shared/api/client';

export default function useJointSampleFeatures(runKey, sampleCode, enabled = true) {
  return useQuery({
    queryKey: ['joint', 'sample-features', runKey, sampleCode],
    queryFn: ({ signal }) => fetchJson(
      `/api/joint/${encodeURIComponent(runKey)}/sample-features?${new URLSearchParams({ sampleCode })}`, { signal },
    ),
    enabled: enabled && Boolean(runKey && sampleCode),
    staleTime: 10 * 60_000,
    retry: false,
  });
}
