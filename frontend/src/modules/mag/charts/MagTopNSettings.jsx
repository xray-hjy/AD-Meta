import { useState } from 'react';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import ChoiceGrid from '../../../shared/ui/selection/ChoiceGrid';
import LoadingState from '../../../shared/ui/feedback/LoadingState';
import { RANKED_PAGE_SIZE, rankedDisplayOptions } from '../../../analysis/session/selection/rankedDisplay';

export default function MagTopNSettings({ value, matchedCount, loading, manual = false, onApply, close, noun = 'MAG', context = '当前搜索匹配' }) {
  const options = rankedDisplayOptions(matchedCount);
  const max = Math.max(1, options.max);
  const [all, setAll] = useState(value === 0);
  const [draft, setDraft] = useState(String(Math.min(value || 20, max)));
  const number = Number(draft);
  const valid = draft !== '' && Number.isInteger(number) && number >= 1 && number <= max;
  const choose = next => { setAll(false); setDraft(String(next)); };
  return <form className="mag-top-n-settings" onSubmit={event => {
    event.preventDefault();
    if (loading || !matchedCount || (!all && !valid)) return;
    onApply(all ? 0 : number); close();
  }}>
    <p className="mag-top-n-settings__context">{loading ? <LoadingState variant="inline" message="正在更新匹配数量…" />
      : <>{context} <strong>{matchedCount.toLocaleString()} 个{noun}</strong></>}</p>
    <SegmentedControl className="mag-top-n-settings__modes" role="group" aria-label="显示范围">
      <button type="button" className="analysis-button" aria-pressed={!all} onClick={() => setAll(false)}>Top N</button>
      <button type="button" className="analysis-button" aria-pressed={all} onClick={() => setAll(true)}>全部匹配</button>
    </SegmentedControl>
    <fieldset disabled={all}>
      <legend>常用数量</legend>
      <ChoiceGrid className="mag-top-n-settings__presets" role="group" aria-label="常用数量">
        {options.presets.map(n => <button type="button" key={n}
          className="analysis-button" aria-pressed={!all && valid && number === n} onClick={() => choose(n)}>Top {n}</button>)}
      </ChoiceGrid>
      <label className="mag-top-n-settings__number">自定义 Top N
        <input aria-label="自定义 Top N" type="number" min="1" max={max} step="1" required={!all} value={draft}
          aria-invalid={!all && !valid} onChange={event => setDraft(event.target.value)} />
      </label>
      <input className="mag-top-n-settings__slider" aria-label={`拖动选择${noun}数量`} type="range" min="1" max={max} step="1"
        value={valid ? number : 1} onChange={event => choose(event.target.value)} />
      <div className="mag-top-n-settings__limits"><span>1</span><span>{max}</span></div>
      {!all && !valid ? <p role="alert">请输入 1–{max} 之间的整数。</p> : null}
    </fieldset>
    <div className="mag-top-n-settings__summary">
      <strong>{all ? `显示全部 ${matchedCount} 个匹配${noun}` : valid ? `显示排名前 ${number} 个${noun}` : '请输入显示数量'}</strong>
      {manual ? <span>应用后按排名选取，已入池对象会保留。</span> : null}
      <span>沿用当前排名依据，列表分页和排序独立。</span>
      {(all ? matchedCount : number) > RANKED_PAGE_SIZE ? <span>每批最多 {RANKED_PAGE_SIZE} 项，可在图表上方翻页。</span> : null}
    </div>
    <div className="mag-top-n-settings__footer">
      <button type="button" className="analysis-button" onClick={() => choose(Math.min(20, max))}>推荐数量</button>
      <button type="submit" className="analysis-button mag-top-n-settings__apply" disabled={loading || !matchedCount || (!all && !valid)}>应用</button>
    </div>
  </form>;
}
