import { useEffect, useRef, useState } from 'react';
import { listScopedAnalysisFeatures } from '../../../analysis/session/scope/scopeApi';
import { addFeaturesToPool } from '../../../analysis/session/selection/useFeatureSelection';
import './lookup-batch.css';

const idOf = feature => String(feature.featureId);

export function useLookupBatch({ runKey, artifactKey, request, catalogKey, rows, total, poolById,
  maxSelected, onPoolChange, setNotice, disabled }) {
  const [selection, setSelection] = useState(new Map());
  const [progress, setProgress] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const task = useRef(null);
  const cache = useRef(null);
  const previous = useRef(null);
  const busy = progress != null;
  const locked = busy || disabled;
  const selected = [...selection.values()];
  const additions = selected.filter(item => !poolById.has(idOf(item)));
  const removals = selected.length - additions.length;
  const available = Math.max(0, maxSelected - [...poolById.values()].filter(item => item.included !== false).length);
  const paused = Math.max(0, additions.length - available);
  const pageCount = rows.filter(feature => selection.has(idOf(feature))).length;

  function clear() {
    previous.current = null;
    setSelection(new Map());
    setConfirming(false);
  }

  useEffect(() => {
    clear();
    setProgress(null);
    cache.current = null;
    return () => { task.current?.abort(); task.current = null; };
  }, [catalogKey, total]);

  function change(items, mode) {
    setConfirming(false);
    setNotice('');
    setSelection(current => {
      const next = new Map(current);
      for (const feature of items) {
        const id = idOf(feature);
        if (mode === 'none' || (mode === 'invert' && current.has(id))) next.delete(id);
        else next.set(id, feature);
      }
      return next;
    });
  }

  function toggle(feature, shift) {
    const index = rows.indexOf(feature);
    const start = shift ? rows.findIndex(item => idOf(item) === previous.current) : -1;
    previous.current = idOf(feature);
    change(start < 0 ? [feature] : rows.slice(Math.min(index, start), Math.max(index, start) + 1),
      selection.has(idOf(feature)) ? 'none' : 'all');
  }

  function cancel() {
    task.current?.abort();
    task.current = null;
    setProgress(null);
  }

  async function selectMatches(mode) {
    if (locked || !total) return;
    if (rows.length === total) return change(rows, mode);
    if (cache.current) return change(cache.current, mode);
    const controller = new AbortController();
    task.current = controller;
    setProgress(0);
    setNotice('');
    const matches = new Map();
    try {
      while (matches.size < total) {
        const offset = matches.size;
        const data = await listScopedAnalysisFeatures(runKey, artifactKey,
          { ...request, offset, limit: Math.min(200, total - offset) }, { signal: controller.signal });
        if (controller.signal.aborted) return;
        for (const item of data.items) matches.set(idOf(item), item);
        if (data.total !== total || !data.items.length || matches.size !== offset + data.items.length) {
          throw new Error('目录已变化，请重新查询');
        }
        setProgress(matches.size);
      }
      cache.current = [...matches.values()];
      change(cache.current, mode);
    } catch (error) {
      if (!controller.signal.aborted) setNotice(`批量读取失败，原勾选已保留。请重试。 ${error.message}`);
    } finally {
      if (task.current === controller) {
        task.current = null;
        setProgress(null);
      }
    }
  }

  function add() {
    onPoolChange(current => addFeaturesToPool(current, additions, maxSelected));
    setNotice(`已加入 ${additions.length} 项${paused ? `，其中 ${paused} 项暂不绘图` : ''}。应用选择后更新图表。`);
    clear();
  }
  function remove() {
    if (!confirming) return setConfirming(true);
    onPoolChange(current => ({ ...current, items: current.items.filter(item => !selection.has(idOf(item))) }));
    setNotice(`已从对象池移出 ${removals} 项，可在对象池撤销未应用修改。`);
    clear();
  }

  const pageSelected = pageCount > 0 && pageCount === rows.length;
  const toolbar = <div className="lookup-batch" role="group" aria-label="批量选择">
    {busy ? <>
      <span role="status">正在读取匹配项 {progress.toLocaleString()} / {total.toLocaleString()}</span>
      <button type="button" onClick={cancel}>取消读取</button>
    </> : confirming ? <>
      <span>从对象池移出选中的 {removals} 项？</span>
      <button type="button" onClick={() => setConfirming(false)}>取消</button>
      <button type="button" className="is-remove" onClick={remove} disabled={locked}>确认移出</button>
    </> : <>
      <div>
        <label><input type="checkbox" checked={pageSelected} disabled={locked || !rows.length}
          ref={node => { if (node) node.indeterminate = pageCount > 0 && !pageSelected; }}
          onChange={() => change(rows, pageSelected ? 'none' : 'all')} />全选本页</label>
        <button type="button" disabled={locked || !rows.length} onClick={() => change(rows, 'invert')}>反选本页</button>
        {total > rows.length && <>
          <button type="button" disabled={locked || selected.length === total} onClick={() => selectMatches('all')}>全选匹配</button>
          <button type="button" disabled={locked} onClick={() => selectMatches('invert')}>反选匹配</button>
        </>}
      </div>
      <div>
        <span aria-live="polite">已选 {selection.size.toLocaleString()}</span>
        <button type="button" disabled={!selection.size} onClick={clear}>清空勾选</button>
        {removals > 0 && <button type="button" disabled={locked} onClick={remove}>移出 {removals}</button>}
        <button type="button" className="is-add" onClick={add} disabled={locked || !additions.length}>加入对象池{additions.length ? ` · ${additions.length}` : ''}</button>
      </div>
      {paused > 0 && <small>绘图上限 {maxSelected} 项。按勾选顺序新增 {available} 项参与绘图，另 {paused} 项仅入池。</small>}
    </>}
  </div>;

  return { toolbar, selection, toggle, locked, busy, clear };
}
