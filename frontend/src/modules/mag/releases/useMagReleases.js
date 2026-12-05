import { useQuery } from '@tanstack/react-query';
import { getMagReleases } from './magReleaseApi';

export default function useMagReleases(activeDataset) {
  return useQuery({ queryKey: ['mag', 'releases', activeDataset], enabled: Boolean(activeDataset),
    queryFn: ({ signal }) => getMagReleases(activeDataset, { signal }) });
}
