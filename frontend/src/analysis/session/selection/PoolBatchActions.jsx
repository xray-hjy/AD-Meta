import { useState } from 'react';

const keyOf = item => String(item.featureId);
const checked = item => item.included !== false;

export default function PoolBatchActions({ items, pageItems, filtered, includedCount, maxSelected, editPool }) {
  const [pageOnly, setPageOnly] = useState(false);
  const [pending, setPending] = useState(null);
  const paged = items.length > pageItems.length;
  const local = paged && pageOnly;
  const scope = local ? pageItems : items;
  const selected = scope.filter(checked);
  const available = maxSelected - includedCount;
  const unchecked = scope.length - selected.length;
  const overLimit = unchecked > available;
  const canInvert = unchecked <= available + selected.length;
  const scopeName = local ? '本页' : filtered ? '匹配' : '全池';

  function update(action) {
    const ids = new Set(scope.map(keyOf));
    editPool(current => {
      let free = available;
      const next = current.items.map(item => {
        if (!ids.has(keyOf(item))) return item;
        if (action === 'fill') {
          if (checked(item) || free <= 0) return item;
          free -= 1;
        }
        return { ...item, included: action === 'invert' ? !checked(item) : action !== 'none' };
      });
      return { ...current, items: next };
    });
  }

  function remove() {
    const ids = new Set(selected.map(keyOf));
    editPool(current => ({ ...current, items: current.items.filter(item => !ids.has(keyOf(item))) }));
    setPending(null);
  }

  const signature = pending === null ? null : JSON.stringify(selected.map(keyOf));
  if (pending !== null && pending === signature && selected.length) return <div className="boxplot-selector-batch">
    <span>移出{scopeName}已勾选的 {selected.length} 项？</span>
    <button type="button" className="analysis-button" onClick={() => setPending(null)}>取消</button>
    <button type="button" className="analysis-button pool-batch-remove" onClick={remove}>确认移出</button>
  </div>;

  return <div className="boxplot-selector-batch" role="group" aria-label="批量调整绘图对象">
    {paged && <select className="pool-batch-scope" aria-label="批量操作范围" value={local ? 'page' : 'all'}
      onChange={event => setPageOnly(event.target.value === 'page')}>
      <option value="all">{filtered ? '匹配' : '全池'} {items.length}</option>
      <option value="page">本页 {pageItems.length}</option>
    </select>}
    <button type="button" className="analysis-button" disabled={!unchecked || overLimit}
      aria-label={local ? '全选本页' : filtered ? '勾选匹配项' : '全池参与绘图'}
      onClick={() => update('all')}>全选</button>
    <button type="button" className="analysis-button" disabled={!scope.length || !canInvert}
      onClick={() => update('invert')}>反选</button>
    <button type="button" className="analysis-button" disabled={!selected.length}
      aria-label={local ? '取消本页勾选' : filtered ? '取消勾选匹配项' : '全池暂不绘图'}
      onClick={() => update('none')}>取消全选</button>
    <button type="button" className="analysis-button" disabled={!selected.length}
      onClick={() => setPending(JSON.stringify(selected.map(keyOf)))}>移出勾选</button>
    {filtered && <span role="status" className="boxplot-selector-bulk-count">
      匹配 {items.length.toLocaleString('zh-CN')} 项 · 已勾选 {items.filter(checked).length.toLocaleString('zh-CN')} 项
    </span>}
    {overLimit && <div className="pool-batch-limit">
      <span>最多绘制 {maxSelected} 项，{!canInvert ? '全选和反选均' : '全选将'}超出上限。</span>
      {available > 0 && <button type="button" className="analysis-button" onClick={() => update('fill')}>按顺序补选 {available} 项</button>}
    </div>}
  </div>;
}
