import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import { useContext, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getCompleteResults, completeResultsDownloadUrl } from './completeResults';
import DataTableViewport, { QUERY_TABLE_PAGE_SIZE } from '../../../shared/data-display/DataTableViewport';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import LoadingState from '../../../shared/ui/feedback/LoadingState';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import ResultAction from '../../../shared/data-display/ResultAction';
import { DatasetSemanticsNotice } from '../../datasets/DatasetDescription';
import { EvidenceContext } from '../../evidence-links/EvidenceLink';
import SpeciesEvidence, { SpeciesMappingNotice, useSpeciesMappings } from '../../evidence-links/SpeciesEvidence';
import EvidenceBatchLink from '../../evidence-links/EvidenceBatchLink';
import useGmrepoComparisonRestriction from '../../evidence-links/useGmrepoComparisonRestriction';
import './complete-results.css';

const COLUMNS = {
  sampleCode: '样本 ID', phenotype: '分组', featureId: '特征 ID', taxonRank: '分类层级',
  kingdom: '域', phylum: '门', class: '纲', order: '目', taxOrder: '目', family: '科', genus: '属',
  species: '种', fullTaxonomy: '完整分类', abundance: '丰度',
  featureName: '特征名称', pathway: '通路', module: '模块',
};
const KO_COLUMNS = { ...COLUMNS, featureId: 'KO 编号', featureName: 'KO 名称' };
const ABUNDANCE_LABELS = {
  relative_abundance: '相对丰度（比例）',
  relative_abundance_percent: '相对丰度（%）',
  percent: '丰度（%）',
  normalized_abundance: '标准化丰度（原值）',
  counts: '计数',
};
const EMPTY_SEARCH = { phenotype: '', sampleCode: '', featureId: '', query: '' };
const GROUPS = ['', 'AD', 'NC'];

function normalizeSearch(value) {
  return {
    phenotype: GROUPS.includes(value.phenotype) ? value.phenotype : '',
    sampleCode: String(value.sampleCode || '').trim(),
    featureId: String(value.featureId || '').trim(),
    query: String(value.query || '').trim(),
  };
}

function sameSearch(left, right) {
  return Object.keys(EMPTY_SEARCH).every(key => left[key] === right[key]);
}

function searchSummary({ phenotype, sampleCode, featureId, query }) {
  return [
    phenotype ? `仅 ${phenotype} 组` : '全部分组',
    sampleCode && `样本 ID = ${sampleCode}`,
    featureId && `特征 ID = ${featureId}`,
    query && `跨字段包含“${query}”`,
  ].filter(Boolean).join(' · ');
}

function restoredResults(runKey, artifactKey) {
  try { return JSON.parse(sessionStorage.getItem(`admeta:evidence:results:${runKey}:${artifactKey}`) || 'null') || {}; } catch { return {}; }
}

export default function CompleteResultsPanel({ runKey, artifactKey, contextNote = null }) {
  const [restored] = useState(() => restoredResults(runKey, artifactKey));
  const chartScope = useContext(EvidenceContext)?.scope?.scope;
  const chartGroup = chartScope?.mode === 'group' && chartScope.groups?.length === 1
    && GROUPS.includes(chartScope.groups[0]) ? chartScope.groups[0] : '';
  const searchNoteId = useId();
  const downloadNoteId = useId();
  const [open, setOpen] = useState(restored.open || false);
  const [page, setPage] = useState(restored.page || 1);
  const [applied, setApplied] = useState(() => normalizeSearch(restored));
  const [draft, setDraft] = useState(applied);
  const pending = normalizeSearch(draft);
  const dirty = !sameSearch(pending, applied);
  const groupKeyword = pending.query.toUpperCase();
  const suggestGroup = groupKeyword === 'AD' || groupKeyword === 'NC';
  const [sortBy, setSortBy] = useState(restored.sortBy || 'sampleCode');
  const [sortDirection, setSortDirection] = useState(restored.sortDirection || 'asc');
  const [selections, setSelections] = useState(() => ({ [`${runKey}:${artifactKey}`]: [...new Set((restored.selectedSpecies || []).map(String))] }));
  const selectionKey = `${runKey}:${artifactKey}`;
  const selected = selections[selectionKey] || [];
  const toggle = id => setSelections(current => { const values = current[selectionKey] || []; return { ...current, [selectionKey]: values.includes(id) ? values.filter(v => v !== id) : [...values, id] }; });
  const filters = { ...applied, sortBy, sortDirection, limit: QUERY_TABLE_PAGE_SIZE, offset: (page - 1) * QUERY_TABLE_PAGE_SIZE };
  const results = useQuery({ queryKey: ['complete-results', runKey, artifactKey, filters],
    queryFn: ({ signal }) => getCompleteResults(runKey, artifactKey, filters, { signal }), enabled: open });
  const apply = search => {
    if (results.isError && page === 1 && sameSearch(search, applied)) {
      void results.refetch();
    }
    setApplied(search);
    setDraft(search);
    setPage(1);
  };
  const data = results.data;
  const columnLabels = {
    ...(data?.featureKind === 'ko' ? KO_COLUMNS : COLUMNS),
    abundance: ABUNDANCE_LABELS[data?.abundanceScale] || COLUMNS.abundance,
  };
  const canDownload = data?.total > 0 && !dirty && !results.isFetching && !results.isError;
  const speciesResults = data && ['species', 'taxonomy'].includes(data.featureKind);
  const comparisonRestriction = useGmrepoComparisonRestriction(speciesResults ? data.datasetSlug : '', data?.datasetRevision);
  const selectable = speciesResults && !comparisonRestriction;
  const mappings = useSpeciesMappings(open && speciesResults ? data.items : [], {
    runKey, artifactKey, sourceRevision: data?.datasetRevision,
  });
  // Keep the measured value next to the sample and feature on narrow tables.
  const leading = ['sampleCode', 'phenotype', 'featureId', 'abundance'];
  const columns = speciesResults ? [
    ...leading.filter(column => data.columns.includes(column)),
    ...data.columns.filter(column => column !== 'featureName' && !leading.includes(column)),
  ] : data?.columns || [];
  const checkedIds = new Set(selected);
  const rememberView = () => {
    try {
      sessionStorage.setItem(`admeta:evidence:results:${runKey}:${artifactKey}`, JSON.stringify({ open: true, page, ...applied, sortBy, sortDirection, selectedSpecies: selected }));
    } catch { /* Navigation still works without storage. */ }
  };
  return <ResultAction kind="results" label="完整结果与下载" title="完整结果查询与下载" hint="独立查询当前版本的全部记录并导出 CSV"
    className="complete-results" open={open} onOpenChange={setOpen}>
      {contextNote ? <p>{contextNote}</p> : null}
      <p>查询当前版本已存储的丰度记录，独立于图表的样本筛选、Top N、聚合和显著性阈值。未记录的样本与特征组合不会补零。</p>
      <div className="analysis-controls">
        <form className="analysis-filter-form complete-results__filters" aria-label="完整结果筛选"
          onSubmit={event => { event.preventDefault(); apply(pending); }}>
          <div className="complete-results__groups">分组
            <SegmentedControl compact role="group" aria-label="完整结果分组">
              {GROUPS.map(group => <button type="button" key={group} aria-pressed={draft.phenotype === group}
                onClick={() => setDraft({ ...draft, phenotype: group })}>{group ? `${group} 组` : '全部'}</button>)}
            </SegmentedControl>
          </div>
          <label>样本 ID（精确）<input value={draft.sampleCode} onChange={e => setDraft({ ...draft, sampleCode: e.target.value })}
            placeholder="完整样本 ID" /></label>
          <label>特征 ID（精确）<input value={draft.featureId} onChange={e => setDraft({ ...draft, featureId: e.target.value })}
            placeholder={data?.featureKind === 'ko' ? '完整 KO 编号' : '完整特征 ID'} /></label>
          <label className="complete-results__keyword">完整结果搜索<input type="search" value={draft.query} aria-describedby={searchNoteId}
            onChange={e => setDraft({ ...draft, query: e.target.value })} placeholder="跨字段关键词" /></label>
          <div className="complete-results__actions">
            <button type="submit" className="analysis-button analysis-button--primary" disabled={!dirty && results.isFetching}>查询完整结果</button>
            <button type="button" className="analysis-button" onClick={() => apply(EMPTY_SEARCH)}>重置筛选</button>
          </div>
        </form>
        <div id={searchNoteId} className="complete-results__hint" aria-live="polite">
          {suggestGroup ? <>
            <span>关键词“{pending.query}”也会匹配样本、特征和注释中的文字。只看 {groupKeyword} 组时请使用分组筛选。</span>
            <button type="button" className="analysis-text-button" onClick={() => apply({ ...pending, phenotype: groupKeyword, query: '' })}>
              改用 {groupKeyword} 分组查询
            </button>
          </> : <>
            <span>各项条件需同时满足。关键词可匹配样本、分组、特征 ID、名称和注释中的部分文字。</span>
            {chartGroup && chartGroup !== draft.phenotype && <button type="button" className="analysis-text-button"
              onClick={() => setDraft({ ...draft, phenotype: chartGroup })}>仅带入本图 {chartGroup} 组，查询后生效</button>}
          </>}
        </div>
        <div className="complete-results__scope" role="status">
          <span>已提交 · {searchSummary(applied)}</span>
          {dirty && <>
            <strong>修改尚未应用，请先查询再下载。</strong>
            <button type="button" className="analysis-text-button" onClick={() => setDraft(applied)}>撤销修改</button>
          </>}
        </div>
        <div className="analysis-filter-form complete-results__sort">
          <label>结果排序<StyledSelect value={sortBy} disabled={dirty} onChange={e => { setSortBy(e.target.value); setPage(1); }}>
            <option value="sampleCode">样本 ID</option><option value="featureId">特征 ID</option><option value="featureName">特征名称</option><option value="phenotype">分组</option><option value="abundance">丰度</option>
          </StyledSelect></label>
          <label>结果方向<StyledSelect value={sortDirection} disabled={dirty} onChange={e => { setSortDirection(e.target.value); setPage(1); }}><option value="asc">升序</option><option value="desc">降序</option></StyledSelect></label>
          {data && !results.isError && <span id={downloadNoteId} className="complete-results__count" role="status">
            <strong>共匹配 {data.total.toLocaleString('zh-CN')} 条</strong>
            {data.groupCounts && <span>AD {data.groupCounts.AD.toLocaleString('zh-CN')} 条 · NC {data.groupCounts.NC.toLocaleString('zh-CN')} 条</span>}
          </span>}
          {canDownload ? <a className="analysis-button" href={completeResultsDownloadUrl(runKey, artifactKey, filters)}
            aria-describedby={downloadNoteId} download>{applied.phenotype
              ? `下载 ${applied.phenotype} 组 · ${data.total.toLocaleString('zh-CN')} 条 CSV`
              : '下载全部匹配结果 CSV'}</a>
            : <button type="button" className="analysis-button" disabled>下载全部匹配结果 CSV</button>}
        </div>
      </div>
      {results.isPending ? <LoadingState variant="compact" message="正在查询完整结果…" /> : results.error ? <ErrorState title="完整结果查询失败" message={results.error.message} onRetry={results.refetch} /> : <>
        {results.isFetching ? <LoadingState variant="inline" message="正在更新完整结果…" /> : null}
        <p className="complete-results__metadata">第 {page} / {Math.max(1, Math.ceil(data.total / QUERY_TABLE_PAGE_SIZE))} 页 · 数据版本 {data.datasetRevision} · <DatasetSemanticsNotice abundanceScale={data.abundanceScale} normalization={data.normalization} /></p>
        {selectable && <div className="complete-species-actions">
          <strong aria-live="polite">已选 {selected.length} 个物种</strong>
          <EvidenceBatchLink selected={selected} data={data} onOpen={rememberView} />
          <button type="button" className="analysis-button" disabled={!selected.length} onClick={() => setSelections(current => ({ ...current, [selectionKey]: [] }))}>清空</button>
          <small>{selected.length ? '同属物种合并为一个属级候选。' : '勾选物种后可查看属级对照。'}</small>
        </div>}
        {comparisonRestriction && <p role="status">{comparisonRestriction}</p>}
        {speciesResults && <SpeciesMappingNotice mappings={mappings} />}
        {data.total ? <DataTableViewport ariaLabel="完整分析结果" className={speciesResults ? `complete-species-table${selectable ? ' complete-species-table--selectable' : ''}` : ''} resizable pageKey={page} pagination={<PaginationControls page={page} pageCount={Math.ceil(data.total / QUERY_TABLE_PAGE_SIZE)} onPageChange={setPage} disabled={dirty || results.isFetching} ariaLabel="完整结果分页" />}>
          <thead><tr>
             {selectable && <th scope="col" className="complete-species-check">加入对照</th>}
             {speciesResults && <th scope="col" className="complete-species-name">物种名称</th>}
            {columns.map(column => <th key={column} scope="col">{columnLabels[column] || column}</th>)}
            {speciesResults && <th scope="col" className="complete-species-evidence">特征证据</th>}
          </tr></thead>
          <tbody>{data.items.map((row, index) => {
            const id = String(row.featureId);
            const checked = selectable && checkedIds.has(id);
            const name = row.featureName || row.species || id;
            const link = { subjectId: id, sourceRevision: data.datasetRevision, datasetSlug: data.datasetSlug, runKey, artifactKey,
              context: { ...applied, page, sortBy, sortDirection, source: '完整丰度记录；单行不代表总体差异' }, onOpen: rememberView };
            return <tr key={`${row.sampleCode}-${id}-${index}`} data-selected={checked || undefined}>
              {selectable && <td className="complete-species-check"><label className="complete-species-check-target"><input type="checkbox" aria-label={`加入属级对照 ${name}（${id}，${row.sampleCode}）`} checked={checked} onChange={() => toggle(id)} /></label></td>}
              {speciesResults && <th scope="row" className="complete-species-name"><span>{name}</span><SpeciesEvidence {...link} mappings={mappings} className="complete-species-compact-link" /></th>}
              {columns.map(column => <td key={column}>{row[column] == null ? '—' : String(row[column])}</td>)}
              {speciesResults && <td className="complete-species-evidence"><SpeciesEvidence {...link} mappings={mappings} /></td>}
            </tr>;
          })}</tbody>
        </DataTableViewport> : <p role="status">没有匹配的完整结果。请检查分组和完整 ID，或重置筛选后重试。</p>}
      </>}
  </ResultAction>;
}
