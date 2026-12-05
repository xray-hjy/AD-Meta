import { preferredRunDataset, resolveAnalysisSource } from './resolveAnalysisSource';

const datasets = [
  { slug: 'cohort-a-species', currentRevision: 'a-current' },
  { slug: 'cohort-b-species', currentRevision: 'b-current' },
];
const current = { key: 'run-a', isDefault: true, artifacts: [{ key: 'a-species', datasetSlug: 'cohort-a-species', datasetRevision: 'a-current' }] };
const historicalArtifact = { key: 'b-species', datasetSlug: 'cohort-b-species', datasetRevision: 'b-archived' };
const historical = { key: 'run-b', selectorVisible: false, artifacts: [historicalArtifact] };

test('an explicit historical run scopes datasets and keeps the artifact revision', () => {
  expect(resolveAnalysisSource([current, historical], datasets, { runKey: 'run-b', datasetSlug: 'cohort-a-species' })).toMatchObject({
    activeRun: historical,
    scopedDatasets: [datasets[1]],
    activeDataset: 'cohort-b-species',
    activeArtifact: historicalArtifact,
    descriptionRevision: 'b-archived',
    datasetSemantics: historicalArtifact,
  });
});

test('a run switch retains a bound dataset or selects the first available artifact slug', () => {
  const run = { ...current, artifacts: [{ key: 'attached-track' }, ...current.artifacts, historicalArtifact] };
  expect(preferredRunDataset(run, 'cohort-b-species')).toBe('cohort-b-species');
  expect(preferredRunDataset(run, 'missing-dataset')).toBe('cohort-a-species');
  expect(resolveAnalysisSource([current, historical], datasets, { runKey: 'missing-run', datasetSlug: 'cohort-b-species' }).activeRun).toBe(current);
});
