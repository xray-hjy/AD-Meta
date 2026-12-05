import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listDatasets } from '../../../analysis/datasets/datasets';
import { getMagDatasets } from '../../../analysis/cohorts/magCatalog';

const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

const shortRevision = value => /^[a-f\d]{32,64}$/i.test(value || '') ? `${value.slice(0, 12)}…` : value;

export function EvaluationGeneratedAt({ value }) {
  const date = new Date(value || '');
  return Number.isNaN(date.getTime()) ? '未记录' : <time dateTime={value}>{dateFormat.format(date).replaceAll('/', '-')}（北京时间）</time>;
}

export function EvaluationIdentifier({ value }) {
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('已复制评估 ID');
    } catch {
      setMessage('可选中完整 ID 手动复制');
    }
  }
  return <>
    <div className="evaluation-identifier"><code>{value}</code><button type="button" className="gmrepo-text-button" onClick={copy}>复制评估 ID</button></div>
    {message && <span role="status">{message}</span>}
  </>;
}

export default function EvaluationProvenance({ type, datasetSlug, primaryRevision, sourceVerified, referenceVersion, referenceRevision, snapshotStatus, generatedAt }) {
  const isMag = type === 'mag';
  const datasets = useQuery({ queryKey: ['datasets'], queryFn: ({ signal }) => listDatasets({ signal }),
    enabled: !isMag && !!(datasetSlug && primaryRevision), retry: false });
  const cohorts = useQuery({ queryKey: ['mag', 'datasets'], queryFn: ({ signal }) => getMagDatasets({ signal }),
    enabled: isMag && !!primaryRevision, retry: false });
  const magCohorts = cohorts.data?.items || [];
  const dataset = isMag
    ? magCohorts.find(item => item.release === primaryRevision) || magCohorts.find(item => item.key === datasetSlug)
      || (sourceVerified && magCohorts.length === 1 ? magCohorts[0] : null)
    : datasets.data?.find(item => item.slug === datasetSlug);
  const currentRevision = isMag ? dataset?.release : dataset?.currentRevision;
  const knownVersion = currentRevision && (!isMag || sourceVerified || currentRevision === primaryRevision);
  const name = dataset?.name || (isMag ? 'MAG 解析' : datasetSlug);
  const historical = snapshotStatus === 'historical';
  return <>
    <dl className="evaluation-provenance">
      {primaryRevision && <div><dt>主数据版本</dt><dd>
        {name && <span>{name}</span>}
        <code title={primaryRevision}>{shortRevision(primaryRevision)}</code>
        {knownVersion && <span className="evaluation-version-tag">{currentRevision === primaryRevision ? '当前版本' : '历史版本'}</span>}
      </dd></div>}
      <div><dt>GMrepo 参考版本</dt><dd title={referenceRevision}>{referenceVersion || shortRevision(referenceRevision) || '未记录'}</dd></div>
    </dl>
    {(historical || snapshotStatus === 'current') && <div className="evaluation-state">
      <span className="evaluation-version-tag" data-state={snapshotStatus}>{historical ? '历史评估' : '当前评估'}</span>
      {historical && generatedAt && <span>评估生成时间 <EvaluationGeneratedAt value={generatedAt} /></span>}
    </div>}
  </>;
}
