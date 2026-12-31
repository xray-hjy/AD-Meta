import { useEffect, useMemo, useRef, useState } from 'react';
import useDebouncedValue from '../../../shared/lib/useDebouncedValue';
import useScopedFeatures from '../../../analysis/session/scope/useScopedFeatures';
import { addFeatureToPool, MAX_PLOTTED_FEATURES } from '../../../analysis/session/selection/useFeatureSelection';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import SpeciesEvidence, { SpeciesMappingNotice, useSpeciesMappings } from '../../../analysis/evidence-links/SpeciesEvidence';
import ResearchObjectStatus from '../../../analysis/session/selection/ResearchObjectStatus';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import LoadingState from '../../../shared/ui/feedback/LoadingState';
import EntityLookupDialog, { LookupIcon } from '../../../shared/ui/selection/EntityLookupDialog';
import '../../../shared/ui/selection/selection-controls.css';

import { useLookupBatch } from './useLookupBatch';

const PAGE_SIZE = 25;
const nameOf = feature => feature.shortName || feature.fullName || feature.featureId;

function LookupDialog({ projection, featureLookup, items, onLocate, onClose, featureLabel, evidenceEnabled, maxSelected, applyHint }) {
  const { runKey, artifactKey, scope } = projection;
  const isRanked = projection.payload?.featureSelection?.mode === 'ranked';
  const { pool, onPoolChange, applying, rankBasis, globalRanks, rankLimit, onRankPage } = featureLookup;
  const dialog = useRef(null);
  const input = useRef(null);
  const results = useRef(null);
  const [displayFilter, setDisplayFilter] = useState('all');
  const [poolFilter, setPoolFilter] = useState('all');
  const [referenceFilter, setReferenceFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [pagination, setPagination] = useState({ key: '', page: 1 });
  const [settledCatalog, setSettledCatalog] = useState(null);
  const [notice, setNotice] = useState('');
  const query = search.trim();
  const debouncedQuery = useDebouncedValue(query);
  const inChart = useMemo(() => new Set(items.map(feature => String(feature.featureId))), [items]);
  const poolById = useMemo(() => new Map(pool.map(feature => [String(feature.featureId), feature])), [pool]);
  const poolAtPlotLimit = pool.filter(feature => feature.included !== false).length >= maxSelected;
  const filters = useMemo(() => {
    let include = displayFilter === 'shown' ? [...inChart] : null;
    const exclude = new Set(displayFilter === 'hidden' ? inChart : []);
    if (poolFilter === 'pooled') {
      include = include ? include.filter(id => poolById.has(id)) : [...poolById.keys()];
    }
    if (poolFilter === 'outside') {
      for (const id of poolById.keys()) exclude.add(id);
    }
    return {
      ...(include ? { includeFeatureIds: include } : {}),
      ...(exclude.size ? { excludeFeatureIds: [...exclude] } : {}),
      ...(referenceFilter !== 'all' ? { gmrepoReferenceStatus: referenceFilter } : {}),
    };
  }, [displayFilter, poolFilter, referenceFilter, inChart, poolById]);
  const hasCriteria = Boolean(query) || Object.keys(filters).length > 0;
  const catalogKey = JSON.stringify([runKey, artifactKey, scope, rankBasis, query, filters]);
  const pageKey = JSON.stringify([runKey, artifactKey, scope, rankBasis, debouncedQuery, filters]);
  const requestedPage = pagination.key === pageKey ? pagination.page : 1;
  const offset = (requestedPage - 1) * PAGE_SIZE;
  const request = useMemo(() => ({ scope, query: debouncedQuery, featureIds: [], limit: PAGE_SIZE, offset, ...filters,
    ...(rankBasis ? { rankBasis } : {}) }),
  [scope, debouncedQuery, offset, filters, rankBasis]);
  const catalog = useScopedFeatures(runKey, artifactKey, request);
  const loading = query !== debouncedQuery || catalog.loading || catalog.placeholder;
  const error = !loading ? catalog.error : null;
  const currentCatalog = !loading && !error ? catalog.data : null;
  const matchingCatalog = settledCatalog?.key === catalogKey ? settledCatalog.data : null;
  const previousPage = loading && matchingCatalog;
  const total = (currentCatalog || matchingCatalog)?.total || 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const visibleCatalog = currentCatalog || previousPage;
  const rows = visibleCatalog?.items || [];
  const pageMappings = visibleCatalog?.gmrepoMappings;
  const queriedMappings = useSpeciesMappings(!evidenceEnabled || pageMappings ? [] : rows, { runKey, artifactKey });
  const mappings = pageMappings ? { data: pageMappings } : queriedMappings;

  const batch = useLookupBatch({ runKey, artifactKey, request, catalogKey, rows, total, poolById,
    maxSelected, onPoolChange, setNotice, disabled: Boolean(loading || error || applying) });

  function changeFilter(setFilter, value) {
    setFilter(value);
    setPagination({ key: '', page: 1 });
    setNotice(batch.selection.size ? '筛选条件已更改，已清空查找列表中的勾选。' : '');
  }

  useEffect(() => {
    if (currentCatalog) setSettledCatalog({ key: catalogKey, data: currentCatalog });
  }, [catalogKey, currentCatalog]);
  useEffect(() => {
    if (!loading) results.current?.scrollTo?.({ top: 0 });
  }, [loading, pageKey, requestedPage]);

  return <EntityLookupDialog dialogRef={dialog} searchRef={input} onClose={onClose} title={`查找${featureLabel}`} closeLabel={`关闭${featureLabel}查询`}
    searchLabel={`搜索${featureLabel}`} placeholder={evidenceEnabled ? '输入物种名称、分类路径或 ID' : `输入${featureLabel}名称或 ID`}
    query={search} onQueryChange={value => changeFilter(setSearch, value)} filters={
      <div className="entity-lookup__status-filters" role="group" aria-label={`按状态筛选${featureLabel}`}>
          <label>展示状态<StyledSelect aria-label="展示状态" value={displayFilter}
            onChange={event => changeFilter(setDisplayFilter, event.target.value)}>
            <option value="all">全部展示状态</option><option value="shown">已展示</option><option value="hidden">未展示</option>
          </StyledSelect></label>
          <label>对象池状态<StyledSelect aria-label="对象池状态" value={poolFilter}
            onChange={event => changeFilter(setPoolFilter, event.target.value)}>
            <option value="all">全部入池状态</option><option value="pooled">已纳入对象池</option><option value="outside">未纳入对象池</option>
          </StyledSelect></label>
          {evidenceEnabled && <label>GMrepo 参考<StyledSelect aria-label="GMrepo 参考" value={referenceFilter}
            onChange={event => changeFilter(setReferenceFilter, event.target.value)}>
            <option value="all">全部参考状态</option>
            <option value="mapped">有属级参考</option>
            <option value="needs_review">分类待核查</option>
            <option value="no_reference_match">暂无对应</option>
          </StyledSelect></label>}
        </div>
      } status={<>
        {loading ? <LoadingState variant="inline" message={previousPage ? `正在加载第 ${requestedPage} 页…` : '正在检索…'} />
          : <span>{error ? `${featureLabel}目录加载失败` : `${total.toLocaleString('zh-CN')} 个${hasCriteria ? '匹配结果' : featureLabel}`}</span>}
        <span>当前图表 {items.length} 个 · 对象池 {pool.length} 个</span>
        {evidenceEnabled && <SpeciesMappingNotice mappings={mappings} />}
      </>} toolbar={batch.toolbar} resultsRef={results} resultsLabel={`${featureLabel}查询结果`} busy={loading} footer={<>
        <span role="status">{notice || (batch.selection.size > 0 ? '翻页保留勾选，切换筛选条件会清空。按住 Shift 可在本页连续选择。' : '') || applyHint || `在研究对象区应用选择后，图表会按已勾选的${featureLabel}更新。`}</span>
        <PaginationControls page={page} pageCount={pageCount} ariaLabel={`${featureLabel}查询分页`} disabled={loading || Boolean(error) || batch.busy}
          onPageChange={next => setPagination({ key: pageKey, page: next })} />
      </>}>
        {error ? <div className="entity-lookup__empty" role="alert"><span>{error}</span>
          <button type="button" className="analysis-button" onClick={() => catalog.retry()}>重试</button></div> : null}
        {!loading && !error && !rows.length && <p className="entity-lookup__empty">没有找到匹配{featureLabel}</p>}
        <div className="entity-lookup__rows boxplot-lookup__rows" inert={Boolean(previousPage)}>{rows.map(feature => {
          const id = String(feature.featureId), name = nameOf(feature), poolItem = poolById.get(id);
          const plotted = inChart.has(id);
          const rank = globalRanks ? globalRanks[id] : rankLimit != null
            ? feature.rank <= rankLimit ? feature.rank : null
            : isRanked && plotted ? feature.rank : null;
          return <div className="entity-lookup__row" role="listitem" tabIndex={-1} key={id} data-checked={batch.selection.has(id) || undefined}>
            <input type="checkbox" className="lookup-choice" aria-label={`选择 ${name}`} title="按住 Shift 点击可连续勾选本页多项"
              checked={batch.selection.has(id)} disabled={batch.locked}
              onChange={event => batch.toggle(feature, event.nativeEvent.shiftKey)} />
            <div className="entity-lookup__identity">
              <strong>{name}</strong>
              {feature.fullName && feature.fullName !== name && <small title={feature.fullName}>{feature.fullName}</small>}
              <ResearchObjectStatus plotted={plotted} poolItem={poolItem} />
            </div>
            <div className="entity-lookup__row-end">
              <div className="entity-lookup__actions">
                {plotted && onLocate && <button type="button" className="analysis-button" aria-label={`定位分面 ${name}`}
                  onClick={() => { dialog.current.close(); onLocate(id); }}>定位分面</button>}
                {!plotted && rank > 0 && onRankPage && <button type="button" className="analysis-button" aria-label={`定位排名结果 ${name}`}
                  onClick={() => { dialog.current.close(); onRankPage(rank); }}>定位结果页</button>}
                {!poolItem && <button type="button" className="analysis-button" aria-label={`快捷加入对象池 ${name}`} disabled={batch.locked}
                  onClick={event => {
                    event.currentTarget.closest('[role="listitem"]')?.focus({ preventScroll: true });
                    onPoolChange(current => addFeatureToPool(current, feature, maxSelected));
                    setNotice(poolAtPlotLimit
                      ? `已将 ${name} 加入对象池。已勾选 ${maxSelected} 个${featureLabel}，此项暂不绘图。`
                      : `已将 ${name} 加入对象池，应用选择后更新图表。`);
                  }}>加入对象池</button>}
                {evidenceEnabled && <SpeciesEvidence subjectId={id} mappings={mappings} />}
              </div>
              {rank > 0 && <span className="ranked-result-badge" title="当前图表口径下的全局排名">Top {rank.toLocaleString()}</span>}
            </div>
          </div>;
        })}</div>
    </EntityLookupDialog>;
}

export default function BoxplotFeatureLookup({ triggerRef, featureLabel = '物种', evidenceEnabled = true, maxSelected = MAX_PLOTTED_FEATURES, disabled = false, ...props }) {
  const [open, setOpen] = useState(false);
  return <>
    <button ref={triggerRef} type="button" className="analysis-button entity-lookup-trigger" aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}>
      <LookupIcon />
      查找{featureLabel}
    </button>
    {open && <LookupDialog {...props} featureLabel={featureLabel} evidenceEnabled={evidenceEnabled} maxSelected={maxSelected} onClose={() => setOpen(false)} />}
  </>;
}
