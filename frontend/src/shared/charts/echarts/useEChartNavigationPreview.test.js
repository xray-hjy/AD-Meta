import { act, renderHook } from '@testing-library/react';
import { vi } from 'vitest';
import useEChartNavigationPreview from './useEChartNavigationPreview';

afterEach(() => vi.useRealTimers());

test('floating previews capture on demand and never reuse a different chart selection', () => {
  vi.useFakeTimers();
  const chart = {
    isDisposed: () => false, getWidth: () => 800, getHeight: () => 600,
    getZr: () => ({ painter: { getType: () => 'svg' }, storage: { getDisplayList: () => [] } }),
    getDataURL: vi.fn().mockReturnValueOnce('first').mockReturnValueOnce('second'),
    on: vi.fn(), off: vi.fn(),
  };
  const { rerender, result } = renderHook(({ open, key }) => useEChartNavigationPreview(chart, open, key),
    { initialProps: { open: false, key: 1 } });
  const flush = () => act(() => vi.runOnlyPendingTimers());
  flush();
  expect(chart.on).not.toHaveBeenCalled();
  rerender({ open: true, key: 1 });
  flush();
  expect(result.current).toBe('first');
  rerender({ open: false, key: 1 });
  expect(result.current).toBeNull();
  rerender({ open: true, key: 1 });
  flush();
  expect(result.current).toBe('first');
  expect(chart.getDataURL).toHaveBeenCalledTimes(1);
  rerender({ open: false, key: 2 });
  rerender({ open: true, key: 2 });
  expect(result.current).toBeNull();
  flush();
  expect(result.current).toBe('second');
});

test('reuses the overview on hover and refreshes after content or size changes', () => {
  vi.useFakeTimers();
  const shape = { hoverState: 0 };
  const chart = {
    isDisposed: () => false,
    getWidth: () => 1200,
    getHeight: vi.fn(() => 6000),
    getZr: () => ({ painter: { getType: () => 'canvas' }, storage: { getDisplayList: () => [shape] } }),
    getDataURL: vi.fn(() => 'preview'),
    on: vi.fn(),
    off: vi.fn(),
  };
  const { rerender, unmount } = renderHook(key => useEChartNavigationPreview(chart, true, key), { initialProps: 1 });
  const finish = () => act(() => {
    chart.on.mock.calls.at(-1)[1]();
    vi.runOnlyPendingTimers();
  });
  finish();
  const { pixelRatio } = chart.getDataURL.mock.calls[0][0];
  expect(1200 * pixelRatio).toBeGreaterThan(100);
  expect(1200 * 6000 * pixelRatio ** 2).toBeLessThanOrEqual(320 * 420 + 1);
  shape.hoverState = 2;
  finish();
  shape.hoverState = 0;
  finish();
  expect(chart.getDataURL).toHaveBeenCalledTimes(1);

  chart.getHeight.mockReturnValue(8000);
  finish();
  expect(chart.getDataURL).toHaveBeenCalledTimes(2);
  rerender(2);
  shape.hoverState = 1;
  finish();
  expect(chart.getDataURL).toHaveBeenCalledTimes(2);
  shape.hoverState = 0;
  finish();
  expect(chart.getDataURL).toHaveBeenCalledTimes(3);
  unmount();
  expect(chart.off).toHaveBeenLastCalledWith('finished', chart.on.mock.calls.at(-1)[1]);
});
