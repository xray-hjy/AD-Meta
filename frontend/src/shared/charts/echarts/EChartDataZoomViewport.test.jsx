import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import EChartDataZoomViewport from './EChartDataZoomViewport';
import renderEChartPreview from './renderEChartPreview';

vi.mock('./renderEChartPreview', () => ({ default: vi.fn(() => 'data:image/svg+xml,test') }));

function Canvas({ style }) {
  return <div data-testid="surface" style={style} />;
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.mocked(renderEChartPreview).mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test.each([['x', 1260], ['both', 390]])('the %s preview floats above the slider without changing the canvas at %ipx', async (axis, width) => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  const option = {
    grid: { left: 90, right: 45 }, xAxis: { data: ['a', 'b'] }, yAxis: {},
    series: [{ type: axis === 'x' ? 'bar' : 'heatmap' }],
    dataZoom: [{ type: 'slider', height: 32, bottom: 18 }, { type: 'inside' }],
  };
  const { container } = render(<EChartDataZoomViewport chart={Canvas} option={option}
    navigationAxis={axis} minWidth={720} />);
  const layout = container.querySelector('.echart-data-zoom-viewport__layout');
  const dock = layout.querySelector('.chart-navigation-dock');
  const canvas = screen.getByTestId('surface');
  const expectedWidth = Math.max(720, width) + 'px';
  expect(layout).toHaveAttribute('data-navigation-placement', 'overlay');
  expect(dock).toHaveAttribute('data-axis', axis);
  expect(dock).toHaveStyle({ bottom: '60px' });
  expect(canvas).toHaveStyle({ width: expectedWidth });
  expect(renderEChartPreview).not.toHaveBeenCalled();
  const expand = () => fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  expand();
  await waitFor(() => expect(renderEChartPreview).toHaveBeenCalledTimes(1));
  expect(canvas).toHaveStyle({ width: expectedWidth });
  expect(layout.style.paddingInlineEnd).toBe('');
  expect(layout.style.paddingBlockEnd).toBe('');
  fireEvent.click(screen.getByRole('button', { name: '收起全局预览' }));
  expect(canvas).toHaveStyle({ width: expectedWidth });
  expand();
  expect(renderEChartPreview).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('surface')).toBe(canvas);
});
