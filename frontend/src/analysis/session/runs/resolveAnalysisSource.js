import { selectAnalysisRun } from './analysisRunSelection';

export function preferredRunDataset(run, currentDataset) {
  const artifacts = run?.artifacts || [];
  return artifacts.find(artifact => artifact.datasetSlug === currentDataset)?.datasetSlug
    || artifacts.find(artifact => artifact.datasetSlug)?.datasetSlug;
}

export function resolveAnalysisSource(runs, datasets, { runKey, datasetSlug }) {
  const activeRun = selectAnalysisRun(runs, runKey);
  const runDatasetSlugs = new Set(activeRun?.artifacts?.map(artifact => artifact.datasetSlug).filter(Boolean));
  const scopedDatasets = activeRun ? datasets.filter(dataset => runDatasetSlugs.has(dataset.slug)) : datasets;
  const selectedDataset = scopedDatasets.find(dataset => dataset.slug === datasetSlug) || scopedDatasets[0] || null;
  const activeDataset = selectedDataset?.slug || '';
  const activeArtifact = activeRun?.artifacts?.find(artifact => artifact.datasetSlug === activeDataset) || null;
  const descriptionRevision = activeArtifact?.datasetRevision || selectedDataset?.currentRevision || '';
  const datasetSemantics = activeArtifact || (
    selectedDataset?.currentRevision === descriptionRevision ? selectedDataset?.provenance : null
  );
  return { activeRun, scopedDatasets, activeDataset, activeArtifact, selectedDataset, descriptionRevision, datasetSemantics };
}
