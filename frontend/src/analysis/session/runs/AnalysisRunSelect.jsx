import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import { formatAnalysisVersionLabel, getSelectableRuns } from './analysisRunSelection';
export default function AnalysisRunSelect({ runs, value, onChange, disabled, placeholder = '暂无版本' }) {
  const selectable = getSelectableRuns(runs);
  const linkedRun = runs.find(run => run.key === value && run.selectorVisible === false);
  return (
    <StyledSelect
      className="dataset-select"
      aria-label="选择分析版本"
      value={value}
      onChange={event => onChange(event.target.value)}
      disabled={disabled || selectable.length === 0}
    >
      {!value && <option value="" hidden disabled>{placeholder}</option>}
      {linkedRun && <option value={linkedRun.key} hidden disabled>{formatAnalysisVersionLabel(linkedRun)}</option>}
      {selectable.map(run => (
        <option key={run.key} value={run.key}>
          {formatAnalysisVersionLabel(run)}
        </option>
      ))}
    </StyledSelect>
  );
}
