import { useMemo } from 'react';
import JointCatalogPicker from './JointCatalogPicker';

function sampleFilter(entries, id, label, format) {
  const values = [...new Set(entries.map(entry => entry[id]))].sort((a, b) => a.localeCompare(b, 'zh', { numeric: true }));
  return { id, label, options: values.map(value => ({ value, label: format(value) })), matches: (entry, value) => entry[id] === value };
}

export default function JointSamplePicker({ points, value, onChange, id, disabled }) {
  const entries = useMemo(() => points.map(point => {
    const batch = point.batch == null || point.batch === '' ? '未登记' : String(point.batch);
    const batchLabel = batch === '未登记' ? '批次未登记' : `批次 ${batch}`;
    return { key: point.sampleCode, value: point.sampleCode, label: point.sampleCode, kind: '样本', group: point.group,
      batch, detail: `${point.group} · ${batchLabel}` };
  }), [points]);
  const filters = useMemo(() => [sampleFilter(entries, 'group', '样本分组', value => value),
    sampleFilter(entries, 'batch', '测序批次', value => value === '未登记' ? '未登记' : `批次 ${value}`)], [entries]);
  return <JointCatalogPicker id={id} label="定位样本" noun="样本" action="定位样本" placeholder="输入样本编号"
    value={value} entries={entries} filters={filters} onChange={onChange} disabled={disabled} />;
}
