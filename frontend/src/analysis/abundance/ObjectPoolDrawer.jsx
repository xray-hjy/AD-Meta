import PoolFlyout, { Layers } from '../../shared/data-display/PoolFlyout';
import './object-pool-drawer.css';

export default function ObjectPoolDrawer({ panel }) {
  const { editing, featureLabel, count, summary, controls } = panel;
  const add = panel.onLookup && <button type="button" className="pool-drawer__add" aria-haspopup="dialog"
    disabled={!panel.onLookup} onClick={panel.onLookup}>
    <span aria-hidden="true">+</span>添加{featureLabel}
  </button>;

  return <aside className="abundance-head__pool" aria-label="研究对象工作区">
    <div className="abundance-head__pool-summary">
      <span aria-live="polite">{summary}</span>
      <PoolFlyout portal editing={editing} triggerClass="abundance-tool" className="pool-drawer"
        data-empty={count === 0} data-editing={editing} heading={<>
          <h3>{featureLabel}对象池</h3><span className="pool-drawer__count">{count}</span>
          {panel.rankingControl}
          {count > 0 && add}
        </>}>
        {count === 0 && add && <div className="pool-drawer__empty">
          <Layers />
          <strong>还没有添加{featureLabel}</strong>
          <p>从图表或查找结果中添加，勾选后即可一起对比。</p>
          {add}
        </div>}
        {controls}
      </PoolFlyout>
    </div>
  </aside>;
}
