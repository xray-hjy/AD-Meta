import { useState } from 'react';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import ChoiceGrid from '../../../shared/ui/selection/ChoiceGrid';
import { rankedDisplayOptions } from './rankedDisplay';

export default function TopNSettingsPanel({ control, value, featureLabel, availableCount, loading, onChange, close, rankedMode, labels = {} }) {
  const paging = rankedMode != null;
  const adaptive = paging ? rankedDisplayOptions(availableCount, control.presets) : null;
  const min = control.min || 1;
  const max = paging && control.exactMatchLimit && Number.isInteger(availableCount)
    ? availableCount : adaptive?.max ?? control.max ?? 500;
  const [draft, setDraft] = useState(null);
  const [all, setAll] = useState(rankedMode === 'all');
  const draftText = draft ?? String(Math.max(min, Math.min(value, max)));
  const count = Number(draftText);
  const valid = /^\d+$/.test(draftText) && count >= min && count <= max;
  const known = Number.isInteger(availableCount) && !loading;
  const computation = control.purpose === 'feature_selection';
  const canShowAll = known && availableCount >= min && (paging || (!computation && availableCount <= max));
  const presets = adaptive?.presets ?? [...new Set([...(control.presets || [10, 20, 30, 50, 100, 200, 500]), control.defaultValue])]
    .filter(n => n >= min && n <= max).sort((a, b) => a - b);
  const choose = n => { setAll(false); setDraft(String(n)); };
  const canApply = (!paging || known) && (all ? canShowAll : valid);
  const apply = () => {
    if (!canApply) return;
    if (paging) onChange(all ? value : count, all ? 'all' : 'top');
    else onChange(all ? availableCount : count);
    close();
  };
  return <div>
    <p className="selection-count-context">{loading ? '正在更新当前范围的可选数量…' : known ? <>{labels.available || '当前范围可选'} <strong>{availableCount.toLocaleString()} 个{featureLabel}</strong></> : '可选数量将在分析结果返回后更新。'}</p>
    {(!computation || paging) ? <SegmentedControl className="selection-count-modes" role="group" aria-label="数量模式">
      <button type="button" className="analysis-button" aria-pressed={!all} onClick={() => setAll(false)}>Top N</button>
      <button type="button" className="analysis-button" aria-pressed={all} disabled={!canShowAll} onClick={() => setAll(true)}>全部匹配</button>
    </SegmentedControl> : null}
    {!all && max > 0 && (!paging || known) ? <><p>常用数量</p>
    <ChoiceGrid className="selection-count-presets" data-preset-count={presets.length} role="group" aria-label="常用数量">{presets.map(n => <button key={n} type="button" className="analysis-button"
      aria-pressed={!all && valid && count === n} onClick={() => choose(n)}>Top {n}</button>)}</ChoiceGrid>
    <label className="selection-count-number">自定义 Top N<input type="text" inputMode="numeric" value={draftText} disabled={all}
      aria-label={`自定义 Top N ${featureLabel}`} aria-invalid={!all && !valid} onChange={event => setDraft(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); apply(); } }} /></label>
    <input type="range" className="selection-count-range" min={min} max={max} step="1" value={valid ? count : min} disabled={all}
      aria-label={`拖动选择 ${featureLabel} 数量`} onChange={event => choose(event.target.value)} />
    <div className="selection-count-limits"><span>{min}</span><span>{max}</span></div>
    {!valid ? <p role="alert">请输入 {min}–{max} 之间的整数。</p> : null}</> : null}
    {(!paging || known) && <div className="selection-count-summary">
      <strong>{paging && known && !availableCount ? '当前范围暂无可排名对象' : all && canShowAll ? `全部匹配 · ${availableCount.toLocaleString()} 个${featureLabel}` : valid ? `${labels.summary || (computation && !paging ? '选取参与计算' : '最多展示')} ${count.toLocaleString()} 个${featureLabel}` : '请输入有效数量'}</strong>
      <span>{control.summaryText || (paging ? '按当前范围排名，分批绘图。' : computation ? '应用后重新选取特征并计算结果；可能改变坐标和解释率。' : '沿用当前排名和筛选条件，列表查询与排序独立。')}</span>
      {!computation && valid && known && count > availableCount ? <span>匹配不足时仅展示实际匹配项，不补入其他特征。</span> : null}
      {known && availableCount > max ? <span>{labels.limit?.(max) ?? (paging ? `Top N 最高 ${max.toLocaleString()}，可用「全部匹配」浏览其余项目。` : `当前图数量上限为 ${max}；完整结果可在查询与下载区域查看。`)}</span> : null}
    </div>}
    <div className="selection-count-actions">
      <button type="button" className="analysis-button" disabled={max < min || (paging && !known)} onClick={() => choose(Math.min(max, control.defaultValue || 20))}>推荐数量</button>
      <button type="button" className="analysis-button selection-count-apply" disabled={!canApply} onClick={apply}>{labels.apply || '应用'}</button>
    </div>
  </div>;
}
