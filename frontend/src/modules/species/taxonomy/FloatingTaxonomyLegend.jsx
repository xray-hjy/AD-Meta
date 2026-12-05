import { useId, useState } from 'react';

export default function FloatingTaxonomyLegend({ children }) {
  const bodyId = useId();
  const [collapsed, setCollapsed] = useState(false);
  return <aside className="taxonomy-floating-legend" aria-label="门级图例卡片" data-collapsed={collapsed}>
    <header className="taxonomy-floating-legend__header">
      <strong>门级图例</strong>
      <button type="button" aria-expanded={!collapsed} aria-controls={bodyId} onClick={() => setCollapsed(value => !value)}>
        {collapsed ? '展开图例' : '收起图例'}
      </button>
    </header>
    <div id={bodyId} className="taxonomy-floating-legend__body" hidden={collapsed}>{children}</div>
  </aside>;
}
