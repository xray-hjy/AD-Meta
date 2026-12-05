export function getSelectableRuns(runs) {
  return runs.filter(run => run.selectorVisible !== false);
}

export function formatAnalysisVersionLabel(run) {
  if (run.versionStatus === 'current') return `${run.name}（当前）`;
  if (run.versionStatus === 'historical') return `${run.name}（历史）`;
  return run.name;
}

export function selectAnalysisRun(runs, requestedKey) {
  return runs.find(run => run.key === requestedKey)
    || runs.find(run => run.isDefault && run.selectorVisible !== false)
    || getSelectableRuns(runs)[0]
    || null;
}
