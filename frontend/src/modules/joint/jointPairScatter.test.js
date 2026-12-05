import { expect, test } from 'vitest';
import { buildPairScatter } from './jointPairScatter';

const points = [
  { sampleCode: 'ad-zero', group: 'AD', speciesValue: 0, koValue: 0 },
  { sampleCode: 'nc-zero', group: 'NC', speciesValue: 0, koValue: 0 },
  { sampleCode: 'ko-only', group: 'AD', speciesValue: 0, koValue: 5 },
  { sampleCode: 'both', group: 'NC', speciesValue: 1, koValue: 2 },
];

test('counts samples separately from tied positions on either abundance scale', () => {
  for (const log of [false, true]) {
    const scatter = buildPairScatter(points, { log });
    expect(scatter.entries).toHaveLength(4);
    expect(scatter.coordinateCount).toBe(3);
    expect(scatter.entries[0].value.slice(0, 2)).toEqual([0, 0]);
    expect(scatter.entries[0].overlap).toEqual({ AD: 1, NC: 1 });
  }
});

test('filtering to co-detected samples keeps ranks from the full scope', () => {
  const scatter = buildPairScatter(points, { ranked: true, detectedOnly: true });
  expect(scatter.coordinateCount).toBe(1);
  expect(scatter.entries.map(entry => entry.value)).toEqual([[4, 3, 'both']]);
});
