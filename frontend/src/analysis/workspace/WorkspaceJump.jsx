import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ANALYSIS_DOMAINS, getAnalysisDomainForFeatureKind, getDatasetForDomain } from '../catalog/analysisDomains';
import { getAvailableCharts } from '../catalog/chartRegistry';
import { JOINT_VIEWS } from '../../modules/joint/definition';
import { MAG_VIEWS } from '../../modules/mag/workspace/magViews';
import { useSidebar } from '../../shared/layout/SidebarContext';

const shortLabels = { species: '物种', function: '功能', joint: '联合', mag: 'MAG' };

function destinations({ featureKind, charts, activeChart, datasets = [], onDatasetChange, onDomainChange, onChartChange }) {
  const current = getAnalysisDomainForFeatureKind(featureKind);
  const domains = [current, ...ANALYSIS_DOMAINS.filter(domain => domain !== current)];
  return domains.flatMap(domain => {
    const dataset = getDatasetForDomain(datasets, domain);
    const local = current === domain;
    if (!local && !(domain.route ? onDomainChange : dataset && onDatasetChange)) return [];
    const options = local ? charts : domain.key === 'mag' ? MAG_VIEWS : domain.key === 'joint' ? JOINT_VIEWS
      : getAvailableCharts(dataset.featureKind, domain.key === 'function' ? 'KO' : '物种', dataset.availableArtifacts);
    return options.filter(chart => !chart.disabled && chart.status !== 'planned').map(chart => ({
      domain, chart, current: local && chart.key === activeChart,
      search: [domain.label, chart.label, chart.group?.label, chart.subtitle, chart.key]
        .map(value => value?.toLowerCase().replace(/\s+/g, '')).join(' '),
      open() {
        if (local) onChartChange(chart.key);
        else if (domain.route) onDomainChange(domain.key, chart.key);
        else onDatasetChange(dataset.slug, { chart: chart.key });
      },
    }));
  });
}

function SearchIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <circle cx="10.5" cy="10.5" r="6.8" /><path d="m16 16 5 5" />
  </svg>;
}

// Keep the search state local and only build the index while the dialog is open.
function JumpDialog({ navigation, onClose }) {
  const sidebar = useSidebar();
  const ref = useRef(null);
  const input = useRef(null);
  const list = useRef(null);
  const id = useId();
  const [text, setText] = useState('');
  const [filter, setFilter] = useState('');
  const [index, setIndex] = useState(0);
  const all = useMemo(() => destinations(navigation), [navigation]);
  const entries = useMemo(() => {
    const terms = text.toLowerCase().trim().split(/\s+/);
    return all.filter(item => (!filter || filter === item.domain.key) && terms.every(term => item.search.includes(term)));
  }, [all, filter, text]);
  const selected = Math.min(index, entries.length - 1);
  useLayoutEffect(() => {
    ref.current.showModal();
    input.current.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    list.current.children[selected]?.scrollIntoView?.({ block: 'nearest' });
  }, [selected, text, filter]);

  function dismiss() {
    // The native close event is queued. Reset the trigger immediately so a
    // second keyboard shortcut after Escape can reopen the search.
    ref.current.close();
    onClose();
  }

  function choose(entry) {
    if (!entry) return;
    dismiss();
    sidebar?.showResults();
    entry.open();
  }

  function navigate(event) {
    if (event.nativeEvent.isComposing || !entries.length) return;
    if (event.key === 'Enter') choose(entries[selected]);
    else if (event.key === 'ArrowDown') setIndex((selected + 1) % entries.length);
    else if (event.key === 'ArrowUp') setIndex((selected + entries.length - 1) % entries.length);
    else return;
    event.preventDefault();
  }

  return <dialog className="workspace-jump" aria-label="快速跳转" ref={ref}
    onCancel={event => { event.preventDefault(); dismiss(); }}
    onClick={event => { if (event.target === ref.current) dismiss(); }}>
    <div className="workspace-jump__body">
      <div className="workspace-jump__search">
        <SearchIcon />
        <input ref={input} role="combobox" aria-label="搜索分析页面" autoComplete="off" aria-expanded="true" enterKeyHint="go"
          aria-controls={id} aria-activedescendant={selected >= 0 ? id + selected : undefined}
          placeholder="搜索图表或分析模块" value={text} onKeyDown={navigate}
          onChange={event => { setText(event.target.value); setIndex(0); }} />
        {text && <button type="button" className="workspace-jump__clear" aria-label="清空搜索"
          onPointerDown={event => event.preventDefault()}
          onClick={() => { setText(''); setIndex(0); input.current.focus({ preventScroll: true }); }}>清空</button>}
        <button type="button" aria-label="关闭快速跳转" onClick={dismiss}>×</button>
      </div>
      <div className="workspace-jump__filters" role="group" aria-label="按分析模块筛选">
        {['', ...Object.keys(shortLabels)].map(key => <button type="button" key={key} aria-pressed={filter === key}
          onClick={() => { setIndex(0); setFilter(key); input.current.focus(); }}>{shortLabels[key] || '全部'}</button>)}
      </div>
      <div id={id} ref={list} role="listbox" aria-label="可跳转的分析页面">
        {entries.map(({ domain, chart, current }, i) =>
          <div role="option" key={domain.key + chart.key} id={id + i} aria-selected={selected === i}
            data-domain={domain.key} onClick={() => choose(entries[i])}>
            <span>{shortLabels[domain.key]}</span>
            <div><strong>{chart.label}</strong><small>{chart.subtitle}</small></div>
            {current && <em>当前</em>}
          </div>)}
      </div>
      {!entries.length && <p role="status">没有匹配的页面，试试其他关键词或切换模块。</p>}
      <footer><span aria-live="polite">{entries.length} 个页面</span><span>↑ ↓ 选择 &nbsp; Enter 跳转 &nbsp; Esc 关闭</span></footer>
    </div>
  </dialog>;
}

export default function WorkspaceJump({ navigation }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function shortcut(event) {
      if (!(event.ctrlKey || event.metaKey) || event.key?.toLowerCase() !== 'k' || event.altKey || event.shiftKey
        || event.defaultPrevented || event.isComposing || event.repeat) return;
      if (event.target.isContentEditable || event.target.closest?.('input, textarea, select, [role="textbox"]')
        || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  return <>
    <button type="button" className="topbar-home-link workspace-jump-trigger" aria-label="快速跳转"
      aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k" title="快速跳转 (Ctrl / ⌘ + K)" onClick={() => setOpen(true)}>
      <SearchIcon /><span>快速跳转</span><kbd>{/Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
    </button>
    {open && <JumpDialog navigation={navigation} onClose={() => setOpen(false)} />}
  </>;
}
