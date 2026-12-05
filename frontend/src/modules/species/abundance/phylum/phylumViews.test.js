import { buildPhylumOption, phylumPaletteOptions, precise, shownSamples } from './phylumViews';
const data = { semantics: { abundanceScale: 'relative_abundance', groupCounts: { AD: 1, NC: 1 } },
  items: [{ feature: 'Rare', values: { AD: 1e-10, NC: 2e-10 } }, { feature: 'Main', values: { AD: .3, NC: .4 } }],
  series: [{ key: 'AD', group: 'AD', label: 'AD' }, { key: 'NC', group: 'NC', label: 'NC' }],
  samples: [{ sample: '<img>', group: 'AD', values: { Rare: 1e-10, Main: .3 } }, { sample: 'NC1', group: 'NC', values: { Rare: 2e-10, Main: .4 } }] };

test('tiny values remain nonzero and colors are stable across views', () => {
  expect(precise(1e-10)).not.toBe('0');
  const stacked = buildPhylumOption(data, 'stacked');
  const samples = buildPhylumOption(data, 'samples');
  expect(stacked.series[0].itemStyle.color).toBe(samples.series[0].itemStyle.color);
  expect(samples.series[0].itemStyle.color).toBe(phylumPaletteOptions('samples', true)[0].colors[0].toLowerCase());
  expect(stacked.series[0].data[0]).toBe(1e-8);
});

test('stacked relative-abundance axes stop at 100% around the nominal total and retain larger source totals', () => {
  const sample = { sample: 'S1', group: 'AD', values: { Rare: .6, Main: .400001 } };
  const nearNormal = { ...data, samples: [sample] };
  const samples = buildPhylumOption(nearNormal, 'samples');
  expect(samples.yAxis).toMatchObject({ max: 100, interval: 20 });
  expect(samples.series.reduce((sum, series) => sum + series.data[0], 0)).toBeCloseTo(100.0001);
  expect(buildPhylumOption(data, 'stacked').yAxis.max).toBe(100);
  const aboveNormal = { ...nearNormal, samples: [{ ...sample, values: { Rare: .6, Main: .43 } }] };
  expect(buildPhylumOption(aboveNormal, 'samples').yAxis.max).toBe(103);
  expect(buildPhylumOption({ ...aboveNormal, semantics: {} }, 'samples').yAxis.max).toBeUndefined();
});

test('each stacked palette assigns one distinct color per phylum across views and low-abundance merges', () => {
  const items = Array.from({ length: 19 }, (_, index) => ({ feature: `Phylum ${index}`, values: { AD: .01, NC: .01 } }));
  const merged = { feature: 'Other', values: { AD: .02, NC: .02 } };
  const result = { ...data, items, sourceItems: items };
  const mergedResult = { ...result, items: [...items.slice(0, 17), merged] };
  const colors = option => option.series.map(series => series.itemStyle.color);
  for (const accessible of [false, true]) {
    for (const palette of phylumPaletteOptions('stacked', accessible, 19)) {
      const grouped = colors(buildPhylumOption(result, 'stacked', { palette, accessible }));
      expect(new Set(grouped).size).toBe(19);
      expect(colors(buildPhylumOption(result, 'samples', { palette, accessible }))).toEqual(grouped);
      const afterMerge = colors(buildPhylumOption(mergedResult, 'stacked', { palette, accessible }));
      expect(afterMerge.slice(0, 17)).toEqual(grouped.slice(0, 17));
      expect(new Set(afterMerge).size).toBe(18);
    }
  }
});

test('heatmap log affects color only; hover returns raw abundance and escapes sample labels', () => {
  const heatmap = buildPhylumOption(data, 'heatmap', { heatTransform: 'log' });
  expect(heatmap.visualMap.dimension).toBe(2);
  expect(heatmap.aria.decal.show).toBe(false);
  const point = heatmap.series[0].data[0];
  expect(point[2]).toBe(Math.log10(1 + 1e-8));
  expect(point[3]).toBe(1e-8);
  const hover = heatmap.series[0].tooltip.formatter({ value: point });
  expect(hover).toContain('&lt;img&gt;');
  expect(hover).not.toContain('<img>');
});

test('mean differences use percentage points without inference claims', () => {
  const option = buildPhylumOption(data, 'difference');
  expect(option.series[0].data[1][0]).toBeCloseTo(-10);
  expect(option.xAxis.name).toContain('百分点 pp');
  expect(option.series[0].tooltip.formatter({ value: [-10, 'Main'] })).toContain('不代表统计显著性');
});

test('sample browsing retains original objects and sorting never mutates input', () => {
  const before = JSON.stringify(data.samples);
  expect(shownSamples(data, 'abundance', 'Main')).toHaveLength(2);
  expect(JSON.stringify(data.samples)).toBe(before);
});
