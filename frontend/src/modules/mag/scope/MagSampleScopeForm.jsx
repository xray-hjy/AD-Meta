import { useState } from 'react';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';

export const DEFAULT_MAG_SAMPLE_SCOPE = { disease: '', gender: '', batch: '', ageMin: '', ageMax: '', abundanceThresholdPercent: '0' };

export default function MagSampleScopeForm({ value, options, onApply }) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState('');
  const pending = !options;
  const field = name => ({ value: draft[name], disabled: pending, onChange: e => setDraft({ ...draft, [name]: e.target.value }) });
  const submit = event => {
    event.preventDefault();
    if (pending) return;
    if (draft.ageMin !== '' && draft.ageMax !== '' && Number(draft.ageMin) > Number(draft.ageMax)) {
      setError('最低年龄不能大于最高年龄。'); return;
    }
    setError(''); onApply(draft);
  };
  return <form className="analysis-filter-form" onSubmit={submit} aria-label="MAG 样本筛选">
    <label>疾病分组<StyledSelect {...field('disease')}><option value="">AD + NC</option><option>AD</option><option>NC</option></StyledSelect></label>
    {(pending || options.genders.length > 0) && <label>性别<StyledSelect {...field('gender')}><option value="">全部</option>{options?.genders.map(g => <option key={g}>{g}</option>)}</StyledSelect></label>}
    {(pending || options.batches.length > 0) && <label>HPC_Batch<StyledSelect {...field('batch')}><option value="">全部批次</option>{options?.batches.map(b => <option key={b}>{b}</option>)}</StyledSelect></label>}
    {(pending || options.ageMin != null) && <label>最低年龄<input type="number" min="0" max="120" step="any" placeholder={options?.ageMin} {...field('ageMin')} /></label>}
    {(pending || options.ageMax != null) && <label>最高年龄<input type="number" min="0" max="120" step="any" placeholder={options?.ageMax} {...field('ageMax')} /></label>}
    <label>丰度阈值（%）<input type="number" min="0" max="100" step="any" required {...field('abundanceThresholdPercent')} /></label>
    <button type="submit" disabled={pending} className="analysis-button analysis-button--primary">应用筛选</button>
    <button type="button" disabled={pending} className="analysis-button" onClick={() => { setDraft(DEFAULT_MAG_SAMPLE_SCOPE); setError(''); onApply(DEFAULT_MAG_SAMPLE_SCOPE); }}>重置</button>
    {error ? <span role="alert">{error}</span> : null}
  </form>;
}
