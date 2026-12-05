import { useQuery } from '@tanstack/react-query';
import { listDatasets } from './datasets';

export default function useDatasets(enabled = true) {
  const query = useQuery({
    queryKey: ['datasets'],
    queryFn: ({ signal }) => listDatasets({ signal }),
    enabled,
  });
  return {
    data: Array.isArray(query.data) ? query.data : [],
    loading: query.isPending,
    error: query.error?.message || null,
    reload: query.refetch,
  };
}
