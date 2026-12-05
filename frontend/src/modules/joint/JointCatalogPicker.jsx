import { useEffect, useMemo, useRef, useState } from 'react';
import PaginationControls from '../../shared/data-display/PaginationControls';
import EntityAutocomplete, { EntityCombobox } from '../../shared/ui/selection/EntityAutocomplete';
import EntityLookupDialog, { LookupIcon } from '../../shared/ui/selection/EntityLookupDialog';
import { matchSuggestions } from '../../shared/ui/selection/entitySuggestions';
import StyledSelect from '../../shared/ui/selection/StyledSelect';
import './joint-selection.css';

const PAGE_SIZE = 12;
const EMPTY = [];

function Catalog({ entries, value, onChange, title, noun, filters, placeholder, action, initialQuery, sharedQuery, onQueryChange,
  sortOptions, renderStatus, catalogStatus, onClose }) {
  const dialog = useRef(null);
  const search = useRef(null);
  const results = useRef(null);
  const [localQuery, setLocalQuery] = useState(initialQuery);
  const query = sharedQuery ?? localQuery;
  const [criteria, setCriteria] = useState(() => Object.fromEntries(filters.map(filter => [filter.id, filter.defaultValue ?? ''])));
  const [sort, setSort] = useState(null);
  const [page, setPage] = useState(1);
  const sortValue = sort ?? (query.trim() ? 'match' : sortOptions[0]?.value);
  const compare = sortOptions.find(option => option.value === sortValue)?.compare;
  const matches = useMemo(() => {
    const scoped = entries.filter(entry => filters.every(filter => !criteria[filter.id] || filter.matches(entry, criteria[filter.id])));
    const items = matchSuggestions(scoped, query, scoped.length).items;
    return compare ? items.sort(compare) : items;
  }, [compare, criteria, entries, filters, query]);
  useEffect(() => { results.current?.scrollTo({ top: 0 }); }, [page, criteria, query, sortValue]);

  return <EntityLookupDialog dialogRef={dialog} searchRef={search} resultsRef={results} title={title} onClose={onClose}
    searchLabel={`搜索${noun}`} placeholder={placeholder} query={query} resultsLabel={`${noun}查询结果`}
    onQueryChange={next => { (onQueryChange || setLocalQuery)(next); setPage(1); }}
    filters={(filters.length > 0 || sortOptions.length > 0) && <div className="entity-lookup__status-filters">
      {filters.map(filter => <label key={filter.id}>{filter.label}
        <StyledSelect aria-label={filter.label} value={criteria[filter.id] || ''} onChange={event => {
          setCriteria(current => ({ ...current, [filter.id]: event.target.value })); setPage(1);
        }}>
          <option value="">全部</option>
          {filter.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </StyledSelect>
      </label>)}
      {sortOptions.length > 0 && <label>排序
        <StyledSelect aria-label="排序" value={sortValue} onChange={event => {
          setSort(event.target.value); setPage(1);
        }}>
          {sortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          <option value="match">匹配优先</option>
        </StyledSelect>
      </label>}
    </div>}
    status={<><span>{matches.length.toLocaleString('zh-CN')} 个匹配{noun}</span>{catalogStatus}</>}
    footer={<PaginationControls compact page={page} pageCount={Math.ceil(matches.length / PAGE_SIZE)} onPageChange={setPage} ariaLabel={`${noun}查询分页`} />}>
    {matches.length ? matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(entry => <div className="entity-lookup__row" role="listitem" key={entry.key}>
      <div className="entity-lookup__identity"><strong>{entry.label}</strong>{entry.detail && <small>{entry.detail}</small>}</div>
      <div className="entity-lookup__actions">{renderStatus?.(entry)}<button type="button" className={`analysis-button${value === entry.value ? ' analysis-button--primary' : ''}`}
        aria-label={`${action} ${entry.label}`} aria-pressed={value === entry.value} onClick={() => {
          onChange(entry.value); dialog.current.close();
        }}>{value === entry.value ? '当前选择' : action}</button></div>
    </div>) : <p className="entity-lookup__empty">没有找到匹配{noun}。</p>}
  </EntityLookupDialog>;
}

export default function JointCatalogPicker({ label, noun, lookupLabel = `筛选${noun}`, action = `选择${noun}`,
  filters = EMPTY, sortOptions = EMPTY, recommendedIds, entries, value, onChange, placeholder, directoryButtonText, query, onQueryChange,
  renderStatus, catalogStatus, candidates = entries, directoryEntries = candidates, ...inputProps }) {
  const [initialQuery, setInitialQuery] = useState(null);
  const trigger = useRef(null);
  const open = (query, input) => { trigger.current = input; setInitialQuery(query); };
  const controlledQuery = Boolean(onQueryChange);
  const suggestions = useMemo(() => controlledQuery ? matchSuggestions(candidates, query ?? '') : null, [controlledQuery, candidates, query]);
  const directoryFilters = useMemo(() => {
    if (!recommendedIds?.length) return filters;
    const recommended = new Set(recommendedIds);
    return [...filters, { id: 'recommended', label: '目录范围', options: [{ value: 'recommended', label: '高检出推荐' }],
      matches: entry => recommended.has(entry.value) }];
  }, [filters, recommendedIds]);
  return <>
    <div className="joint-catalog-picker">
      {controlledQuery ? <EntityAutocomplete {...inputProps} label={label} value={query} onChange={onQueryChange} onSelect={onChange}
        items={suggestions.items} total={suggestions.total} placeholder={placeholder} note="未入池候选" keepQueryOnSelect />
        : <EntityCombobox {...inputProps} label={label} entries={entries} value={value} onChange={onChange} placeholder={placeholder} renderStatus={renderStatus}
          candidates={candidates} lookup={{ label: lookupLabel, onOpen: open }} />}
      <button type="button" className="analysis-button entity-lookup-trigger" aria-label={`打开${noun}目录`} title={lookupLabel}
        aria-haspopup="dialog" disabled={inputProps.disabled} onClick={event => open(query ?? '', event.currentTarget)}>
        {directoryButtonText || <LookupIcon />}
      </button>
    </div>
    {initialQuery !== null && <Catalog entries={directoryEntries} value={value} onChange={onChange} title={`查找${noun}`} noun={noun}
      action={action} filters={directoryFilters} placeholder={placeholder} initialQuery={initialQuery} sharedQuery={query} onQueryChange={onQueryChange}
      sortOptions={sortOptions} renderStatus={renderStatus} catalogStatus={catalogStatus} onClose={() => {
        setInitialQuery(null); trigger.current?.focus({ preventScroll: true });
      }} />}
  </>;
}
