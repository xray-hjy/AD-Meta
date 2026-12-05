import { expect, test, vi } from 'vitest';
import { scatterSelectionSeries } from './scatterSelection';

vi.mock('echarts/core', () => ({ format: { getTextRect: () => ({ width: 6 }) } }));

test('draws an overlapped selection once above the other points and keeps guides on the base series', () => {
  const point = { id: 'A', value: [1, 2, 'A'] };
  const overlap = { id: 'B', value: [1, 2, 'B'] };
  const series = { id: 'samples', name: 'AD', type: 'scatter', z: 6, markLine: { data: [] }, data: [point, overlap] };
  const [base, halo, top] = scatterSelectionSeries(series, point, { color: 'gold', label: 'A' });
  expect(base.data).toEqual([overlap]);
  expect(base.markLine).toBe(series.markLine);
  expect(halo).toMatchObject({ name: 'AD', silent: true, z: 7, data: [[1, 2]] });
  expect(top).toMatchObject({ name: 'AD', z: 8, data: [{ id: 'A', itemStyle: { opacity: 1 } }] });
  expect(top.markLine).toBeUndefined();
  expect(scatterSelectionSeries(series, null)).toEqual([series]);
});

test('keeps the selection label within the plot and hides offscreen halos', () => {
  const point = { id: 'A', value: [1, 2] };
  const [, halo] = scatterSelectionSeries({ data: [point] }, point, { color: 'gold', label: 'A' });
  const grid = { coordSys: { x: 10, y: 10, width: 120, height: 60 } };
  const marker = halo.renderItem(grid, { coord: () => [130, 10] });
  const [, { shape }, label] = marker.children;
  expect(shape.x + shape.width).toBeLessThan(130);
  expect(shape.y).toBeGreaterThan(10);
  expect(label.style.text).toBe('A');
  expect(halo.renderItem(grid, { coord: () => [131, 10] })).toBeUndefined();
});
