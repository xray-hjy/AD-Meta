import { useId, useState } from 'react';
import { magDownloadUrl } from '../api/mag';
import LoadingState from '../../../shared/ui/feedback/LoadingState';
import { getMagOverviewModel, magCount } from './magProcessingProfiles';
import { MAG_OVERVIEW_COPY as COPY } from './magOverviewContent';
import MagDisclosure, { MagCollapse } from './MagDisclosure';
import MagSourceEvidence from './MagSourceEvidence';
import './mag-overview.css';

function Fact({ label, children }) { return <div><dt>{label}</dt><dd>{children}</dd></div>; }

export default function MagDatasetDescription({ inline = false, provenance, capabilities = {}, cohort = {}, pending = false, children }) {
  const [open, setOpen] = useState(false);
  const [flowState, setFlowState] = useState('idle');
  const flowOpen = flowState === 'open';
  const flowId = useId();
  const id = useId();
  const model = provenance ? getMagOverviewModel(provenance, capabilities) : null;
  const identity = { ...cohort, ...provenance?.cohort };
  const project = [identity.projectAccession, identity.studyAccession].filter(Boolean).join(' · ');
  return <section className={inline ? "mag-data-card sheet-source" : "chart-frame dataset-description-card mag-data-card"} data-compact="" aria-label={COPY.dataTitle} aria-busy={pending}>
    <header className={inline ? "sheet-source__buttons" : "chart-frame__header"}><button type="button" className={inline ? "abundance-tool" : "dataset-description-card__toggle"} aria-label={COPY.dataTitle}
      aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}>
      {inline ? <>数据说明</> : <><div><h2 className="chart-frame__title">{COPY.dataTitle}</h2><p className="chart-frame__subtitle">{COPY.dataSubtitle}</p></div>
      <div className="mag-data-card__summary"><span><strong>{magCount(model?.total)}</strong> 样本</span><span><strong>{magCount(provenance?.magCount)}</strong> MAG</span><span className="dataset-description-card__state">{open ? COPY.collapse : COPY.expand}<span className="mag-data-card__chevron" aria-hidden="true">⌄</span></span></div>
      </>}
    </button>
    {children && <button type="button" className="mag-data-card__flow-toggle" aria-expanded={flowOpen} aria-controls={flowId}
      onClick={() => setFlowState(flowOpen ? 'closed' : 'open')}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
        <rect x="5.5" y="1" width="5" height="4" rx="1" /><path d="M8 5v3M3 11V8h10v3" />
        <rect x="1" y="11" width="4" height="4" rx="1" /><rect x="11" y="11" width="4" height="4" rx="1" />
      </svg>
      {COPY.flowTitle}<span aria-hidden="true" className="mag-data-card__chevron">⌄</span>
    </button>}
    </header>
    <MagCollapse open={open} id={id} label={COPY.dataRegion}>
      <div className="mag-data-card__body">
        {!provenance ? <LoadingState variant="compact" message="正在读取 MAG 数据与样本范围…" /> : <>
        <div className="mag-data-card__identity"><strong>{identity.name || provenance.datasetKey || provenance.version}</strong><span>{project}</span></div>
        <dl className="mag-data-card__facts">
          <Fact label={COPY.fields.samples}>{magCount(model.total)}<small>{model.groupLabel}</small></Fact>
          <Fact label={COPY.fields.representatives}>{magCount(provenance.magCount)}<small>完整代表基因组目录</small></Fact>
          <Fact label={COPY.fields.matrix}>{magCount(model.total)} × {magCount(provenance.magCount)}<small>样本 × 代表 MAG</small></Fact>
          <Fact label={COPY.fields.scale}>相对丰度（%）<small>保留 CoverM 原始百分比</small></Fact>
          <Fact label={COPY.fields.current}>{magCount(provenance.sampleCount)} 个样本<small>{pending ? COPY.updating : `AD ${magCount(provenance.groupCounts.AD)} / NC ${magCount(provenance.groupCounts.NC)}`}</small></Fact>
          <Fact label={COPY.fields.revision}><code title={provenance.dataFingerprint}>{provenance.dataFingerprint?.slice(0, 12)}</code><small>{COPY.fields.cohort} · {provenance.datasetKey || provenance.version}</small></Fact>
        </dl>
        <div className="mag-data-card__definitions"><h3>{COPY.definitions}</h3><p>{COPY.catalog}</p><p>{COPY.abundance}</p><p>{COPY.threshold}</p></div>
        <MagDisclosure title={COPY.evidence}>
          <dl className="mag-data-card__audit"><Fact label={COPY.fields.project}>{project || identity.name || provenance.version}</Fact><Fact label={COPY.fields.analysis}>{provenance.analysisVersion}</Fact><Fact label={COPY.fields.revision}><code>{provenance.dataFingerprint}</code></Fact></dl>
          <p className="mag-overview-note">{COPY.research}</p>
          <MagSourceEvidence revision={provenance.dataFingerprint} />
          <a className="mag-overview-link" href={magDownloadUrl('provenance', { ...provenance.filters, revision: provenance.dataFingerprint })} download>{COPY.download} ↓</a>
        </MagDisclosure>
        </>}
      </div>
    </MagCollapse>
    {children && <MagCollapse open={flowOpen} id={flowId}>
      {flowState !== 'idle' && children}
    </MagCollapse>}
  </section>;
}
