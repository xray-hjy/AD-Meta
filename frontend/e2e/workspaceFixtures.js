import { ditingResponse, jointResponses } from '../src/test/workspaceExamples.js';

// Layout tests only. The minimal SQLite seed does not include optional releases.
// Use a wide matrix for the compact heatmap's height limit.
const samples = Array.from({ length: 192 }, (_, i) => ({
  sampleId: 'S' + i, disease: i < 96 ? 'AD' : 'NC', batch: String(i % 2 + 1),
}));
const items = Array.from({ length: 16 }, (_, i) => ({
  magId: 'M' + i, label: 'M' + i, taxonomy: {}, quality: {}, lengthBp: 1000,
  adMeanPercent: 2, ncMeanPercent: 1, qValue: 0.1,
}));
const values = samples.map(sample => items.map(() => sample.disease === 'AD' ? 2 : 1));
const provenance = {
  datasetKey: 'demo', version: 'demo', analysisVersion: 'fixture', dataFingerprint: 'fixture', requestFingerprint: 'demo',
  sampleCount: samples.length, groupCounts: { AD: 96, NC: 96 }, magCount: items.length, testedFeatureCount: items.length,
  filters: { abundanceThresholdPercent: 0 }, sampleIds: samples.map(s => s.sampleId), sources: [], warnings: [],
};
const mag = {
  datasets: { items: [{ key: 'demo', name: 'UI fixture', release: 'fixture', communityResults: {
    species: { datasetSlug: 'ad-nc-species' }, ko: { datasetSlug: 'ad-nc-ko-abundance' },
  } }] },
  'datasets/demo/releases': { items: [{ key: 'fixture', createdAt: '2026-10-20', isCurrent: true }] },
  overview: { provenance, batches: [], capabilities: { metabolism: true },
    options: { genders: ['F', 'M'], batches: ['1', '2'], ageMin: 60, ageMax: 67 } },
  features: { provenance, items, total: items.length },
  catalog: { provenance, scopeKind: 'catalog', items, total: items.length },
  heatmap: { provenance, features: items, magIds: items.map(item => item.magId), samples, values,
    displayValues: values.map(row => row.map(v => Math.log10(1 + v))), selection: '丰度概览',
    settings: { colorMode: 'abundance' }, warnings: [], methods: {}, constantMagIds: [],
    selectionAudit: { sourceCount: items.length, matchedCount: items.length, displayedCount: items.length, omittedCount: 0, exclusions: [] } },
  'functions/overview': { items, namespaces: [], report: { distill: { differingRows: 0, differingCells: 0 },
    namespaces: { kofam_ko: { featureCount: 1 } } }, themes: [] },
  'functions/features': { items: [], total: 0 },
  'functions/themes/butyrate': { mags: items, features: [], values: [], methods: { meaning: 'UI fixture' },
    selection: { catalogMags: items.length, matchedMags: items.length, matchedFeatures: 0, shownMags: items.length, shownFeatures: 0 },
    theme: { label: '丁酸相关酶', description: '', definitionVersion: 'v', source: 'test' } },
};

// With few samples the width-based scale alone would stretch two rows to 720 px.
export const compactHeatmap = {
  ...mag.heatmap,
  provenance: { ...provenance, sampleCount: 8, sampleIds: samples.slice(0, 8).map(s => s.sampleId),
    groupCounts: { AD: 8, NC: 0 } },
  features: items.slice(0, 2), magIds: items.slice(0, 2).map(item => item.magId),
  samples: samples.slice(0, 8),
  values: values.slice(0, 8).map(row => row.slice(0, 2)),
  displayValues: mag.heatmap.displayValues.slice(0, 8).map(row => row.slice(0, 2)),
  selectionAudit: { ...mag.heatmap.selectionAudit, displayedCount: 2, omittedCount: items.length - 2 },
};

export async function installWorkspaceFixtures({ page }) {
  await page.route(/\/api\/(joint|mag)(?:[/?]|$)/, route => {
    const path = new URL(route.request().url()).pathname;
    const data = path.startsWith('/api/joint') ? jointResponses[path.split('/').at(-1)] : mag[path.slice('/api/mag/'.length)];
    return data ? route.fulfill({ json: data }) : route.continue();
  });
  await page.route('**/diting/pathways', route => route.fulfill({ json: ditingResponse }));
}
