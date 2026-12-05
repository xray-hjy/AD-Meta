import { act, renderHook } from '@testing-library/react';
import { fetchJson } from '../../../shared/api/client';
import useOrdinationFilterPreview from './useOrdinationFilterPreview';

vi.mock('../../../shared/api/client', () => ({ fetchJson: vi.fn() }));

test('switching run and artifact cancels the previous filter preview', async () => {
  vi.useFakeTimers();
  try {
    let finishOldPreview;
    fetchJson.mockImplementationOnce(() => new Promise(resolve => { finishOldPreview = resolve; }));
    fetchJson.mockResolvedValueOnce({ rows: ['new'] });
    const request = { scope: { mode: 'cohort' }, topN: 10, parameters: { filterPreset: 'top_n' } };
    const { result, rerender } = renderHook(({ runKey, artifactKey }) => (
      useOrdinationFilterPreview(runKey, artifactKey, 'pca', JSON.stringify(request))
    ), { initialProps: { runKey: 'old', artifactKey: 'old-matrix' } });
    await act(async () => vi.advanceTimersByTimeAsync(250));
    const [oldPath, oldOptions] = fetchJson.mock.calls[0];
    expect(oldPath).toBe('/api/analysis-runs/old/artifacts/old-matrix/ordinations/pca/preview');
    expect(oldOptions.signal.aborted).toBe(false);

    rerender({ runKey: 'new', artifactKey: 'new-matrix' });
    expect(oldOptions.signal.aborted).toBe(true);
    expect(result.current.preview).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(fetchJson.mock.calls[1]).toEqual(['/api/analysis-runs/new/artifacts/new-matrix/ordinations/pca/preview',
      expect.objectContaining({ method: 'POST', body: request })]);
    expect(result.current.preview.result).toEqual({ rows: ['new'] });

    await act(async () => { finishOldPreview({ rows: ['old'] }); });
    expect(result.current.preview.result).toEqual({ rows: ['new'] });
  } finally {
    vi.useRealTimers();
  }
});
