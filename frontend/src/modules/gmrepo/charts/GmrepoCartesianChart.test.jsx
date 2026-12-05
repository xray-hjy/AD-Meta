import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import GenusDistributionChart from '../genera/GenusDistributionChart';
import ReferenceChart from './ReferenceChart';

const { chartProps, resize } = vi.hoisted(() => ({ chartProps: vi.fn(), resize: vi.fn() }));

vi.mock('../../../shared/charts/echarts/CartesianEChart', async () => {
  const { useImperativeHandle } = await import('react');
  return {
    default: function TestChart({ ref, ...props }) {
      useImperativeHandle(ref, () => ({ getEchartsInstance: () => ({ resize }) }));
      chartProps(props);
      return <div role="img" aria-label={props.ariaLabel} />;
    },
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test('reference and genus charts share the SVG host while retaining their options and heights', () => {
  const onObserve = vi.fn(), onDisconnect = vi.fn();
  let onResize;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback) { onResize = callback; }
    observe(element) { onObserve(element); }
    disconnect() { onDisconnect(); }
  });

  const cohorts = [{ projectId: 'PRJ1', plotReadyRuns: 7, adRuns: 5, ncRuns: 2 }];
  const reference = plotReadyRuns => <ReferenceChart kind="cohorts" title="队列质量"
    data={{ counts: { plotReadyRuns }, cohorts }} />;
  const { rerender } = render(reference(0));
  expect(screen.getByText(/当前范围内有 0 个 Run/)).toBeVisible();
  expect(chartProps).not.toHaveBeenCalled();

  rerender(reference(7));
  const host = screen.getByRole('img', { name: '队列质量' }).parentElement;
  expect(onObserve).toHaveBeenCalledWith(host);
  Object.defineProperty(host, 'clientWidth', { value: 480 });
  const options = chartProps.mock.lastCall[0];
  expect(options).toMatchObject({ opts: { renderer: 'svg' }, notMerge: true, showDataTable: false, style: { height: 178 } });
  expect(options.option.series[0]).toMatchObject({ name: 'AD', data: [5] });
  options.onChartReady({ resize });
  onResize();
  expect(resize.mock.calls).toEqual([[{ width: 480 }], [{ width: 480 }]]);

  rerender(<GenusDistributionChart transform="log" data={{ cohort: 'PRJ1', genus: { name: 'Bacteroides' }, boxes: [], points: [] }} />);
  expect(onDisconnect).toHaveBeenCalledOnce();
  expect(screen.getByRole('img', { name: 'PRJ1 Bacteroides AD/NC 菌属丰度分布' })).toBeVisible();
  const distribution = chartProps.mock.lastCall[0];
  expect(distribution).toMatchObject({ opts: { renderer: 'svg' }, style: { height: 380 } });
  expect(distribution.option.yAxis.name).toBe('log10(丰度 % + 1)');
});
