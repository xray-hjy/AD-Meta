import { createHeatmapColorScale, numericHeatmapOption } from './heatmapPresentation';

test('the shared numeric template preserves scale bounds and the source cell', () => {
  const formatter = ({ data }) => data.raw;
  const data = [{ value: [0, 0, 0], raw: 0 }];
  const colors = ['#001133', '#ffffff', '#551122'];
  const annotation = { type: 'custom', data: [{ group: 'AD' }] };
  const option = {
    aria: { enabled: true, label: { description: '数值矩阵' } },
    tooltip: { formatter, show: false },
    visualMap: { min: -3, max: 3, dimension: 2, inRange: { color: colors } },
    series: [{ type: 'heatmap', data }, annotation],
  };
  const presented = numericHeatmapOption(option, { grid: true });
  expect(presented.visualMap).toMatchObject({ min: -3, max: 3, orient: 'horizontal', seriesIndex: 0, inRange: { color: colors } });
  expect(presented.aria).toEqual({ enabled: true, label: { description: '数值矩阵' }, decal: { show: false } });
  expect(presented.tooltip).toMatchObject({ formatter, show: false });
  expect(presented.series[0]).toMatchObject({ itemStyle: { borderWidth: 0 } });
  expect(presented.series[0].data).toBe(data);
  expect(presented.series[1]).toBe(annotation);
  expect(presented.series[2]).toMatchObject({ id: 'heatmap-cell-grid', silent: true });
  expect(numericHeatmapOption(option).series).toHaveLength(2);
});

test('numeric zero follows the chosen scale in both sequential and diverging modes', () => {
  const colors = ['#001133', '#ffffff', '#551122'];
  expect(createHeatmapColorScale({ colors, min: 0, max: 1 })(0)).toBe('rgb(0, 17, 51)');
  expect(createHeatmapColorScale({ colors, min: -3, max: 3 })(0)).toBe('rgb(255, 255, 255)');
});
