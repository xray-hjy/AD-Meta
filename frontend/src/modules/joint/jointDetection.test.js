import { expect, test } from 'vitest';
import { detectionRows, detectionStatus, formatDetectionPercent } from './jointDetection';

test('joint detection uses each stratum’s entire paired-sample denominator', () => {
  const points = [
    { group: 'AD', batch: 1, speciesValue: 4, koValue: 6 },
    { group: 'AD', batch: 1, speciesValue: 2, koValue: 0 },
    { group: 'NC', batch: 1, speciesValue: 0, koValue: 1 },
    { group: 'NC', batch: null, speciesValue: 0, koValue: 0 },
  ];
  const rows = detectionRows(points, 'batchGroup');
  const ad = rows.find(row => row.group === 'AD');
  expect(ad.counts).toEqual({ both: 1, speciesOnly: 1, koOnly: 0, neither: 0 });
  expect(formatDetectionPercent(ad.counts.both, ad.points.length)).toBe('50.0%');
  expect(rows.find(row => row.batch === null).counts.neither).toBe(1);
  expect(rows.flatMap(row => row.points)).toHaveLength(points.length);
  expect(detectionRows(points, 'batch').find(row => row.batch === 1).points).toHaveLength(3);
  expect(detectionRows(points, 'group').find(row => row.group === 'NC').points).toHaveLength(2);
  expect(detectionStatus(points[2])).toBe('koOnly');
});
