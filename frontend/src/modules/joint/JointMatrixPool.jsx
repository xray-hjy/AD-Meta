import { useId, useMemo, useState } from 'react';
import AnalysisTopNControl from '../../analysis/session/selection/AnalysisTopNControl';
import ResearchObjectSelector from '../../analysis/session/selection/ResearchObjectSelector';
import { addFeaturesToPool } from '../../analysis/session/selection/useFeatureSelection';
import SelectionWorkspace from '../../shared/data-display/SelectionWorkspace';
import SegmentedControl from '../../shared/ui/selection/SegmentedControl';
import JointCatalogPicker from './JointCatalogPicker';
import JointPoolBatchAdd from './JointPoolBatchAdd';
import { koSearchPlaceholder, matchJointCatalog } from './jointAssociationModel';
import './joint-selection.css';

const RECOMMENDED_COUNT = 6;
const CHART_TEMPLATE_SIZE = 16;
const AXES = [{ key: 'species', label: '物种' }, { key: 'ko', label: 'KO' }];
const COUNT_CONTROL = {
  min: 1, defaultValue: RECOMMENDED_COUNT, presets: [3, 6, 10, 25, 50, 100], purpose: 'feature_selection', exactMatchLimit: true,
  summaryText: 'Top N 在当前目录匹配中按检出次数选取。其余对象留在池中且取消勾选，应用后更新对应轴。',
};

export function poolItem(feature) {
  return { featureId: feature.value, fullName: feature.label, shortName: feature.label, included: true };
}

export default function JointMatrixPool({ pools, drafts, entries, active, fixedAxis, plotAxes, onAxisChange, onDraft, onApply, onReset, children }) {
  const searchId = useId();
  const [queries, setQueries] = useState({});
  const [importNotice, setImportNotice] = useState(null);
  const label = AXES.find(axis => axis.key === active).label;
  const countLabel = active === 'ko' ? ' KO' : label;
  const query = queries[active] ?? '';
  const catalog = entries[active];
  const applied = pools[active];
  const draft = drafts[active] || applied;
  const fixed = fixedAxis === active;
  const fixedId = fixed ? plotAxes[active][0] : undefined;
  const plotted = useMemo(() => {
    if (!fixed) return applied.items.filter(item => item.included !== false);
    const entry = catalog.find(item => item.value === fixedId);
    return entry ? [poolItem(entry)] : [];
  }, [applied, catalog, fixed, fixedId]);
  const existing = useMemo(() => new Set(draft.items.map(item => item.featureId)), [draft]);
  const matches = useMemo(() => matchJointCatalog(catalog, query), [catalog, query]);
  const addable = useMemo(() => catalog.filter(item => !existing.has(item.value)), [catalog, existing]);
  const newMatches = matches.filter(item => !existing.has(item.value));
  const included = draft.items.filter(item => item.included !== false);
  const isRanked = included.length > 0 && included.every((item, index) => item.featureId === matches[index]?.value);
  const add = features => onDraft(active, addFeaturesToPool(draft, features.map(poolItem), catalog.length));
  const summary = AXES.map(({ key, label: axisLabel }) => {
    const selected = plotAxes[key].length;
    return `${selected.toLocaleString('zh-CN')} 个${key === 'ko' ? ' ' : ''}${axisLabel}`;
  }).join(' · ');
  const hasDraft = AXES.some(({ key }) => drafts[key]);

  return <SelectionWorkspace initiallyCollapsed={window.innerWidth < 1380} summary={<><span>当前图表 · {summary}</span>
    {hasDraft && <strong className="joint-pool-draft">有未应用的对象调整</strong>}</>} controls={<div className="joint-pool-panel">
    <SegmentedControl compact className="joint-pool-panel__tabs" role="group" aria-label="对象池分类">
      {AXES.map(({ key, label: axisLabel }) => <button type="button" key={key} aria-pressed={key === active}
        onClick={() => onAxisChange(key)}>{axisLabel}{drafts[key] ? ' · 待应用' : ''}</button>)}
    </SegmentedControl>
    <div key={active} className="joint-pool-panel__axis">
      <div className="joint-pool-panel__search">
        <label htmlFor={searchId}>搜索{label}目录</label>
        <div className="joint-pool-panel__actions">
          <button type="button" className="analysis-button" aria-label={`将匹配结果加入${label}对象池`}
            disabled={!newMatches.length} onClick={() => {
              const additions = newMatches.map(item => ({ ...poolItem(item), included: false }));
              setImportNotice({ axis: active, added: additions.length });
              onDraft(active, addFeaturesToPool(draft, additions, catalog.length));
            }}>将匹配结果加入对象池</button>
          <AnalysisTopNControl control={COUNT_CONTROL} value={included.length || RECOMMENDED_COUNT}
            active={isRanked} rankedMode={isRanked && included.length === matches.length ? 'all' : 'top'} featureLabel={label} disabled={!matches.length}
            label={`按匹配结果选取${label}`} availableCount={matches.length}
            labels={{ title: `按匹配结果选取${label}`, available: '当前目录匹配', summary: '勾选检出排名前',
              inactiveTrigger: '选取', inactive: '可按当前目录匹配结果重新勾选。', apply: '加入草稿' }}
            onChange={(count, mode) => {
              const picked = (mode === 'all' ? matches : matches.slice(0, count)).map(poolItem);
              const selected = new Set(picked.map(item => item.featureId));
              const retained = draft.items.filter(item => !selected.has(item.featureId));
              if (importNotice?.axis === active) setImportNotice(null);
              onDraft(active, { mode: 'explicit', items: [...picked, ...retained.map(item => ({ ...item, included: false }))] });
            }} />
          <JointPoolBatchAdd entries={catalog} label={label} recommended={catalog.slice(0, RECOMMENDED_COUNT).map(poolItem)}
            chartIds={plotted.slice(0, CHART_TEMPLATE_SIZE).map(item => item.featureId)} chartCount={plotted.length} existing={existing} onAdd={add} />
        </div>
        <JointCatalogPicker id={searchId} label={`搜索${label}目录`} noun={label} action="加入对象池" placeholder={active === 'species' ? '输入物种名称或编号' : koSearchPlaceholder(catalog)}
          query={query} onQueryChange={next => setQueries(previous => ({ ...previous, [active]: next }))} entries={addable} directoryButtonText="浏览目录"
          onChange={id => add(addable.filter(item => item.value === id))} />
        <p className="joint-pool-panel__scope" aria-live="polite">
          {query.trim() ? '匹配' : '目录'} {matches.length.toLocaleString('zh-CN')} 个{countLabel} · {newMatches.length.toLocaleString('zh-CN')} 个未入池
        </p>
      </div>
      {importNotice?.axis === active && drafts[active] && <p role="status" className="joint-pool-panel__notice">
        已将 {importNotice.added.toLocaleString('zh-CN')} 个{countLabel}加入对象池草稿。勾选所需对象后可应用到图表。
      </p>}
      <ResearchObjectSelector value={draft} pool={draft.items} plottedItems={plotted} plottedCount={plotted.length} featureLabel={label}
        poolSelectionActive={!fixed}
        showRankedControls={false} maxSelected={catalog.length} isDirty={Boolean(drafts[active])} filterBulkSelection
        onChange={edit => onDraft(active, typeof edit === 'function' ? edit(draft) : edit)}
        onReset={() => { if (importNotice?.axis === active) setImportNotice(null); onReset(active); }}
        onApply={() => { if (importNotice?.axis === active) setImportNotice(null); onApply(active, draft); }} />
    </div>
  </div>}>{children}</SelectionWorkspace>;
}
