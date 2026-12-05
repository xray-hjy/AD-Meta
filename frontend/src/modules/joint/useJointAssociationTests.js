import { useQuery } from '@tanstack/react-query';
import { fetchJson } from '../../shared/api/client';

export default function useJointAssociationTests(runKey, enabled = true) {
  return useQuery({
    queryKey: ['joint-association-tests', runKey],
    queryFn: ({ signal }) => fetchJson(`/api/joint/${encodeURIComponent(runKey)}/association-tests`, { signal, timeoutMs: 120_000 }),
    enabled, staleTime: Infinity, retry: false,
  });
}
