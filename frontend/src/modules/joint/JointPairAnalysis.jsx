import ChartFrame from '../../shared/charts/frame/ChartFrame';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import JointBatchComparison from './JointBatchComparison';
import JointDetectionResults from './JointDetectionResults';
import JointPairPicker from './JointPairPicker';
import useJointResult from './useJointResult';
import './joint-pair-results.css';

export default function JointPairAnalysis({ context, sampleCodes, selectedSpecies, selectedKo, onPairChange, view, linkedSample, onClearSampleLink }) {
  const speciesId = selectedSpecies || context.suggestedSpeciesIds?.[0] || '';
  const koId = selectedKo || context.suggestedKoIds?.[0] || '';
  const species = context.species.find(item => item.id === speciesId);
  const ko = context.kos.find(item => item.id === koId);
  const valid = Boolean(species && ko);
  const query = useJointResult(context.runKey, 'pair', { speciesId, koId, sampleCodes }, valid);
  const data = query.data;
  const updatePair = updates => onPairChange({ speciesId, koId, ...updates });
  const pickerProps = { context, speciesId, koId, onPairChange: updatePair, linkedSample, onClearSampleLink };
  const emptySelection = <EmptyState message="请选择一对当前版本收录的物种和 KO。" />;
  if (view === 'detection') return <div className="joint-pair-view joint-detection-workspace">
    <ChartFrame title="共同检出分布" subtitle={valid ? `${species.name || species.id} × ${ko.id}` : undefined} layout="document"
      controls={<details className="joint-detection-pair" open={!valid || undefined}>
        <summary className="analysis-button">{valid ? '更换配对' : '选择配对'}</summary>
        <JointPairPicker key={linkedSample?.sampleCode} {...pickerProps} sortDirectories
          embedded compact showRecommended={!valid} />
      </details>} loading={valid && query.isPending} error={query.error?.message} onRetry={query.refetch}>
      {data ? <JointDetectionResults key={`${speciesId}:${koId}`} data={data} context={context} sampleCodes={sampleCodes}
        linkedSample={linkedSample} /> : emptySelection}
    </ChartFrame>
  </div>;
  return <div className="joint-pair-view joint-pair-view--standalone">
    <JointPairPicker key={linkedSample?.sampleCode} {...pickerProps} sortDirectories />
    {data?.diagnostics?.withinBatch ?
      <JointBatchComparison key={`${speciesId}:${koId}`} data={data} context={context} sampleCodes={sampleCodes}
        linkedSample={linkedSample} /> :
      <ChartFrame title="批次关联对照" layout="document" loading={valid && query.isPending}
        error={query.error?.message} onRetry={query.refetch}>
        {emptySelection}
      </ChartFrame>}
  </div>;
}
