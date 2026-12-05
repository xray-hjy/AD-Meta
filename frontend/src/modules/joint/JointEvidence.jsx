import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import ChartContextBar from '../../shared/charts/frame/ChartContextBar';
import ChartFrame from '../../shared/charts/frame/ChartFrame';
import ChartViewGallery, { ChartViewSwitch } from '../../shared/charts/frame/ChartViewGallery';
import CollapsibleResultSection from '../../shared/charts/frame/CollapsibleResultSection';
import ChartDataDownloads from '../../shared/charts/export/ChartDataDownloads';
import DataTableViewport from '../../shared/data-display/DataTableViewport';
import PaginationControls from '../../shared/data-display/PaginationControls';
import ResultDisclosure from '../../shared/data-display/ResultDisclosure';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import ErrorState from '../../shared/ui/feedback/ErrorState';
import LoadingState from '../../shared/ui/feedback/LoadingState';
import StyledSelect from '../../shared/ui/selection/StyledSelect';
import JointCatalogPicker from './JointCatalogPicker';
import JointLinkedSample from './JointLinkedSample';
import JointMagCarrierChart from './JointMagCarrierChart';
import JointMagEvidenceVisuals, { MAG_EVIDENCE_VIEWS, MagEvidencePreview } from './JointMagEvidenceVisuals';
import { formatMagQuality, loadJointMagCarriers } from './jointMagCarriers';
import { magPhylumComposition } from './jointMagEvidencePlots';
import { koSearchPlaceholder } from './jointAssociationModel';
import { getDitingExploration } from '../function/api/diting';
import { getMagCatalog, getMagFunctions, magFunctionDownloadUrl } from '../mag/api/mag';
import useMagReleases from '../mag/releases/useMagReleases';
import '../../shared/ui/feedback/status-lamp.css';
import './joint-aux.css';
import './joint-evidence.css';

const PAGE_SIZE = 15;
const EMPTY = [];
const KO_PATTERN = /^K\d{5}$/;
const CARRIER_SORTS = [
  { value: 'geneCount', label: '注释基因数（降序）' },
  { value: 'magId', label: 'MAG 编号' },
];
const MAG_ANNOTATION_OPTIONS = [
  { value: 'available', label: '有 MAG 注释' },
  { value: 'absent', label: '无 MAG 注释' },
];

function useEvidencePage(resource, params, page, enabled = true) {
  return useQuery({
    queryKey: ['joint', 'mag', resource, params, page],
    queryFn: ({ signal }) => getMagFunctions(resource, { ...params, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }, { signal }),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    enabled,
  });
}

function EvidencePages({ page, total, onPageChange, ariaLabel, updating }) {
  const count = Math.ceil(total / PAGE_SIZE);
  if (count <= 1) return null;
  const start = (page - 1) * PAGE_SIZE + 1;
  return <div className="joint-evidence__pagination">
    <span role="status">{updating ? '正在翻页…' : `${start}–${Math.min(page * PAGE_SIZE, total)} / ${total.toLocaleString()}`}</span>
    <PaginationControls compact page={page} pageCount={count} busy={updating}
      onPageChange={onPageChange} ariaLabel={ariaLabel} />
  </div>;
}

function EvidenceGenes({ params, carrier, onClose }) {
  const [page, setPage] = useState(1);
  const geneParams = { ...params, magId: carrier.magId };
  const genes = useEvidencePage('genes', geneParams, page);
  const data = genes.data;

  return <CollapsibleResultSection title="基因注释记录" summary={data && `${data.total.toLocaleString()} 条`}
    className="joint-evidence__table-section" actions={<>
      {data?.total > 0 && <ChartDataDownloads label="下载基因数据"
        actions={[{ label: '导出基因 CSV', href: magFunctionDownloadUrl('genes', geneParams) }]} />}
      <button type="button" className="analysis-button" onClick={onClose}>收起记录</button>
    </>}>
    <ChartContextBar inline className="joint-evidence__gene-context" summary={<><strong>{params.featureId}</strong><span>{carrier.magId}</span></>}
      label="坐标约定">{data?.coordinateConvention && <p>{data.coordinateConvention}</p>}</ChartContextBar>
    {genes.isLoading ? <LoadingState message="正在读取基因注释记录…" /> : genes.error ?
      <ErrorState message={genes.error.message} onRetry={genes.refetch} /> : data?.total ? <>
      <DataTableViewport className="joint-evidence__table joint-evidence__table--genes" ariaLabel="KO 基因注释记录" maxHeight={380}>
        <thead><tr><th scope="col">基因</th><th scope="col">Contig</th><th scope="col">坐标（bp）</th><th scope="col">链方向</th></tr></thead>
        <tbody>{data.items.map(gene => <tr key={gene.geneId}><td>{gene.geneId}</td><td>{gene.contigId}</td>
          <td>{gene.start}–{gene.end}</td><td>{gene.strand ?? '—'}</td></tr>)}</tbody>
      </DataTableViewport>
      <EvidencePages page={page} total={data.total} onPageChange={setPage} ariaLabel="基因注释分页" updating={genes.isPlaceholderData} />
    </> : data && <EmptyState message="当前 MAG 没有该 KO 的基因注释记录。" />}
  </CollapsibleResultSection>;
}

function DitingPathwayEvidence({ runKey, source, koId }) {
  const [open, setOpen] = useState(false);
  const pathway = useQuery({
    queryKey: ['joint', 'diting-pathway', source.datasetSlug, source.revision, koId],
    queryFn: ({ signal }) => getDitingExploration(source.datasetSlug, source.revision, { kind: 'ko', feature: koId }, signal),
    enabled: open,
    staleTime: Infinity,
  });
  const mapping = pathway.data?.mapping;
  const verified = mapping?.status === 'verified_for_this_revision' && mapping.kos.includes(koId);
  const target = verified ? new URLSearchParams({ dataset: source.datasetSlug, run: runKey, chart: 'differential_ko',
    functionKind: 'pathway', functionObject: mapping.pathway }) : null;

  return <ResultDisclosure title="DiTing 通路关联" summary={koId} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    {open && (pathway.isPending ? <LoadingState message="正在读取通路关联…" /> : pathway.error ?
      <ErrorState message={pathway.error.message} onRetry={pathway.refetch} /> : verified ?
        <div className="joint-aux-toolbar">
          <strong>{mapping.pathway}</strong>
          <span className="joint-aux-note">{mapping.formula} · 按 {mapping.sampleCount} 个样本核对通路丰度</span>
          <Link className="analysis-button" to={`/analysis/abundance?${target}`}>查看通路分布</Link>
        </div> : <EmptyState message="当前 DiTing 修订尚未登记该 KO 的通路公式核对记录。" />)}
  </ResultDisclosure>;
}

function EvidenceCarrierTable({ items, sortBy, onSort, filter, onClearFilter, carrierId, onSelect }) {
  return <>
    <div className="joint-evidence__carrier-toolbar">
      <label>排序方式 <StyledSelect aria-label="MAG 排序方式" value={sortBy} onChange={event => onSort(event.target.value)}>
        {CARRIER_SORTS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
      </StyledSelect></label>
      {filter && <>
        <span role="status" className="joint-aux-note">{filter.phylum} · {filter.geneCount} 条 · {items.length.toLocaleString('zh-CN')} 个 MAG</span>
        <button type="button" className="analysis-button" onClick={onClearFilter}>清除筛选</button>
      </>}
    </div>
    {items.length ? <DataTableViewport className="joint-evidence__table joint-evidence__table--carriers"
      ariaLabel={filter ? '筛选后的代表 MAG' : '具有该 KO 注释的 MAG'} maxHeight={480} pageKey={filter}>
      <thead><tr><th scope="col" aria-sort={sortBy === 'magId' ? 'ascending' : undefined}>代表 MAG</th><th scope="col">GTDB 分类</th>
        <th scope="col" className="joint-evidence__count" aria-sort={sortBy === 'geneCount' ? 'descending' : undefined}>注释基因数</th>
        <th scope="col">完整度</th><th scope="col">污染度</th><th scope="col">基因记录</th></tr></thead>
      <tbody>{items.map(row => <tr key={row.magId} className={carrierId === row.magId ? 'joint-evidence__active' : undefined}>
        <th scope="row">{row.magId}</th><td>{row.taxonomyName || '—'}</td><td className="joint-evidence__count">{row.geneCount}</td>
        <td>{formatMagQuality(row.completenessPercent)}</td><td>{formatMagQuality(row.contaminationPercent)}</td>
        <td>{row.geneCount > 0 ? <button type="button" className="analysis-button" aria-pressed={carrierId === row.magId}
          aria-label={`查看 ${row.magId} 的基因记录`} onClick={event => onSelect(row, event.currentTarget)}>查看基因</button> : '无注释记录'}</td>
      </tr>)}</tbody>
    </DataTableViewport> : <EmptyState message={filter ? '当前筛选没有代表 MAG。' : '此 MAG 发布中未检到该 KO 的基因注释。'} />}
  </>;
}

function EvidenceCarriers({ cohortKey, release, koId, koRevision }) {
  const [sortBy, setSortBy] = useState('geneCount');
  const [view, setView] = useState('overview');
  const [filter, setFilter] = useState(null);
  const [carrier, setCarrier] = useState(null);
  const geneRegion = useRef(null);
  const geneTrigger = useRef(null);
  const carrierSection = useRef(null);
  const params = { dataset: cohortKey, revision: release.key, namespace: 'kofam_ko', featureId: koId };
  const carriers = useQuery({
    queryKey: ['joint', 'mag-carrier-list', params],
    queryFn: ({ signal }) => loadJointMagCarriers(params, signal),
    staleTime: 5 * 60_000,
  });
  const data = carriers.data;
  const needsCatalog = view === 'phylum' || (view === 'table' && filter != null);
  const composeCatalog = useCallback(catalog => data ? magPhylumComposition(catalog, data) : null, [data]);
  const composition = useQuery({
    queryKey: ['mag', 'catalog', release.key],
    queryFn: ({ signal }) => getMagCatalog({ revision: release.key }, { signal }),
    enabled: Boolean(data && needsCatalog),
    select: composeCatalog,
    staleTime: Infinity,
  });
  const completeItems = composition.data?.items;
  const tableItems = useMemo(() => {
    if (view !== 'table' || !data) return EMPTY;
    const items = filter ? (completeItems || EMPTY).filter(row => row.phylum === filter.phylum && row.geneCount === filter.geneCount) : data.items;
    if (sortBy === 'geneCount') return items;
    return [...items].sort((a, b) => a.magId.localeCompare(b.magId));
  }, [view, data, sortBy, filter, completeItems]);
  const choiceTitle = `${koId} 的代表 MAG 注释证据`;
  const selectCarrier = useCallback((row, trigger) => {
    geneTrigger.current = trigger?.matches?.('button, select, [tabindex]') ? trigger : null;
    setCarrier(current => current?.magId === row?.magId ? null : row);
  }, []);
  const selectSegment = useCallback(next => {
    setCarrier(null);
    setFilter(next);
    setView('table');
  }, []);

  useEffect(() => {
    if (!carrier) return;
    geneRegion.current?.focus({ preventScroll: true });
    geneRegion.current?.scrollIntoView({ block: 'nearest' });
  }, [carrier]);

  let result;
  if (carriers.isLoading) result = <LoadingState message="正在读取该 KO 的代表 MAG 注释…" />;
  else if (carriers.error) result = <ErrorState message={carriers.error.message} onRetry={carriers.refetch} />;
  else if (data) {
    if (view === 'overview') result = <ChartViewGallery views={MAG_EVIDENCE_VIEWS} onChange={setView} ariaLabel="MAG 图形总览"
      preview={item => <MagEvidencePreview view={item.key} />} />;
    else if (needsCatalog && composition.isError) result = <ErrorState message={composition.error.message} onRetry={composition.refetch} />;
    else if (needsCatalog && !composition.data) result = <LoadingState message="正在读取完整代表 MAG 目录…" />;
    else if (view === 'table') result = <EvidenceCarrierTable items={tableItems} sortBy={sortBy} onSort={setSortBy}
      filter={filter} onClearFilter={() => setFilter(null)} carrierId={carrier?.magId} onSelect={selectCarrier} />;
    else if (view === 'chart') result = data.total
      ? <JointMagCarrierChart items={data.items} koId={koId} revision={release.key} carrierId={carrier?.magId} onSelect={selectCarrier} />
      : <EmptyState message="此 MAG 发布中未检到该 KO 的基因注释。" />;
    else result = <JointMagEvidenceVisuals view={view} items={data.items} composition={composition.data} selectedId={carrier?.magId}
      onMag={selectCarrier} onSegment={selectSegment} koId={koId} revision={release.key} />;
  }

  return <div className="joint-evidence__results">
    <CollapsibleResultSection ref={carrierSection} title={choiceTitle} summary={data && `${data.total.toLocaleString('zh-CN')} 个有注释`}
      className="joint-evidence__table-section joint-evidence__carriers" stackStyleControls
      actions={data?.total > 0 && <ChartDataDownloads label="下载 MAG 数据" actions={[
          { label: '全部注释 MAG CSV', href: magFunctionDownloadUrl('carriers', params) },
          { label: '功能注释来源 JSON', href: magFunctionDownloadUrl('provenance', params) },
        ]} description="CSV 包含本发布中该 KO 的全部注释 MAG，按注释基因数排列。" />}>
      {data && <ChartContextBar label="注释范围与口径" summary={<>
        <strong>{data.total.toLocaleString('zh-CN')}{Number.isInteger(data.testFamily) ? ` / ${data.testFamily.toLocaleString('zh-CN')}` : ''} 个代表 MAG 有注释记录</strong>
        <span>MAG 发布 <code title={release.key}>{release.key.slice(0, 12)}</code></span>
      </>}>
        <p>分母为该发布的代表 MAG 目录，分子为有该 KO 注释记录的代表 MAG。0 条表示该发布无该 KO 的注释记录。</p>
        <p>注释记录用于追溯功能潜力。群落 KO 丰度、基因表达和基因注释来自不同的测量或推断口径。</p>
      </ChartContextBar>}
      {data && <div className="joint-mag-evidence__switch">
        <ChartViewSwitch views={MAG_EVIDENCE_VIEWS} active={view} onChange={setView} ariaLabel="MAG 证据视图" />
      </div>}
      {result}
    </CollapsibleResultSection>
    {carrier && <section className="joint-evidence__gene-region" ref={geneRegion} tabIndex={-1} aria-label="所选 MAG 的基因注释">
      <EvidenceGenes key={carrier.magId} params={params} carrier={carrier} onClose={() => {
        setCarrier(null);
        const origin = geneTrigger.current?.isConnected ? geneTrigger.current
          : carrierSection.current?.querySelector('.chart-view-switch [aria-pressed="true"]') ?? carrierSection.current?.querySelector('.result-section__toggle');
        origin?.focus({ preventScroll: true });
        origin?.scrollIntoView({ block: 'nearest' });
      }} />
    </section>}
    <ResultDisclosure title="注释来源与发布版本" className="joint-evidence__source">
      <p>基因数是 DRAM2 / KOfam 在每个代表 MAG 中注释到该 KO 的基因条数。群落 KO 丰度来自 DiTing。</p>
      <dl>
        <dt>群落 KO 修订</dt><dd><code>{koRevision}</code></dd>
        <dt>MAG 发布</dt><dd><code>{release.key}</code></dd>
        <dt>MAG 功能注释修订</dt><dd><code>{data?.annotationRevision || release.modules.metabolism}</code></dd>
      </dl>
    </ResultDisclosure>
  </div>;
}

function EvidenceKoPicker({ cohortKey, release, registry, entries, value, onChange }) {
  const pickerId = useId();
  const revision = release?.key;
  const coverage = useQuery({
    queryKey: ['joint', 'mag-annotation-coverage', cohortKey, revision],
    queryFn: ({ signal }) => getMagFunctions('annotation-coverage',
      { dataset: cohortKey, revision, namespace: 'kofam_ko' }, { signal }),
    enabled: Boolean(revision),
    staleTime: Infinity,
    retry: false,
  });
  const counts = coverage.data?.carrierCounts;
  const filters = useMemo(() => counts ? [{
    id: 'mag-annotation', label: 'MAG 注释', options: MAG_ANNOTATION_OPTIONS,
    matches: (entry, status) => ((counts[entry.value] ?? 0) > 0) === (status === 'available'),
  }] : EMPTY, [counts]);
  const unavailable = coverage.isError || registry.isError;
  const checking = coverage.isFetching || registry.isLoading;
  const unknownLabel = checking ? '正在查询注释' : unavailable ? '注释状态暂不可用' : '无对应 MAG 发布';
  const renderStatus = ({ value: id }) => {
    const count = counts && (counts[id] ?? 0);
    const status = count == null ? 'unknown' : count > 0 ? 'available' : 'absent';
    const label = count == null ? unknownLabel : count > 0 ? `${count.toLocaleString('zh-CN')} 个 MAG 有注释` : '无 MAG 注释';
    return <span className="joint-mag-annotation-status status-lamp" data-annotation-status={status}>{label}</span>;
  };
  const retry = coverage.isError && <button type="button" className="analysis-button"
    onClick={() => coverage.refetch()}>重试注释状态</button>;
  return <div className="joint-evidence__picker">
    <label htmlFor={pickerId}>选择 KO</label>
    <div className="joint-aux-search"><JointCatalogPicker id={pickerId} label="选择 KO" noun="KO" lookupLabel="筛选 KO"
      placeholder={koSearchPlaceholder(entries)} entries={entries} value={value} onChange={onChange}
      filters={filters} renderStatus={renderStatus} catalogStatus={<>
        {revision && <span title={revision}>代表 MAG 发布 {revision.slice(0, 12)}</span>}
        {retry}
      </>} /></div>
    <span className="joint-evidence__annotation-state" aria-live="polite">{value && renderStatus({ value })}</span>
    {retry}
  </div>;
}

export default function JointEvidence({ runKey, cohortKey, koRevision, koSource, koId, onKoChange, kos = EMPTY, linkedSample }) {
  const registry = useMagReleases(cohortKey || '');
  const release = koRevision && registry.data?.items?.find(item => item.modules?.metabolism && item.communityResults?.ko?.revision === koRevision);
  const ditingSource = koSource?.revision === koRevision ? koSource : release?.communityResults.ko;
  const entries = useMemo(() => kos.map(ko => ({ key: ko.id, value: ko.id, label: ko.id, kind: 'KO',
    ...(ko.name && ko.name !== ko.id && { detail: ko.name, aliases: [ko.name] }) })), [kos]);
  const selected = KO_PATTERN.test(koId || '') && kos.find(ko => ko.id === koId);
  const validKo = Boolean(selected);

  return <ChartFrame title="KO 功能证据" subtitle="追溯所选 KO 的代表 MAG 注释、基因坐标与通路关联。" layout="document"
    controls={onKoChange && <EvidenceKoPicker cohortKey={cohortKey} release={release} registry={registry}
      entries={entries} value={validKo ? koId : ''} onChange={onKoChange} />}>
    <div className="joint-evidence__results">
      {linkedSample && validKo && <ChartContextBar summary={<>
        <JointLinkedSample sample={linkedSample} />
        <span>按 {koId} 查询代表 MAG 注释目录</span>
      </>} />}
      {selected && (release || selected.name !== koId) && <ChartContextBar inline summary={<>
        <strong>{selected.name !== koId ? selected.name : koId}</strong>
        {release && <span>代表 MAG 目录 · DRAM2 / KOfam 注释</span>}
      </>} />}
      {registry.isLoading ? <LoadingState message="正在读取 MAG 注释发布…" /> : registry.error ?
        <ErrorState message={registry.error.message} onRetry={registry.refetch} /> : !release ?
        <EmptyState message="当前群落 KO 修订尚无对应的 MAG 功能注释发布。" /> : !validKo ?
        <EmptyState message="选择一个 KO 查看代表 MAG 和基因注释。" /> :
        <EvidenceCarriers key={`${release.key}/${koId}`} cohortKey={cohortKey} release={release} koId={koId} koRevision={koRevision} />}
      {validKo && ditingSource?.datasetSlug && runKey && <DitingPathwayEvidence key={`${ditingSource.revision}/${koId}`}
        runKey={runKey} source={ditingSource} koId={koId} />}
    </div>
  </ChartFrame>;
}
