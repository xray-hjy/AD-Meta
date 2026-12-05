import { useEffect, useMemo, useRef, useState } from 'react';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import useDebouncedValue from '../../../shared/lib/useDebouncedValue';
import useScopedFeatures from '../scope/useScopedFeatures';
import { addFeatureToPool, editFeaturePool, getFeaturePool, MAX_PLOTTED_FEATURES } from './useFeatureSelection';
import EntityAutocomplete from '../../../shared/ui/selection/EntityAutocomplete';
import LoadingState from '../../../shared/ui/feedback/LoadingState';
import SpeciesEvidence, { SpeciesMappingNotice, useSpeciesMappings } from '../../evidence-links/SpeciesEvidence';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import ResearchObjectStatus from './ResearchObjectStatus';
import { rankedDisplayOptions } from './rankedDisplay';
import './boxplot-feature-selector.css';
import '../../../shared/ui/selection/selection-controls.css';

const PAGE_SIZE = 50;
const EMPTY_ITEMS = [];
const DISPLAY_EXCLUSIONS = {
  below_pooled_prevalence: '检验前未达到合并样本检出率要求',
  below_prevalence_threshold: '未达到最低检出比例',
  q_value_threshold: '未通过 q 值阈值',
  effect_size_threshold: '未通过效应量阈值',
};

function normalizeFeature(item) {
  return {
    featureId: String(item.featureId),
    fullName: String(item.fullName || item.featureId),
    shortName: String(item.shortName || item.fullName || item.featureId),
    rank: Number(item.rank) || null,
    detectedSampleCount: Number(item.detectedSampleCount) || 0,
    prevalence: Number(item.prevalence) || 0,
    included: item.included !== false,
  };
}

function FeatureIdentity({ feature }) {
  return <details className="boxplot-feature-identity">
    <summary>完整名称与 ID</summary>
    <span>{feature.fullName}</span><code>{feature.featureId}</code>
  </details>;
}

export default function ResearchObjectSelector({
  runKey, artifactKey, scope, value, onChange,
  onApply = () => {}, onReset = () => {}, isDirty = false, dirtyCount = 0,
  applying = false, refreshError = null, plottedItems = EMPTY_ITEMS, plottedCount = plottedItems.length,
  pool, sourceFeatureCount, featureLabel = '物种', evidenceEnabled = false, config = {},
  showRankedControls = true, maxSelected = MAX_PLOTTED_FEATURES, poolActions = null, disabled = false,
  notDisplayed = EMPTY_ITEMS, rankingControl = null, pagedRanking = false, rankedItems = plottedItems, ranks,
  poolSelectionActive = true, filterBulkSelection = false,
}) {
  const { defaultLimit = 30, rankedLimits: baseLimits = [10, 20, 30, 50, 100, 200, 500],
    warningThreshold = 30, strongWarningThreshold = 100 } = config || {};
  const requestedLimit = value.limit || defaultLimit;
  const featureCount = sourceFeatureCount ?? requestedLimit;
  const { presets: rankedLimits } = rankedDisplayOptions(featureCount, baseLimits);
  const rankedLimit = rankedLimits.findLast(limit => limit <= requestedLimit) ?? rankedLimits[0] ?? '';
  const [search, setSearch] = useState('');
  const [poolSearch, setPoolSearch] = useState('');
  const [poolFilter, setPoolFilter] = useState('all');
  const [poolRequestedPage, setPoolPage] = useState(1);
  const poolItems = useMemo(() => pool ?? getFeaturePool(value, plottedItems), [pool, value, plottedItems]);
  const plottedIds = useMemo(() => new Set(plottedItems.map(item => String(item.featureId))), [plottedItems]);
  const exclusionById = useMemo(() => new Map(notDisplayed.map(({ featureId, reason }) =>
    [String(featureId), DISPLAY_EXCLUSIONS[reason] || '未达到当前图的展示条件'])), [notDisplayed]);
  const [pagination, setPagination] = useState({ identity: '', offset: 0 });
  const listRef = useRef(null);
  const poolListRef = useRef(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 220);
  const identity = JSON.stringify([runKey, artifactKey, scope, debouncedSearch]);
  // A new search or scope always starts on page one, without an intermediate old-page request.
  const offset = pagination.identity === identity ? pagination.offset : 0;
  const queryRequest = useMemo(() => ({ scope, query: debouncedSearch, featureIds: [], limit: PAGE_SIZE, offset }),
    [debouncedSearch, offset, scope]);
  const featuresState = useScopedFeatures(runKey, artifactKey, queryRequest, showRankedControls && value.mode === 'explicit');
  const busy = featuresState.fetching || featuresState.loading || featuresState.placeholder || debouncedSearch !== search.trim();
  const candidates = useMemo(() => busy || featuresState.error ? [] : (featuresState.data?.items || []).map(normalizeFeature),
    [busy, featuresState.data?.items, featuresState.error]);
  const selectedIds = useMemo(() => new Set(poolItems.map(item => String(item.featureId))), [poolItems]);
  const includedCount = poolItems.filter(item => item.included !== false).length;
  const filteredPool = useMemo(() => {
    const term = poolSearch.trim().toLocaleLowerCase();
    return poolItems.filter(item => (
      (poolFilter === 'all' || (poolFilter === 'paused' ? item.included === false
        : plottedIds.has(String(item.featureId)) === (poolFilter === 'shown')))
      && (!term || [item.fullName, item.shortName, item.featureId].some(text => String(text).toLocaleLowerCase().includes(term)))
    ));
  }, [poolFilter, poolSearch, poolItems, plottedIds]);
  const useFilteredBulk = filterBulkSelection && (Boolean(poolSearch.trim()) || poolFilter !== 'all');
  const bulkItems = useFilteredBulk ? filteredPool : poolItems;
  const bulkIncludedCount = useFilteredBulk ? filteredPool.filter(item => item.included !== false).length : includedCount;
  const bulkUncheckedCount = bulkItems.length - bulkIncludedCount;
  const poolPageCount = Math.max(1, Math.ceil(filteredPool.length / PAGE_SIZE));
  const poolPage = Math.min(poolRequestedPage, poolPageCount);
  const poolOffset = (poolPage - 1) * PAGE_SIZE;
  const poolPageItems = filteredPool.slice(poolOffset, poolOffset + PAGE_SIZE);
  const showEvidence = evidenceEnabled && !isDirty;
  const mappings = useSpeciesMappings(showEvidence ? [...candidates, ...poolPageItems] : EMPTY_ITEMS, { runKey, artifactKey });
  const totalCount = Number(featuresState.data?.total) || 0;
  const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const page = Math.floor(offset / PAGE_SIZE) + 1;

  useEffect(() => { setPagination({ identity, offset: 0 }); }, [identity]);
  useEffect(() => { listRef.current?.scrollTo?.({ top: 0 }); }, [identity, offset]);
  useEffect(() => { poolListRef.current?.scrollTo?.({ top: 0 }); }, [poolPage, poolSearch, poolFilter]);

  const editPool = edit => onChange(current => editFeaturePool(current, rankedItems, edit));
  const addFeature = feature => editPool(current => addFeatureToPool(current, feature, maxSelected));
  const removeFeature = featureId => editPool(current => ({
    ...current, items: current.items.filter(item => String(item.featureId) !== String(featureId)),
  }));
  const toggleFeature = featureId => editPool(current => ({
    ...current, items: current.items.map(item => String(item.featureId) === String(featureId)
      ? { ...item, included: item.included === false } : item),
  }));
  const setBulkIncluded = included => {
    const bulkIds = useFilteredBulk ? new Set(bulkItems.map(item => String(item.featureId))) : null;
    editPool(current => ({
      ...current, items: current.items.map(item => {
        if ((bulkIds && !bulkIds.has(String(item.featureId))) || (item.included !== false) === included) return item;
        return { ...item, included };
      }),
    }));
  };

  return <section className="boxplot-feature-selector" aria-label={`${featureLabel}选择`}>
    {showEvidence && <SpeciesMappingNotice mappings={mappings} />}
    <fieldset className="boxplot-selector-fields" disabled={applying || disabled}>
      <legend className="projection-controls__label">{featureLabel}选择</legend>
      {showRankedControls && <SegmentedControl className="projection-segments" role="group" aria-label="选择方式">
        <button type="button" className={value.mode === 'ranked' ? 'is-active' : ''} aria-pressed={value.mode === 'ranked'}
          onClick={() => onChange(current => ({ ...current, mode: 'ranked' }))}>按丰度排名</button>
        <button type="button" className={value.mode === 'explicit' ? 'is-active' : ''} aria-pressed={value.mode === 'explicit'}
          onClick={() => editPool(current => current)}>自定义{featureLabel}</button>
      </SegmentedControl>}
      {rankingControl}
      {showRankedControls && (value.mode === 'ranked' ? !rankingControl && <div className="boxplot-selector-ranked">
        <label htmlFor="boxplot-ranked-limit">参与计算的{featureLabel}数</label>
        <StyledSelect id="boxplot-ranked-limit" value={rankedLimit} disabled={!rankedLimits.length}
          onChange={event => onChange(current => ({ ...current, limit: Number(event.target.value) }))}>
          {!rankedLimits.length && <option value="">暂无可用{featureLabel}</option>}
          {rankedLimits.map(limit => <option key={limit} value={limit}>Top {limit}</option>)}
        </StyledSelect>
        <p>按当前分析范围内的平均丰度降序排名，包含零值；切换范围时重新排名。应用后，Top N 自动纳入对象池。</p>
      </div> : (
        <div className="boxplot-selector-lookup">
          <label htmlFor="boxplot-feature-search">检索全部{featureLabel}</label>
          <EntityAutocomplete id="boxplot-feature-search" label={`检索全部${featureLabel}`} value={search}
            placeholder={`输入${featureLabel}名称或分类路径`} onChange={setSearch}
            onSelect={id => { const feature = candidates.find(item => item.featureId === id); if (feature) { addFeature(feature); setSearch(''); } }}
            items={candidates.slice(0, 20).map(feature => ({ key: feature.featureId, value: feature.featureId,
              label: feature.shortName, detail: feature.fullName, kind: selectedIds.has(feature.featureId) ? '已入池' : featureLabel }))}
            total={totalCount} loading={busy} error={featuresState.error}
            note="选择加入对象池，应用后更新图表；全部匹配结果见下方列表" />
          <p className="boxplot-selector-status" aria-live="polite">
            {featuresState.error ? `候选${featureLabel}加载失败：${featuresState.error}` : busy ? <LoadingState variant="inline" message={`正在检索${featureLabel}…`} />
              : `共 ${totalCount} 个${debouncedSearch ? '匹配结果' : featureLabel} · 本页 ${candidates.length ? offset + 1 : 0}–${offset + candidates.length}`}
          </p>
          <div className="boxplot-selector-candidates" ref={listRef} role="list" aria-label={`候选${featureLabel}`} aria-busy={busy || undefined}>
            {candidates.map(feature => {
              const selected = selectedIds.has(feature.featureId);
              return <div key={feature.featureId} className={`boxplot-selector-candidate${selected ? ' is-selected' : ''}`} role="listitem">
                <div className="boxplot-selector-name"><strong>{feature.shortName}</strong>
                  <small>#{feature.rank} · 检出 {feature.detectedSampleCount} 样本 · {(feature.prevalence * 100).toFixed(1)}%</small>
                  <FeatureIdentity feature={feature} />
                </div>
                <div className="boxplot-selector-row-actions">
                  <button type="button" className="analysis-button" disabled={selected} aria-label={`添加到对象池 ${feature.shortName}`}
                    onClick={() => addFeature(feature)}>{selected ? '已入池' : '加入池'}</button>
                  {showEvidence ? <SpeciesEvidence subjectId={feature.featureId} mappings={mappings} /> : null}
                </div>
              </div>;
            })}
            {!busy && !featuresState.error && !candidates.length ? <p className="boxplot-selector-status">没有找到匹配的{featureLabel}</p> : null}
          </div>
          <nav className="boxplot-selector-pagination" aria-label={`候选${featureLabel}分页`}>
            <button type="button" className="analysis-button" disabled={busy || Boolean(featuresState.error) || page <= 1}
              onClick={() => setPagination({ identity, offset: Math.max(0, offset - PAGE_SIZE) })}>上一页候选</button>
            <span>{busy ? '检索中' : `第 ${page} / ${pageCount} 页`}</span>
            <button type="button" className="analysis-button" disabled={busy || Boolean(featuresState.error) || page >= pageCount}
              onClick={() => setPagination({ identity, offset: offset + PAGE_SIZE })}>下一页候选</button>
          </nav>
        </div>
      ))}
      <div className="boxplot-selector-pool">
        <div className="boxplot-selector-pool-heading"><strong>对象池 {poolItems.length} 个{featureLabel}</strong>
          <span>{poolSelectionActive ? '待绘图' : '池内已勾选'} {includedCount} 个</span></div>
        <p className="boxplot-selector-status">{value.mode === 'ranked'
          ? pagedRanking ? '按排名浏览。可在查找列表里将感兴趣的对象加入自选池。' : '编辑池内对象会转为自定义选择。'
          : `取消勾选后，${featureLabel}仍保留在对象池中。`}</p>
        {poolActions}
        <label className="boxplot-selector-pool-search">池内搜索<input className="analysis-field" type="search" value={poolSearch} placeholder="名称或 ID"
          onChange={event => { setPoolSearch(event.target.value); setPoolPage(1); }} /></label>
        <label className="boxplot-selector-pool-filter">池内状态<StyledSelect aria-label="池内状态" value={poolFilter}
          onChange={event => { setPoolFilter(event.target.value); setPoolPage(1); }}>
          <option value="all">全部对象（{poolItems.length}）</option><option value="shown">已展示</option>
          <option value="hidden">未展示</option><option value="paused">暂不绘图（{poolItems.length - includedCount}）</option>
        </StyledSelect></label>
        <div className="boxplot-selector-batch">
          <button type="button" className="analysis-button" disabled={!bulkUncheckedCount || includedCount + bulkUncheckedCount > maxSelected}
            onClick={() => setBulkIncluded(true)}>{useFilteredBulk ? '勾选匹配项' : '全池参与绘图'}</button>
          <button type="button" className="analysis-button" disabled={!bulkIncludedCount}
            onClick={() => setBulkIncluded(false)}>{useFilteredBulk ? '取消勾选匹配项' : '全池暂不绘图'}</button>
          {useFilteredBulk && <span role="status" className="boxplot-selector-bulk-count">
            匹配 {filteredPool.length.toLocaleString('zh-CN')} 项 · 已勾选 {bulkIncludedCount.toLocaleString('zh-CN')} 项
          </span>}
        </div>
        <div className="boxplot-selector-pool-list" ref={poolListRef} role="list" aria-label="对象池列表">
          {poolPageItems.map(item => <div key={item.featureId} className={`boxplot-selector-pool-item${item.included === false ? ' is-excluded' : ''}`} role="listitem">
            <div className="boxplot-selector-name">
              <label className="analysis-checkbox"><input type="checkbox" checked={item.included !== false} aria-label={`参与绘图 ${item.shortName}`}
                disabled={item.included === false && includedCount >= maxSelected}
                onChange={() => toggleFeature(item.featureId)} /><strong>{item.shortName}</strong></label>
              <ResearchObjectStatus plotted={plottedIds.has(String(item.featureId))} poolItem={item} />
              {item.included !== false && exclusionById.has(String(item.featureId)) &&
                <small>{exclusionById.get(String(item.featureId))}</small>}
              <FeatureIdentity feature={item} />
            </div>
            <div className="boxplot-selector-row-actions">
              <button type="button" className="analysis-button" aria-label={`从对象池移除 ${item.shortName}`} onClick={() => removeFeature(item.featureId)}>移除</button>
              {showEvidence ? <SpeciesEvidence subjectId={item.featureId} mappings={mappings} /> : null}
              {ranks?.[item.featureId] > 0 && <span className="ranked-result-badge"
                title="当前图表口径下的全局排名">Top {ranks[item.featureId].toLocaleString()}</span>}
            </div>
          </div>)}
          {!poolItems.length ? <p className="boxplot-selector-status">对象池为空。</p>
            : !filteredPool.length ? <p className="boxplot-selector-status">池内没有匹配对象；筛选不会移除已选对象。</p> : null}
        </div>
        <PaginationControls page={poolPage} pageCount={poolPageCount} onPageChange={setPoolPage} ariaLabel="对象池分页" />
        {poolItems.length > maxSelected ? <p className="boxplot-selector-status">每次最多绘制 {maxSelected} 个{featureLabel}，其他对象仍保留在池中。</p> : null}
        {value.mode === 'explicit' && (includedCount === 0 && poolItems.length ? <p className="boxplot-selector-warning">请至少勾选一个绘图对象后再应用。</p>
          : showRankedControls && includedCount > strongWarningThreshold ? <p className="boxplot-selector-warning">待绘图 {includedCount} 个{featureLabel}，绘制大量箱体与离群点可能降低交互性能。</p>
            : showRankedControls && includedCount > warningThreshold ? <p className="boxplot-selector-status">应用后可通过图表分页浏览 {includedCount} 个绘图对象。</p> : null)}
      </div>
    </fieldset>
    <div className="boxplot-selector-apply">
      <div aria-live="polite"><strong>当前图表 {plottedCount} 个{featureLabel}</strong>
        <span className={isDirty || refreshError ? 'boxplot-selector-warning' : ''}>{applying ? '正在计算，当前图表仍为上一版本'
          : refreshError ? '计算失败，图表仍为上一版本；请在图表区重试'
            : disabled ? '选择可用分析范围后可应用对象'
            : isDirty ? `${dirtyCount > 1 ? `有 ${dirtyCount} 项修改` : '选择'}尚未应用`
              : poolSelectionActive ? '选择已应用' : '当前使用目录匹配范围'}</span>
      </div>
      <div className="boxplot-selector-apply-buttons">
        <button type="button" className="analysis-button" disabled={!isDirty || applying} onClick={onReset}>撤销未应用修改</button>
        <button type="button" className="analysis-button analysis-button--primary" disabled={(!isDirty && poolSelectionActive) || applying || disabled || (value.mode === 'explicit' && (includedCount === 0 || includedCount > maxSelected))} onClick={onApply}>
          {applying ? '计算中...' : !isDirty && !poolSelectionActive ? '使用对象池' : '应用选择'}</button>
      </div>
    </div>
  </section>;
}
