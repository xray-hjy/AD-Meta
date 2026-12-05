import { magPhylumComposition, magPhylumPlot, magQualityPlot, magUnitPlot } from './jointMagEvidencePlots';

const catalog = { total: 4, items: [
  { magId: 'a', taxonomy: { phylum: 'Bacillota' } },
  { magId: 'b', taxonomy: { phylum: 'Bacillota' } },
  { magId: 'c', taxonomy: { phylum: 'Bacteroidota' } },
  { magId: 'd', taxonomy: null, quality: { completenessPercent: 93, contaminationPercent: 0 } },
] };
const carrier = { magId: 'a', geneCount: 7, completenessPercent: 99, contaminationPercent: 0 };
const carriers = { total: 1, testFamily: 4, items: [carrier] };

test('phylum composition preserves zeros and uses the full catalog as the denominator', () => {
  const composition = magPhylumComposition(catalog, carriers);
  expect(composition.tiers).toEqual([0, 7]);
  expect(composition.rows.find(row => row.phylum === 'Bacillota')).toMatchObject({ total: 2, annotated: 1 });
  expect(composition.items.find(row => row.magId === 'd')).toMatchObject({
    phylum: '门级未登记', geneCount: 0, completenessPercent: 93, contaminationPercent: 0,
  });
  const { option } = magPhylumPlot(composition);
  expect(option.series[0].data).toEqual(expect.arrayContaining([
    { name: 'Bacillota', geneCount: 0, value: .5 },
    { name: 'Bacteroidota', geneCount: 0, value: 1 },
  ]));
});

test('a release with no annotations still has a phylum composition and rejects mismatched catalogs', () => {
  expect(magPhylumComposition(catalog, { ...carriers, items: [], total: 0 }).tiers).toEqual([0]);
  expect(() => magPhylumComposition(catalog, { ...carriers, testFamily: 5 })).toThrow('目录与注释结果不一致');
});

test('unit dots carry each MAG identity and the quality plot includes measured zero pollution', () => {
  const items = [carrier, { magId: 'b', geneCount: 7, completenessPercent: null }];
  expect(magUnitPlot(items, 'b').option.series[0].data).toMatchObject([{ id: 'a' }, { id: 'b', symbolSize: 12 }]);
  const plot = magQualityPlot(items);
  expect(plot.observedCount).toBe(1);
  expect(plot.option.series[0].data).toMatchObject([{ id: 'a', value: [99, 0] }]);
});
