import { useMemo, useRef, useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import { findWgsEntries, WGS_LEVELS } from './wgsCatalog';
import './wgs-catalog-dialog.css';

const PAGE_SIZE = 12;

function CatalogContents({ entries, initialLevel, selectedId, onSelect }) {
  const search = useRef(null);
  const [level, setLevel] = useState(initialLevel);
  const [query, setQuery] = useState('');
  const [genus, setGenus] = useState(null);
  const [page, setPage] = useState(1);
  const [draftId, setDraftId] = useState(selectedId);
  const draft = entries.find(entry => entry.value === draftId && entry.level === level);
  const matches = useMemo(() => {
    const scoped = entries.filter(entry => entry.level === level && (!genus || entry.genusPath === genus.path));
    scoped.sort((left, right) => left.label.localeCompare(right.label) || left.value.localeCompare(right.value));
    return findWgsEntries(scoped, query, true);
  }, [entries, level, genus, query]);
  const rows = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const chooseLevel = next => {
    if (next === level) return;
    setLevel(next);
    setGenus(null);
    setDraftId('');
    setPage(1);
  };
  const browseGenus = entry => {
    chooseLevel('species');
    setGenus({ path: entry.genusPath, name: entry.label });
    setQuery('');
    search.current?.focus({ preventScroll: true });
  };

  return <Dialog.Portal>
    <Dialog.Backdrop className="wgs-catalog-backdrop" />
    <Dialog.Popup className="wgs-catalog-dialog" initialFocus={search}>
      <header className="wgs-catalog-dialog__header">
        <Dialog.Title>选择研究对象</Dialog.Title>
        <Dialog.Close className="analysis-button" aria-label="关闭对象目录">关闭</Dialog.Close>
      </header>
      <div className="wgs-catalog-dialog__filters">
        <SegmentedControl className="wgs-levels" role="group" aria-label="目录分类层级">
          {Object.entries(WGS_LEVELS).map(([key, label]) => <button type="button" key={key} aria-pressed={level === key}
            onClick={() => chooseLevel(key)}>{label}</button>)}
        </SegmentedControl>
        <input ref={search} type="search" aria-label="在对象目录中搜索" placeholder="输入名称、分类路径或编号" maxLength={160} value={query}
          onChange={event => { setQuery(event.target.value); setPage(1); }} />
      </div>
      {genus && <div className="wgs-catalog-dialog__scope"><span>{genus.name} 属下的物种</span>
        <button type="button" className="gmrepo-text-button" onClick={() => { setGenus(null); setPage(1); }}>清除属筛选</button>
      </div>}
      <div className="wgs-catalog-dialog__body">
        <div className="wgs-catalog-dialog__results">
          <p role="status">{matches.length ? `${matches.length} 个${WGS_LEVELS[level]}` : '没有匹配的对象'}</p>
          <ul className="wgs-catalog-dialog__list" aria-label="目录结果">
            {rows.map(entry => <li key={entry.value}>
              <button type="button" aria-pressed={draftId === entry.value} onClick={() => setDraftId(entry.value)}>
                <strong>{entry.label}</strong><small>{entry.detail}</small>
              </button>
            </li>)}
          </ul>
          <PaginationControls compact page={page} pageCount={Math.ceil(matches.length / PAGE_SIZE)} onPageChange={setPage} ariaLabel="对象目录分页" />
        </div>
        <section className="wgs-catalog-dialog__details" aria-label="对象详情">
          {draft ? <>
            <h3>{draft.label}</h3>
            <dl><div><dt>原研究分类路径</dt><dd>{draft.taxonomy}</dd></div>
              <div><dt>对象编号</dt><dd><code>{draft.value}</code></dd></div></dl>
            {draft.level === 'genus' && draft.genusPath && <button type="button" className="analysis-button"
              onClick={() => browseGenus(draft)}>浏览该属的物种</button>}
          </> : <p>点选对象后可查看分类路径和编号。</p>}
        </section>
      </div>
      <footer className="wgs-catalog-dialog__footer">
        <span>{draft?.label}</span>
        <Dialog.Close className="analysis-button">取消</Dialog.Close>
        <Dialog.Close className="analysis-button analysis-button--primary" disabled={!draft} onClick={() => onSelect(draft)}>查看分布</Dialog.Close>
      </footer>
    </Dialog.Popup>
  </Dialog.Portal>;
}

export default function WgsCatalogDialog({ entries, level, selectedId, onSelect }) {
  const [open, setOpen] = useState(false);
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger className="analysis-button">浏览对象目录</Dialog.Trigger>
    {open && <CatalogContents entries={entries} initialLevel={level} selectedId={selectedId} onSelect={onSelect} />}
  </Dialog.Root>;
}
