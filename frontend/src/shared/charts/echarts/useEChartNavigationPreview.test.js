import { act, renderHook } from '@testing-library/react';
import { vi } from 'vitest';
import useEChartNavigationPreview from './useEChartNavigationPreview';

afterEach(() => vi.useRealTimers());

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
