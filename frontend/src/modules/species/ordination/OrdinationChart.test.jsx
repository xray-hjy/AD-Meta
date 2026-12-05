import { act, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

const chartProps = vi.hoisted(() => vi.fn());

vi.mock('../../../shared/charts/echarts/CartesianEChart', () => ({
  default: props => {
    chartProps(props);
    return <div data-testid="ordination-echart" />;
  },
}));

vi.mock('../../../shared/charts/viewport/ChartViewportControls', () => ({
  default: ({ zoom }) => <button type="button" onClick={zoom.onFit}>适应视口</button>,
}));

import OrdinationChart from './OrdinationChart';

beforeEach(() => {
  chartProps.mockClear();
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('renders grouped points, data-distribution ellipses and bounded axes', () => {
  render(
    <OrdinationChart
      data={{
        variance: [0.6, 0.2],
        points: [
          { sample: 'AD01', group: 'AD', x: 2, y: 1 },
          { sample: 'NC01', group: 'NC', x: -1, y: -2 },
        ],
        ellipses: [
          { group: 'AD', points: [[1, 0], [2, 1], [1, 0]] },
        ],
      }}
    />
  );
  expect(screen.getByTestId('ordination-echart')).toBeTruthy();
  const option = chartProps.mock.calls.at(-1)[0].option;
  expect(option.xAxis.name).toBe('Axis 1 (60.0%)');
  expect(option.yAxis.name).toBe('Axis 2 (20.0%)');
  expect(option.series).toHaveLength(3);
  expect(option.tooltip.formatter({ data: [2, 1, 'AD01', 'AD'] })).toContain('AD01');
  const hostile = option.tooltip.formatter({
    data: [2, 1, '<img src=x onerror="bad()">', '<svg onload="bad()">'],
  });
  expect(hostile).toContain('&lt;img');
  expect(hostile).toContain('&lt;svg');
  expect(hostile).not.toContain('<img');
  expect(hostile).toContain('<b>');
  const props = chartProps.mock.calls.at(-1)[0];
  expect(props.replaceMerge).toBe('series');
  expect(props.showDataTable).toBe(false);
  expect(screen.getByRole('button', { name: '适应视口' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '导出与复现' })).toBeTruthy();
});

test('explains a PCA with no between-sample variation', () => {
  render(<OrdinationChart data={{
    method: 'PCA',
    projectionStatus: 'not_interpretable_no_between_sample_variation',
    variance: [],
    points: [],
    ellipses: [],
  }} />);
  expect(screen.getByText('当前样本组成没有可解释的样本间变异，无法计算 PCA。')).toBeTruthy();
});

test('shows a rank-one result with a single axis and no ellipse', () => {
  render(<OrdinationChart data={{
    method: 'PCA', ordinationDimensions: 1, variance: [1, 0],
    points: [{ sample: 'AD01', group: 'AD', x: 1, y: 0 }],
  }} />);
  expect(screen.getByText(/仅有一条有效轴/)).toBeVisible();
  const { option } = chartProps.mock.calls.at(-1)[0];
  expect(option.yAxis.show).toBe(false);
  expect(option.tooltip.formatter({ data: [1, 0, 'AD01', 'AD'] })).not.toContain('PC 2');
  expect(screen.queryByRole('button', { name: /分布椭圆/ })).toBeNull();
});

test('replaces stale group series when the analysis scope changes', () => {
  const { rerender } = render(
    <OrdinationChart
      data={{
        points: [
          { sample: 'AD01', group: 'AD', x: 2, y: 1 },
          { sample: 'NC01', group: 'NC', x: -1, y: -2 },
        ],
        ellipses: [],
      }}
    />
  );

  rerender(
    <OrdinationChart
      data={{
        points: [{ sample: 'NC01', group: 'NC', x: -1, y: -2 }],
        ellipses: [],
      }}
    />
  );

  const props = chartProps.mock.calls.at(-1)[0];
  expect(props.replaceMerge).toBe('series');
  expect(props.option.legend.data).toEqual(['NC']);
  expect(props.option.series).toHaveLength(1);
  expect(props.option.series[0].data).toEqual([[-1, -2, 'NC01', 'NC']]);
});

test('renders an empty state without valid points', () => {
  render(<OrdinationChart data={{ points: [] }} />);
  expect(screen.getByText('暂无降维分析数据')).toBeTruthy();
});

test('supplies the resized equal-aspect grid before resizing the renderer', () => {
  let resizeCallback;
  vi.stubGlobal('ResizeObserver', class ResizeObserver {
    constructor(callback) { resizeCallback = callback; }
    observe() {}
    disconnect() {}
  });
  const chart = { isDisposed: () => false, getWidth: () => 800, getHeight: () => 600, resize: vi.fn() };
  render(
    <OrdinationChart
      data={{
        variance: [0.5, 0.25],
        points: [
          { sample: 'AD01', group: 'AD', x: 1, y: 2 },
          { sample: 'NC01', group: 'NC', x: -1, y: -2 },
        ],
        ellipses: [],
      }}
    />,
  );
  const initial = chartProps.mock.calls.at(-1)[0];
  act(() => initial.onChartReady(chart));
  expect(chart.resize).not.toHaveBeenCalled();
  expect(initial.autoResize).toBe(false);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200);
  chart.resize.mockImplementation(() => {
    const { left, width, height } = chartProps.mock.calls.at(-1)[0].option.grid;
    expect(width / height).toBeCloseTo(.5);
    expect(left).toBeGreaterThan(initial.option.grid.left);
  });
  act(() => resizeCallback());
  expect(chart.resize).toHaveBeenCalledExactlyOnceWith({ width: 1200, height: 600 });
  const renderCount = chartProps.mock.calls.length;
  act(() => resizeCallback());
  expect(chartProps.mock.calls).toHaveLength(renderCount);
});

test('rebinds the resize observer across empty and non-empty projections', () => {
  const observers = [];
  vi.stubGlobal('ResizeObserver', class ResizeObserver {
    constructor(callback) {
      this.callback = callback;
      this.observe = vi.fn();
      this.disconnect = vi.fn();
      observers.push(this);
    }
  });

  const { container, rerender } = render(<OrdinationChart data={{ points: [] }} />);
  expect(observers).toHaveLength(0);

  rerender(
    <OrdinationChart
      data={{
        variance: [0.5, 0.25],
        points: [{ sample: 'AD01', group: 'AD', x: 1, y: 2 }],
        ellipses: [],
      }}
    />,
  );

  const surface = container.querySelector('.ordination-chart__surface');
  expect(observers).toHaveLength(1);
  expect(observers[0].observe).toHaveBeenCalledWith(surface);
  expect(screen.getByTestId('ordination-echart')).toBeTruthy();

  rerender(<OrdinationChart data={{ points: [] }} />);
  expect(observers[0].disconnect).toHaveBeenCalledOnce();

  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(640);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(480);
  rerender(
    <OrdinationChart
      data={{
        variance: [0.4, 0.2],
        points: [{ sample: 'NC01', group: 'NC', x: -2, y: -1 }],
        ellipses: [],
      }}
    />,
  );

  const nextSurface = container.querySelector('.ordination-chart__surface');
  expect(observers).toHaveLength(2);
  expect(observers[1].observe).toHaveBeenCalledWith(nextSurface);
  expect(screen.getByTestId('ordination-echart')).toBeTruthy();
  expect(chartProps.mock.calls.at(-1)[0].option.grid.left).toBeGreaterThan(76);
});
