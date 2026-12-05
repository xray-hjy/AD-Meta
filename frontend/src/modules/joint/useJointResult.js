import { useQuery } from '@tanstack/react-query';
import { fetchJson } from '../../shared/api/client';

export default function useJointResult(runKey, kind, body, enabled, rankingKey) {
  return useQuery({
    queryKey: ['joint-result', kind, runKey, rankingKey, body],
    queryFn: ({ signal }) => fetchJson(`/api/joint/${encodeURIComponent(runKey)}/${kind}`, {
      method: 'POST', body, signal, timeoutMs: 40_000, responseType: kind === 'matrix-raster' ? 'arrayBuffer' : 'json',
    }),
    ...(kind === 'matrix-raster' && { gcTime: 0 }),
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
    placeholderData: (previous, oldQuery) => rankingKey && oldQuery?.queryKey[3] === rankingKey ? previous : undefined,
  });
}
