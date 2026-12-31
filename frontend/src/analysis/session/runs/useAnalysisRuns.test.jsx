import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';
import { fetchJson } from '../../../shared/api/client';
import useAnalysisRuns from './useAnalysisRuns';

vi.mock('../../../shared/api/client', () => ({ fetchJson: vi.fn() }));

test('navigation requests the lightweight catalog and does not mask a subsequent full request', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const wrapper = ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const thin = [{ key: 'r', artifacts: [{ importedFeatureCount: 7 }] }];
  const full = [{ key: 'r', artifacts: [{ importedFeatureCount: 7, featureCount: 5 }] }];
  fetchJson.mockResolvedValueOnce(thin).mockResolvedValueOnce(full);
  const { result, rerender, unmount } = renderHook(options => useAnalysisRuns(options), { wrapper });
  await waitFor(() => expect(result.current.data).toEqual(thin));
  expect(fetchJson).toHaveBeenCalledWith('/api/analysis-runs?includeFeatureCounts=false', { signal: expect.anything() });
  rerender({ includeFeatureCounts: true });
  await waitFor(() => expect(result.current.data).toEqual(full));
  expect(fetchJson).toHaveBeenCalledWith('/api/analysis-runs', { signal: expect.anything() });
  rerender({ includeFeatureCounts: false });
  expect(result.current.data).toEqual(thin);
  expect(fetchJson).toHaveBeenCalledTimes(2);
  unmount();
  client.clear();
});
