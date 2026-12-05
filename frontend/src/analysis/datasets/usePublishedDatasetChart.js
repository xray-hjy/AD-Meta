import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getPublishedDatasetChart } from './datasets';

export function publishedDatasetChartOptions(slug, chartType) {
  return {
    queryKey: ['chart', slug, chartType],
    queryFn: ({ signal }) => getPublishedDatasetChart(slug, chartType, { signal }),
  };
}

export default function usePublishedDatasetChart(slug, chartType, enabled = true) {
  const query = useQuery({
    ...publishedDatasetChartOptions(slug, chartType),
    enabled: Boolean(enabled && slug && chartType),
    placeholderData: keepPreviousData,
  });
  return {
    data: query.data || null,
    loading: Boolean(enabled && slug && chartType) && query.isPending,
    fetching: query.isFetching,
    error: query.error?.message || null,
    requestKey: slug && chartType ? `${slug}:${chartType}` : null,
    reload: query.refetch,
  };
}
