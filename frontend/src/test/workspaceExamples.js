// Synthetic responses shared by component tests and the isolated layout suite.
const samples = Array.from({ length: 8 }, (_, i) => ({
  sampleCode: 'S' + i, batch: String(1 + i % 2), group: i < 4 ? 'AD' : 'NC', age: 60 + i, sex: i % 4 < 2 ? 'F' : 'M',
}));
const species = [{ id: 'sp1', name: 'Species one' }, { id: 'sp2', name: 'Species two' }];
const kos = [{ id: 'K00001', name: 'K00001' }, { id: 'K00002', name: 'K00002' }];
const scope = { runKey: 'demo', sampleCount: 8, groupCounts: { AD: 4, NC: 4 } };
const context = {
  ...scope, samples, species, kos, cohortKey: 'demo-cohort', runName: 'Demo',
  suggestedSpeciesIds: species.map(x => x.id), suggestedKoIds: kos.map(x => x.id),
  coverage: { species: 9, ko: 8, paired: 8 }, methods: {},
  sources: { species: { datasetSlug: 'species', revision: 'r1' }, ko: { datasetSlug: 'ko', revision: 'r2' } },
};
const metrics = { overall: 1, ad: 1, nc: 1, adjusted: null, groupDifference: 0, coDetected: 8 };
const batches = ['1', '2'].map(batch => ({ ...metrics, batch, sampleCount: 4, groupCounts: { AD: 2, NC: 2 }, omittedSampleCount: 4 }));
const pair = {
  ...scope, ...metrics, species: species[0], ko: kos[0], adjustedSampleCount: 8,
  points: samples.map((s, i) => ({ ...s, speciesValue: i + 1, koValue: i + 2 })),
  detection: { both: 8, speciesOnly: 0, koOnly: 0, neither: 0 },
  diagnostics: { leaveOneBatchOut: batches, withinBatch: batches, removeDoubleZeros: metrics, bothDetectedOnly: metrics, unknownBatchCount: 0 },
};
const plane = { points: samples.map((s, i) => ({ ...s, x: i - 4, y: i % 2 })), explainedVariance: [0.6, 0.2] };
const matrix = { ...scope, species, kos, adjustedSampleCount: 8,
  cells: species.flatMap(s => kos.map(k => ({ ...metrics, speciesId: s.id, koId: k.id }))) };
export const jointResponses = {
  joint: context, pair, matrix,
  ordination: { ...scope, species: plane, ko: plane, alignedKo: plane, alignment: 1 },
  'matrix-ranked': { ...matrix, metric: 'overall', candidateCount: 4, estimableCount: 4, offset: 0, span: 4, density: null },
  'matrix-correlation-overview': { estimableCount: 4, bins: 100, cells: [] },
};

function ditingExample() {
  const samples = Array.from({ length: 8 }, (_, i) => ({ id: 'S' + i, group: i < 4 ? 'AD' : 'NC' }));
  const items = Array.from({ length: 8 }, (_, i) => ({
    id: 'P' + i, name: 'Pathway ' + i, mean: 3.5 + i, values: samples.map((_, index) => i + index),
    groups: { AD: { mean: 1.5 + i, median: 1.5 + i, detected: i ? 4 : 3, count: 4 },
      NC: { mean: 5.5 + i, median: 5.5 + i, detected: 4, count: 4 } },
    effect: -1, ci: [-1, -0.6], pValue: 0.04, qValue: 0.7,
  }));
  return { samples, items, preprocessing: { standardKoCount: 4, additionalFunctionalGenes: [] } };
}
export const ditingResponse = ditingExample();
