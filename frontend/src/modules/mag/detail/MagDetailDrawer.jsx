import { formatMagNumber } from '../abundance/magDistributionView';
import { useEffect, useRef, useState } from 'react';
import SlidingTabs from '../../../shared/ui/selection/SlidingTabs';
import { useQuery } from '@tanstack/react-query';
import { getMagCatalog, getMagDistribution, getMagLineage, getMagRecords } from '../api/mag';
import LoadingState from '../../../shared/ui/feedback/LoadingState';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import MagFunctionPlan from '../annotation/MagFunctionPlan';
import MagRobustnessEvidence from '../abundance/MagRobustnessEvidence';
import MagExternalReference from './MagExternalReference';
import MagFunctionDetail, { MagCoverageEvidence } from '../annotation/MagFunctionDetail';
import './mag-detail-evidence.css';

const TABS = [['abundance', '丰度与差异'], ['taxonomy', '分类证据'], ['quality', '质量与组装'], ['lineage', '来源与去冗余'], ['function', '功能潜力'], ['coverage', '覆盖证据']];
const RANKS = [['domain', '域'], ['phylum', '门'], ['class', '纲'], ['order', '目'], ['family', '科'], ['genus', '属'], ['species', '种']];
const number = formatMagNumber;
const integer = value => value == null ? '—' : Number(value).toLocaleString('en-US', { maximumFractionDigits: 0 });
const percent = value => value == null ? '—' : `${number(value * 100)}%`;

function EvidenceSection({ title, children }) {
  return <section className="mag-detail-section"><h3>{title}</h3>{children}</section>;
}

function EvidenceList({ items, scope = false }) {
  return <dl className={scope ? 'mag-detail-values mag-detail-values--scope' : 'mag-detail-values'}>{items.map(([label, value, wide]) => <div key={label} className={wide ? 'mag-detail-values__wide' : undefined}>
    <dt>{label}</dt><dd>{value ?? '未提供'}</dd>
  </div>)}</dl>;
}

function AbundanceComparison({ feature }) {
  const rows = [
    ['平均相对丰度', feature.adMeanPercent, feature.ncMeanPercent],
    ['相对丰度中位数', feature.adMedianPercent, feature.ncMedianPercent],
    ['超过阈值的样本比例', feature.adAboveThresholdPercent, feature.ncAboveThresholdPercent],
  ];

  return <div className="mag-detail-comparison">
    <table className="data-table" aria-label="AD / NC 丰度比较">
      <thead><tr><th scope="col">指标（%）</th><th scope="col">AD</th><th scope="col">NC</th></tr></thead>
      <tbody>{rows.map(([label, ad, nc]) => <tr key={label}><th scope="row">{label}</th><td>{number(ad)}</td><td>{number(nc)}</td></tr>)}</tbody>
    </table>
  </div>;
}

export default function MagDetailDrawer({ magId, overview, scope, onClose, onNavigate, onEvidenceOpen, initialTab = 'abundance', initialFeatureId = '', initialNamespace = 'kofam_ko' }) {
  const dialog = useRef(null);
  const closeButton = useRef(null);
  const [tab, setTab] = useState(TABS.some(([key]) => key === initialTab) ? initialTab : 'abundance');
  const revision = overview.provenance.dataFingerprint;
  const evidence = useQuery({ queryKey: ['mag', 'lineage-evidence', magId, revision], queryFn: ({ signal }) => getMagLineage(magId, { revision }, { signal }), enabled: Boolean(overview.capabilities.lineage) });
  const catalog = useQuery({ queryKey: ['mag', 'catalog', revision], queryFn: ({ signal }) => getMagCatalog({ revision }, { signal }), staleTime: Infinity });
  const representative = evidence.data?.member?.representativeMag || magId;
  const isMember = representative !== magId;
  const distribution = useQuery({ queryKey: ['mag', 'distribution', { ...scope, revision }, representative],
    queryFn: ({ signal }) => getMagDistribution(representative, { ...scope, revision }, { signal }),
    enabled: tab === 'abundance' && (!overview.capabilities.lineage || evidence.isSuccess) });
  const record = catalog.data?.items.find(row => row.magId === representative);
  const taxonomy = record?.taxonomy;
  const quality = record?.quality;
  const member = evidence.data?.member;
  const canNavigate = !overview.capabilities.lineage || evidence.isSuccess;
  const crosswalk = evidence.data?.crosswalk;
  const arg = useQuery({ queryKey: ['mag', 'arg-detail', revision, representative],
    queryFn: ({ signal }) => getMagRecords('arg', { revision, kind: 'arg_summary', magId: representative, limit: 1 }, { signal }),
    enabled: tab === 'function' && Boolean(overview.capabilities.arg) });
  const bgc = useQuery({ queryKey: ['mag', 'bgc-detail', revision, representative],
    queryFn: ({ signal }) => getMagRecords('bgc', { revision, kind: 'bgc_status', magId: representative, limit: 1 }, { signal }),
    enabled: tab === 'function' && Boolean(overview.capabilities.bgc) });
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    if (element.showModal) element.showModal();
    else element.setAttribute('open', '');
    closeButton.current?.focus();
    return () => { element.close?.(); if (previous?.isConnected) previous.focus?.(); };
  }, []);
  const error = catalog.error || evidence.error || (tab === 'abundance' && distribution.error);
  const abundance = distribution.data?.feature;
  return <dialog ref={dialog} className="mag-detail-drawer" aria-labelledby="mag-detail-title"
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="mag-detail-drawer__surface"><header><div><span className="mag-kicker">MAG 研究证据</span><h2 id="mag-detail-title">{magId}</h2><p>{isMember ? '聚类成员 · 丰度取自对应代表 MAG' : '代表 MAG'} · {overview.provenance.version}</p></div>
      <button ref={closeButton} type="button" className="mag-detail-drawer__close" aria-label="关闭 MAG 详情" onClick={onClose}>×</button></header>
      <SlidingTabs className="mag-detail-tabs" aria-label="MAG 证据类型">{TABS.map(([key, label], index) => <button key={key} id={`mag-tab-${key}`} role="tab" type="button" aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} aria-controls="mag-detail-panel" onClick={() => setTab(key)}
        onKeyDown={event => { const next = event.key === 'ArrowRight' ? (index + 1) % TABS.length : event.key === 'ArrowLeft' ? (index + TABS.length - 1) % TABS.length : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : null;
          if (next != null) { event.preventDefault(); setTab(TABS[next][0]); dialog.current.querySelector(`#mag-tab-${TABS[next][0]}`).focus(); } }}>{label}</button>)}</SlidingTabs>
      <section key={tab} id="mag-detail-panel" role="tabpanel" aria-labelledby={`mag-tab-${tab}`} className="mag-detail-drawer__body">
        {error ? <ErrorState message={error.message} onRetry={() => { catalog.refetch(); evidence.refetch(); distribution.refetch(); }} /> : null}
        {(catalog.isPending || (overview.capabilities.lineage && evidence.isPending)) && <LoadingState message="正在关联分类、质量与来源证据…" />}
        {tab === 'abundance' && <>
          <EvidenceSection title="当前样本范围">
            <EvidenceList scope items={[
              ['AD 样本', overview.provenance.groupCounts.AD], ['NC 样本', overview.provenance.groupCounts.NC],
              ['丰度阈值', `${scope.abundanceThresholdPercent}%`],
            ]} />
            {isMember && <p className="mag-inline-notice mag-detail-note">当前成员未单独进入代表 MAG 丰度矩阵。下列结果属于 {representative}，不能解释为成员自身的丰度。</p>}
          </EvidenceSection>
          {distribution.isPending && !error ? <LoadingState /> : abundance && <>
            <EvidenceSection title="组间丰度比较"><AbundanceComparison feature={abundance} />
              <p className="mag-muted mag-detail-note">相对丰度沿用上游百分比。样本比例按丰度严格大于设定阈值统计。</p>
            </EvidenceSection>
            <EvidenceSection title="组间检验">
              <EvidenceList items={[
                ['秩效应量（正值为 AD 较高）', number(abundance.rankBiserial)],
                ['p 值 / BH-FDR q', `${number(abundance.pValue)} / ${number(abundance.qValue)}`],
                ['多重检验族', `${distribution.data.provenance.testedFeatureCount} 个 MAG`],
              ]} />
              <p className="mag-muted mag-detail-note">Mann–Whitney U 组间检验未做协变量校正。</p>
            </EvidenceSection>
          </>}
          {canNavigate && <MagRobustnessEvidence revision={revision} magId={representative} />}
        </>}
        {tab === 'taxonomy' && <>
          <EvidenceSection title="代表 MAG 分类与参考">
            <MagExternalReference overview={overview} magId={magId} revision={revision} scope={scope} onOpen={() => onEvidenceOpen?.(tab)} />
            {taxonomy ? <EvidenceList items={RANKS.map(([key, label]) => [label, taxonomy[key] || '未解析', key === 'species'])} /> : <p className="mag-muted">该版本未提供完整分类证据。</p>}
            <p className="mag-muted mag-detail-note">外部评估提供菌属层级的研究背景。</p>
          </EvidenceSection>
          {taxonomy && <EvidenceSection title="分类方法与参考比对"><EvidenceList items={[
            ['分类方法', taxonomy.classificationMethod], ['最近参考', taxonomy.closestReference],
            ['参考 ANI', taxonomy.closestAni == null ? '未提供' : `${number(taxonomy.closestAni)}%`],
            ['参考比对比例 AF', percent(taxonomy.closestAf)], ['MSA 比例', taxonomy.msaPercent == null ? '未提供' : `${number(taxonomy.msaPercent)}%`],
          ]} /></EvidenceSection>}
          {crosswalk && <EvidenceSection title="分类标识符对应"><EvidenceList items={[
            ['GTDB 参考 accession', crosswalk.gtdbReferenceAccession], ['参考 NCBI TaxID', crosswalk.referenceNcbiTaxid],
            ['NCBI species TaxID', crosswalk.ncbiSpeciesTaxid], ['Kraken / Bracken 物种', crosswalk.krakenSpeciesName],
            ['原批次观察状态', crosswalk.mappingStatus === 'matched_exact_ncbi_species_taxid' ? '精确 TaxID 对应' : crosswalk.mappingStatus === 'ncbi_species_taxid_not_observed_in_reads' ? 'Kraken / Bracken 来源批次未观察到' : '未解析'],
            ['NCBI 分类路径', crosswalk.ncbiTaxonomy, true],
          ]} /><p className="mag-muted mag-detail-note">观察状态对应归档的 Kraken / Bracken 批次。当前物种矩阵由 MetaPhlAn 独立生成。</p></EvidenceSection>}
        </>}
        {tab === 'quality' && <>
          {isMember && member && <EvidenceSection title="聚类成员质量"><EvidenceList items={[
            ['成员完整度', `${number(member.memberCompletenessPercent)}%`], ['成员污染率', `${number(member.memberContaminationPercent)}%`],
          ]} /></EvidenceSection>}
          <EvidenceSection title="代表 MAG 质量">
            {quality ? <EvidenceList items={[
              ['完整度 / 污染率', `${number(quality.completenessPercent)}% / ${number(quality.contaminationPercent)}%`], ['CheckM2 模型', quality.completenessModel],
            ]} /> : <p className="mag-muted">该版本未提供代表 MAG 组装指标。</p>}
            <p className="mag-inline-notice mag-detail-note">完整度 ≥90% 且污染率 ≤5% 为参考区间。完整 MIMAG 高质量判定还需要 rRNA / tRNA 证据。</p>
          </EvidenceSection>
          {quality && <EvidenceSection title="组装指标">
            <p className="mag-muted mag-detail-note mag-detail-note--intro">以下组装指标属于代表 MAG {representative}。</p><EvidenceList items={[
              ['N50', `${integer(quality.contigN50Bp)} bp`], ['基因组长度', `${integer(quality.genomeSizeBp)} bp`], ['Contigs', integer(quality.totalContigs)],
              ['最长 Contig', `${integer(quality.maxContigLengthBp)} bp`], ['GC', percent(quality.gcContent)], ['编码密度', percent(quality.codingDensity)], ['预测编码序列', integer(quality.totalCodingSequences)],
            ]} />
          </EvidenceSection>}
        </>}
        {tab === 'lineage' && <>
          <EvidenceSection title="成员到代表 MAG 的证据">{member ? <EvidenceList items={[
            ['聚类 / 成员数', `${member.clusterId} / ${member.clusterMemberCount}`], ['代表 MAG', member.representativeMag],
            ['来源样本', member.memberSourceSampleId], ['疾病 / 来源组 / 批次', `${member.memberDisease} / ${member.memberGroup} / ${member.memberHpcBatch}`],
          ]} /> : <p className="mag-muted">来源与去冗余证据尚未接入。</p>}
            <p className="mag-muted mag-detail-note">这里的计数以来源成员为单位。CHN / CHN2 是来源组，外部验证仍待开展。</p>
          </EvidenceSection>
          {member && <EvidenceSection title="聚类比对与方法"><EvidenceList items={[
            ['实际 ANI', percent(member.memberToRepAni)], ['成员→代表基因组比对比例', percent(member.memberToRepAlignmentCoverage)],
            ['算法 / 聚类方法', `${member.comparisonAlgorithm} / ${member.clusterMethod}`], ['比对方向', '代表为 reference，成员为 query'],
          ]} />
            {member.memberToRepAni < 0.95 && <p className="mag-inline-notice mag-detail-note">实际 ANI 低于 95%，此处保留实测值。average linkage 的阈值适用于聚类过程。</p>}
            <p className="mag-muted mag-detail-note">完整 dRep 版本、命令和代表选择权重待补。</p>
          </EvidenceSection>}
        </>}
        {tab === 'coverage' && (overview.capabilities.coverage ? <MagCoverageEvidence revision={revision} magId={representative} scope={scope} /> : <p>当前发布没有覆盖证据。</p>)}
        {tab === 'function' && overview.capabilities.metabolism && <MagFunctionDetail key={`${representative}:${initialFeatureId}`} revision={revision} magId={representative} initialFeatureId={initialFeatureId} initialNamespace={initialNamespace} />}
        {tab === 'function' && ((overview.capabilities.arg || overview.capabilities.bgc) ? <EvidenceSection title="代表 MAG 的功能潜力">
          {(arg.isFetching || bgc.isFetching) && <LoadingState />}
          {(arg.error || bgc.error) && <ErrorState message={(arg.error || bgc.error).message} onRetry={() => { arg.refetch(); bgc.refetch(); }} />}
          <EvidenceList items={[
            ['ARG HMM 命中', arg.data?.items[0]?.knownHits], ['新候选 passed_0.75', arg.data?.items[0]?.novel075],
            ['新候选 passed_0.95', arg.data?.items[0]?.novel095], ['BGC 区域', bgc.data?.items[0]?.regionCount],
            ['BGC 分析状态', bgc.data?.items[0]?.status],
          ]} />
          <p className="mag-muted mag-detail-note">候选注释与合成潜力均对应代表 MAG。成员归属、表达和功能仍需各自的证据。</p>
          <button type="button" className="analysis-button" onClick={() => onNavigate('function', representative)}>查看功能明细</button>
        </EvidenceSection> : !overview.capabilities.metabolism ? <MagFunctionPlan /> : null)}
      </section>
      <footer><button type="button" disabled={!canNavigate} className="analysis-button analysis-button--primary" onClick={() => onNavigate('distribution', representative)}>查看分布图</button>
        <button type="button" disabled={!canNavigate} className="analysis-button" onClick={() => onNavigate('heatmap', representative)}>加入热图清单并打开</button>
        {overview.capabilities.lineage && <button type="button" disabled={!canNavigate} className="analysis-button" onClick={() => onNavigate('lineage', representative)}>查看所在聚类</button>}</footer>
    </div>
  </dialog>;
}
