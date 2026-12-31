import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';

export function PathwayChartTypeControl({ views, value, onChange }) {
  return <div className="diting-control-row">
    <span>图形类型</span>
    <SegmentedControl compact role="group" aria-label="通路图形类型">
      {views.map(([key, label]) => <button key={key} type="button" aria-pressed={value === key}
        onClick={() => onChange(key)}>{label}</button>)}
    </SegmentedControl>
  </div>;
}

export function PathwayGroupControl({ value, onChange }) {
  return <label className="diting-inline-field">显示分组
    <StyledSelect value={value} onChange={event => onChange(event.target.value)} aria-label="通路显示分组">
      <option value="all">AD / NC</option><option value="AD">AD</option><option value="NC">NC</option>
    </StyledSelect>
  </label>;
}

export function PathwayTransformControl({ value, onChange, label = '通路丰度变换' }) {
  return <div className="diting-control-row">
    <span>丰度变换</span>
    <SegmentedControl compact role="group" aria-label={label}>
      {[['log', 'log10(x + 1)'], ['raw', '原始丰度']].map(([key, text]) =>
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>)}
    </SegmentedControl>
  </div>;
}

export function PathwaySampleControl({ value, samples, onChange, disabled = false }) {
  return <label className="diting-inline-field">定位样本
    <StyledSelect value={disabled ? '' : value} disabled={disabled} onChange={event => onChange(event.target.value)} aria-label="定位通路样本">
      <option value="">{disabled ? '暂无可选样本' : '全部样本'}</option>
      {samples.map(sample => <option key={sample.id} value={sample.id}>{sample.id} · {sample.group}</option>)}
    </StyledSelect>
  </label>;
}
