import { useMemo, useState } from 'react';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import EntityAutocomplete from '../../../shared/ui/selection/EntityAutocomplete';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import WgsCatalogDialog from './WgsCatalogDialog';
import { findWgsEntries, wgsEntries, wgsSuggestions, WGS_LEVELS } from './wgsCatalog';

const PAGE_SIZE = 8;
const EMPTY_ITEMS = [];

export default function WgsObjectPicker({ catalog, level, initialQuery, page, selectedId, selectedName, onChange }) {
  const [query, setQuery] = useState(initialQuery);
  const data = catalog.data;
  const items = data?.items ?? EMPTY_ITEMS;
  const entries = useMemo(() => wgsEntries(items), [items]);
  const matches = useMemo(() => findWgsEntries(entries.filter(entry => entry.level === level), query), [entries, level, query]);
  const suggestions = useMemo(() => wgsSuggestions(matches, query), [matches, query]);
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const activePage = Math.min(page, pageCount);
  const offset = (activePage - 1) * PAGE_SIZE;
  const visible = matches.slice(offset, offset + PAGE_SIZE);
  const selectInline = id => onChange({ wgsFeature: id });
  const selectFromDirectory = entry => {
    const index = entries.filter(item => item.level === entry.level).findIndex(item => item.value === entry.value);
    const targetPage = Math.floor(index / PAGE_SIZE) + 1;
    setQuery('');
    onChange({ wgsFeature: entry.value, wgsLevel: entry.level, wgsQuery: null, wgsPage: targetPage > 1 ? targetPage : null });
  };
  const search = value => {
    setQuery(value);
    onChange({ wgsQuery: value, wgsPage: null });
  };

  return <section className="gmrepo-panel wgs-filters" aria-labelledby="wgs-filter-title">
    <div className="wgs-filter-heading">
      <h3 id="wgs-filter-title">研究对象</h3>
      {data && <WgsCatalogDialog entries={entries} level={level} selectedId={selectedId} onSelect={selectFromDirectory} />}
    </div>
    {data && <p className="wgs-catalog-counts">{data.featureCounts.genus} 个属 · {data.featureCounts.species} 个物种</p>}
    <SegmentedControl className="wgs-levels" role="group" aria-label="分类层级">
      {Object.entries(WGS_LEVELS).map(([key, label]) => <button type="button" key={key} aria-pressed={level === key}
        onClick={() => { if (level !== key) onChange({ wgsLevel: key, wgsPage: null, wgsFeature: null }); }}>{label}</button>)}
    </SegmentedControl>
    <label htmlFor="wgs-search">查找对象</label>
    <EntityAutocomplete id="wgs-search" label="查找对象" value={query} maxLength={160} autoHighlight keepQueryOnSelect
      note={`${WGS_LEVELS[level]}候选`} items={suggestions.slice(0, PAGE_SIZE)} total={suggestions.length}
      onChange={search} onSelect={selectInline}
      error={catalog.error?.message} retry={catalog.refetch} />
    {selectedId && <div className="wgs-selected-object">
      <div><span>当前对象</span><strong>{selectedName || '正在读取…'}</strong></div>
      <div className="wgs-selected-actions">
        <a href="#wgs-result-title">查看分布 ↓</a>
        <button type="button" className="gmrepo-text-button" onClick={() => onChange({ wgsFeature: null })}>取消选择</button>
      </div>
    </div>}
    {catalog.error ? <ErrorState title="对象目录暂不可用" message={catalog.error.message} onRetry={catalog.refetch} /> : <>
      <p className="wgs-match-count" role="status">{visible.length ? `${matches.length} 个对象 · ${offset + 1}–${offset + visible.length}` : '没有匹配的对象'}</p>
      <ul className="wgs-object-list" aria-label="候选对象" style={pageCount > 1 ? { '--wgs-page-rows': PAGE_SIZE } : undefined}>
        {visible.map(item => <li key={item.value}>
          <button type="button" aria-pressed={selectedId === item.value} onClick={() => selectInline(item.value)}>
            <span title={item.label}>{item.label}</span><span aria-hidden="true">{selectedId === item.value ? '✓' : '›'}</span>
          </button>
        </li>)}
      </ul>
      <PaginationControls compact page={activePage} pageCount={pageCount} ariaLabel="候选对象分页"
        onPageChange={next => onChange({ wgsPage: next === 1 ? null : next })} />
    </>}
  </section>;
}
