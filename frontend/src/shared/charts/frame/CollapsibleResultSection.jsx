import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import ChartFrameActionGroup from './ChartFrameActionGroup';
import { ChartFrameActionsProvider } from './ChartFrameActionsContext';
import '../../data-display/result-section.css';

export default function CollapsibleResultSection({ title, summary, storageKey, collapsible = true, actions = null, controls = null,
  renderChartActions = null, actionsPlacement = 'header', stackStyleControls = false, className = '', children, ref }) {
  const id = useId();
  const [folded, setFolded] = useState(() => {
    try { return Boolean(storageKey) && sessionStorage.getItem(storageKey) === 'collapsed'; }
    catch { return false; }
  });
  const collapsed = collapsible && folded;
  const [hasOpened, setHasOpened] = useState(!collapsed);
  const [actionRegistry, setActionRegistry] = useState(() => new Map());
  const [toolbarTarget, setToolbarTarget] = useState(null);
  const registerActions = useCallback((owner, chartActions) => {
    setActionRegistry(current => new Map(current).set(owner, chartActions));
    return () => setActionRegistry(current => {
      const next = new Map(current);
      next.delete(owner);
      return next;
    });
  }, []);
  const chartActions = useMemo(() => Array.from(actionRegistry.values()).flat(), [actionRegistry]);
  useEffect(() => {
    if (!collapsible || !storageKey) return;
    try { sessionStorage.setItem(storageKey, collapsed ? 'collapsed' : 'expanded'); }
    catch { /* Keep folding usable when browser storage is unavailable. */ }
  }, [storageKey, collapsible, collapsed]);

  const actionsLayout = actionsPlacement === 'body' ? '' : ` chart-frame__action-strip--fill${stackStyleControls ? ' chart-frame__action-strip--stack-style' : ''}`;
  const actionsRow = <div className={`result-section__actions${actionsLayout}`}>
    <div className="chart-frame__style-slot" ref={setToolbarTarget} hidden={collapsed} />
    {actions}
    {renderChartActions ? !collapsed && renderChartActions(chartActions) : <ChartFrameActionGroup actions={chartActions} ariaLabel={`${title}操作`} />}
  </div>;
  const heading = <>
    <span id={`${id}-title`} className="result-section__title">{title}</span>
    {summary ? <span className="result-section__summary">{summary}</span> : null}
  </>;

  return <ChartFrameActionsProvider registerActions={registerActions} toolbarTarget={toolbarTarget}>
    <section ref={ref} className={`result-section${collapsible ? '' : ' result-section--fixed'} ${className}`.trim()} aria-labelledby={`${id}-title`}>
      <header className="result-section__bar result-section__bar--toolbar">
        <div className="result-section__lead">
          <h3 className="result-section__heading">
            {collapsible ? <button type="button" className="result-section__toggle" aria-label={`${collapsed ? '展开' : '收起'}${title}`}
              aria-expanded={!collapsed} aria-controls={`${id}-body`} onClick={() => { setHasOpened(true); setFolded(value => !value); }}>
              <svg className={`result-section__chevron${collapsed ? '' : ' is-open'}`} viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
              {heading}
            </button> : heading}
          </h3>
          {!collapsed && controls ? <div className="result-section__controls">{controls}</div> : null}
        </div>
        {actionsPlacement !== 'body' ? actionsRow : null}
      </header>
      <div id={`${id}-body`} className="result-section__body" hidden={collapsed}>
        {actionsPlacement === 'body' ? actionsRow : null}
        {(!collapsible || hasOpened) ? children : null}
      </div>
    </section>
  </ChartFrameActionsProvider>;
}
