import { hideEmptyHeatmapAxes, MISSING_MATRIX_VALUE as missing } from './jointHeatmapData';

const axes = { species: ['a', 'b', 'c'], ko: ['x', 'y', 'z'] };

test('keeps zero and partial rows and drops only wholly missing axes in their original order', () => {
  const buffer = Int16Array.of(0, missing, missing, missing, missing, missing, missing, missing, -1400).buffer;
  const details = Array.from({ length: 9 }, (_, index) => ({ index }));
  const result = hideEmptyHeatmapAxes({ axes, buffer, details });
  expect(result.axes).toEqual({ species: ['a', 'c'], ko: ['x', 'z'] });
  expect(new Int16Array(result.buffer)).toEqual(Int16Array.of(0, missing, missing, -1400));
  expect(result.details).toEqual([details[0], details[2], details[6], details[8]]);
  expect(new Int16Array(buffer)[8]).toBe(-1400);
});

test('leaves matrices with a usable cell on every axis untouched', () => {
  const matrix = { axes, buffer: Int16Array.of(0, missing, missing, missing, 400, missing, missing, missing, 100).buffer };
  expect(hideEmptyHeatmapAxes(matrix)).toBe(matrix);
});

test('can hide every axis when the selected metric has no results', () => {
  const result = hideEmptyHeatmapAxes({ axes, buffer: new Int16Array(9).fill(missing).buffer });
  expect(result.axes).toEqual({ species: [], ko: [] });
  expect(result.buffer.byteLength).toBe(0);
});
