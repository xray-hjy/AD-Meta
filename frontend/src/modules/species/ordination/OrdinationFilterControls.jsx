import { Fragment, useId, useMemo, useState } from 'react';
import DataTableViewport from '../../../shared/data-display/DataTableViewport';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import LoadingState from '../../../shared/ui/feedback/LoadingState';
import { rankedDisplayOptions } from '../../../analysis/session/selection/rankedDisplay';
import useOrdinationFilterPreview from './useOrdinationFilterPreview';
import './ordination-filter.css';

const OPTIONS = [
  ['top_n', '高丰度 Top N 子集'], ['standard', '标准 · 0.01% / 10% 样本'],
  ['unfiltered', '全部可用物种'], ['inclusive', '宽松 · 0.001% / 5% 样本'],
  ['robust', '严格 · 0.05% / 20% 样本'], ['custom', '自定义筛选'],
];

function readSettings(parameters, topN, fallbackMode) {
  return {
    mode: parameters.filterPreset || fallbackMode,
    count: String(topN),
    abundance: String(Number((parameters.minimumRelativeAbundance * 100).toPrecision(12))),
    prevalence: String(Number((parameters.minimumPrevalence * 100).toPrecision(12))),
  };
}

function percentInput(value) {
  const parsed = Number(value);
  return value.trim() !== '' && Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 ? parsed / 100 : null;
}

const asPercent = value => value == null ? '—' : `${(value * 100).toFixed(2)}%`;

function filterLabel({ mode, count, abundance, prevalence }) {
  if (mode === 'top_n') return `高丰度 Top ${count}`;
  if (mode === 'custom') return `自定义 · ${abundance}% / ${prevalence}% 样本`;
  return OPTIONS.find(([value]) => value === mode)?.[1];
}

// Limit the mounted rows, while searching the entire preview (including the lineage).
const PREVIEW_PAGE_SIZE = 50;

function FilterPreviewTable({ rows }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(null);
  const query = search.trim().toLowerCase();
  const matches = useMemo(() => query ? rows.filter(row => row.feature.toLowerCase().includes(query)) : rows, [query, rows]);
  const pageCount = Math.ceil(matches.length / PREVIEW_PAGE_SIZE);
  const offset = (page - 1) * PREVIEW_PAGE_SIZE;
  function goTo(next) {
    setPage(next);
    setExpanded(null);
  }
  return <div className="ordination-filter__preview">
    <div className="ordination-filter__search">
      <input type="search" aria-label="查找筛选明细中的物种" placeholder="搜索物种名称或分类路径"
        value={search} onChange={event => { setSearch(event.target.value); goTo(1); }} />
      <span role="status">{matches.length
        ? `${offset + 1}–${Math.min(offset + PREVIEW_PAGE_SIZE, matches.length)} / ${matches.length} 个物种`
        : '没有匹配的物种'}</span>
    </div>
    {matches.length > 0 && <DataTableViewport ariaLabel="物种筛选明细" className="ordination-filter__table"
      pageKey={`${query}:${page}`} maxHeight={320}
      pagination={pageCount > 1 && <PaginationControls compact ariaLabel="物种筛选明细分页"
        page={page} pageCount={pageCount} onPageChange={goTo} />}>
      <thead><tr><th>物种</th><th>平均相对丰度</th><th>达到阈值样本比例</th><th>结果</th></tr></thead>
      <tbody>{matches.slice(offset, offset + PREVIEW_PAGE_SIZE).map(row => {
        const name = row.feature.split('|').at(-1).replace(/^s__/, '') || row.feature;
        const open = expanded === row.feature;
        return <Fragment key={row.feature}>
          <tr>
            <td>{row.feature === name ? name : <button type="button" aria-expanded={open} title={row.feature}
              onClick={() => setExpanded(open ? null : row.feature)}>{name}</button>}</td>
            <td>{(row.meanRelativeAbundance * 100).toPrecision(4)}%</td>
            <td>{(row.prevalence * 100).toFixed(1)}%</td><td>{row.status === 'displayed' ? '保留' : '排除'}</td>
          </tr>
          {open && <tr><td colSpan={4}>{row.feature}</td></tr>}
        </Fragment>;
      })}</tbody>
    </DataTableViewport>}
  </div>;
}

export default function OrdinationFilterControls({
  runKey, artifactKey, kind, scope, appliedScopeLabel, scopeFields, scopeDetails, scopeChanged, scopeReady, scopeIssue,
  topN, parameters, onChange, applying, applyFailed,
}) {
  const fallbackMode = kind === 'pca' ? 'top_n' : 'standard';
  const editorId = useId();
  const [expanded, setExpanded] = useState(false);
  const [edit, setEdit] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const applied = readSettings(parameters, topN, fallbackMode);
  const draft = edit?.parameters === parameters && edit.topN === topN ? edit.draft : applied;
  const { mode, count, abundance, prevalence } = draft;
  const isTop = mode === 'top_n';
  const isCustom = mode === 'custom';
  const chosenCount = isTop ? Number(count) : topN;
  const minimumAbundance = percentInput(abundance);
  const minimumPrevalence = percentInput(prevalence);
  const valid = isTop ? Number.isInteger(chosenCount) && chosenCount >= 2 && chosenCount <= 500
    : !isCustom || (minimumAbundance != null && minimumPrevalence != null);
  const dirty = scopeChanged || mode !== applied.mode || (isTop && chosenCount !== topN)
    || (isCustom && (minimumAbundance !== percentInput(applied.abundance) || minimumPrevalence !== percentInput(applied.prevalence)));
  const nextParameters = { ...parameters, filterPreset: mode, ...(isCustom && valid && {
    minimumRelativeAbundance: minimumAbundance, minimumPrevalence,
  }) };
  const body = valid && scopeReady ? JSON.stringify({ scope, topN: chosenCount, parameters: nextParameters }) : null;
  const { preview: current, retryPreview } = useOrdinationFilterPreview(runKey, artifactKey, kind, body);

  const update = (key, value) => setEdit({ parameters, topN, draft: { ...draft, [key]: value } });
  const result = current?.result;
  const filter = result?.filter;
  const topPresets = rankedDisplayOptions(Math.min(500, filter?.sourceFeatureCount ?? 500)).presets.filter(n => n >= 2);
  const samples = result?.sampleFiltering;
  const insufficient = result && (filter.selectedCount < 2 || samples.selectedSampleCount < 3);
  const help = isTop
    ? '按当前有效样本的平均相对丰度选取前 N 个物种，适合查看高丰度子集。'
    : mode === 'unfiltered'
      ? '使用当前样本范围内的全部输入物种，适合作为筛选前的对照。'
      : '保留在指定比例的有效样本中达到单样本丰度阈值的物种。阈值为 0 时只计丰度大于 0 的检出。';
  const previewStatus = !scopeReady ? scopeIssue || '正在读取样本范围…'
    : !valid ? (isTop ? '请输入 2–500 的整数。' : '请输入 0–100% 的有效阈值。')
    : current?.error ? `预览失败。 ${current.error}`
      : !result ? '正在预览筛选…'
        : insufficient ? '当前筛选至少需要保留 3 个有效样本和 2 个物种。' : null;
  const appliedStatus = applying ? '正在重新计算，仍显示上一次结果。'
    : applyFailed ? '重新计算失败，仍显示上一次结果。'
      : dirty ? '条件尚未应用，当前图仍为上次计算结果。' : null;
  const showPreview = previewStatus && (expanded || !appliedStatus);
  const message = showPreview ? previewStatus : appliedStatus || '当前条件已应用。';
  const waiting = showPreview ? (scopeReady ? valid && !current : !scopeIssue) : applying;
  const statusLine = (
    <p className="ordination-filter__status" role={waiting ? undefined : 'status'} data-pending={dirty || applyFailed || undefined}>
      {waiting ? <LoadingState variant="inline" message={message} /> : message}
    </p>
  );
  const counts = result && <>
    <li>保留物种 <strong>{filter.selectedCount} / {filter.sourceFeatureCount}</strong></li>
    <li>有效样本 <strong>{samples.selectedSampleCount} / {samples.sourceSampleCount}</strong></li>
  </>;

  return <section className="ordination-filter" aria-label="物种筛选工作区">
    <div className="ordination-filter__summary">
      <strong>{appliedScopeLabel}</strong>
      <span>{filterLabel(applied)}</span>
      {!expanded && !dirty && !applying && !applyFailed && counts &&
        <ul className="ordination-filter__metrics" aria-label="筛选统计">{counts}</ul>}
      {!expanded && statusLine}
      <button className="analysis-button ordination-filter__toggle" type="button" aria-expanded={expanded}
        aria-controls={editorId} onClick={() => setExpanded(value => !value)}>
        {expanded ? '收起筛选' : '筛选与明细'}
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
    </div>
    <div id={editorId} className="ordination-filter__editor" hidden={!expanded}>
      <div className="ordination-filter__fields">
        {scopeFields}
        <label>物种范围<StyledSelect aria-label="物种范围" value={mode} onChange={event => update('mode', event.target.value)}>
          {OPTIONS.map(([value, label]) => <option key={value} value={value}>
            {label}{value === fallbackMode ? '（默认）' : ''}
          </option>)}
        </StyledSelect></label>
        {isCustom && <>
          <label>单样本最低相对丰度（%）<input type="number" min="0" max="100" step="any" value={abundance}
            onChange={event => update('abundance', event.target.value)} /></label>
          <label>最低样本比例（%）<input type="number" min="0" max="100" step="any" value={prevalence}
            onChange={event => update('prevalence', event.target.value)} /></label>
        </>}
        {isTop && <label>参与计算的物种数<input type="number" min="2" max="500" step="1" value={count}
          onChange={event => update('count', event.target.value)} /></label>}
        {isTop && <label>常用 Top N<StyledSelect value={topPresets.includes(chosenCount) ? chosenCount : ''}
          onChange={event => update('count', event.target.value)}>
          <option value="" disabled>选择数量</option>
          {topPresets.map(n => <option key={n} value={n}>Top {n}</option>)}
        </StyledSelect></label>}
      </div>
      {scopeDetails}
      <p className="ordination-filter__help">{help}</p>
      <div className="ordination-filter__footer">
        <button type="button" className="analysis-button analysis-button--primary"
          disabled={!valid || !result || !dirty || insufficient || applying}
          onClick={() => {
            onChange(scope, chosenCount, nextParameters);
            setExpanded(false);
          }}>应用筛选并重新计算</button>
        {current?.error && <button type="button" className="analysis-button"
          onClick={retryPreview}>重试预览</button>}
        {expanded && statusLine}
        {result && <ul className="ordination-filter__metrics" aria-label="筛选预览">
          {expanded && counts}
          <li>保留丰度 <strong>平均 {asPercent(filter.retainedMass.mean)} · 最低 {asPercent(filter.retainedMass.minimum)}</strong></li>
        </ul>}
      </div>
      <div className="ordination-filter__details">
        {result && <>
          {Boolean(samples.excludedZeroTotalSamples.length || samples.excludedZeroAfterFilterSamples.length) && (
            <details>
              <summary>查看排除的样本（{samples.zeroTotalSampleCount + samples.zeroAfterFilterSampleCount} 个）</summary>
              <p>原始总丰度为零 {samples.excludedZeroTotalSamples.join('、') || '无'}</p>
              <p>筛选后总丰度为零 {samples.excludedZeroAfterFilterSamples.join('、') || '无'}</p>
            </details>
          )}
          <details open={detailsOpen} onToggle={event => setDetailsOpen(event.currentTarget.open)}>
            <summary>查看本次筛选明细（{result.rows.length} 个物种）</summary>
            {expanded && detailsOpen && <FilterPreviewTable key={current.key} rows={result.rows} />}
          </details>
        </>}
        <details><summary>怎样选择阈值</summary>
          <p>至少保留 3 个有效样本和 2 个物种。标准、宽松和严格是项目探索预设。筛选只使用丰度和检出率，做组间比较时先按研究问题确定阈值，再查看分组结果。</p>
        </details>
      </div>
    </div>
  </section>;
}
