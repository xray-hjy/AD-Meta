import { useMemo } from 'react';
import { getAvailableCharts } from './chartRegistry';

export default function useActiveChart(summary, requestedChart, { featureKind, featureLabel }) {
  const charts = useMemo(
    () => getAvailableCharts(featureKind, featureLabel, summary?.availableArtifacts),
    [featureKind, featureLabel, summary?.availableArtifacts]
  );
  // An explicit link must never select the first available chart in its place.
  const activeChart = requestedChart || charts[0]?.key || 'species';
  return { activeChart, charts };
}
