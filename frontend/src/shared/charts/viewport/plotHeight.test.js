import { comparisonHeight, pathwayHeight, rowViewport } from './plotHeight';

test('uses row density between the viewport floor and ceiling', () => {
  const height = count => rowViewport(count, { chrome: 100, row: 40, min: 300, max: 700, preferred: '60dvh' });
  expect(height(1)).toBe('clamp(300px, 60dvh, 300px)');
  expect(height(10)).toBe('clamp(300px, 60dvh, 500px)');
  expect(height(500)).toBe('clamp(300px, 60dvh, 700px)');
});

test('changes the comparison limit with the category axis, series and mark type', () => {
  const bars = { count: 10, series: 2, vertical: false, line: false };
  expect(comparisonHeight(bars)).toMatch(/572px\)$/);
  expect(comparisonHeight({ ...bars, series: 1 })).toMatch(/462px\)$/);
  expect(comparisonHeight({ ...bars, vertical: true })).toMatch(/820px\)$/);
  expect(comparisonHeight({ ...bars, vertical: true, line: true })).toMatch(/680px\)$/);
});

test('reserves additional room for distribution ridges and caps dense matrices', () => {
  expect(pathwayHeight('ridge', 6)).toMatch(/736px\)$/);
  expect(pathwayHeight('heatmap', 6)).toMatch(/392px\)$/);
  expect(pathwayHeight('heatmap', 1000)).toMatch(/760px\)$/);
  expect(pathwayHeight('significance', 1000)).toMatch(/680px\)$/);
});
