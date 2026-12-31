import { WorkspaceSlot, WorkspaceSlots } from './WorkspaceSlots';
import { useContext, useCallback, useId, useMemo, useState } from 'react';
import EmptyState from '../../ui/feedback/EmptyState';
import ErrorState from '../../ui/feedback/ErrorState';
import LoadingState from '../../ui/feedback/LoadingState';
import BrandLoader from '../../brand/BrandLoader';
import ChartFrameActionGroup from './ChartFrameActionGroup';
import SelectionWorkspace from '../../data-display/SelectionWorkspace';
import { ChartFrameActionsProvider } from './ChartFrameActionsContext';
import '../../data-display/result-section.css';

export default function ChartFrame({
  title,
  subtitle,
  loading,
  refreshing = false,
  error,
  refreshError = null,
  onRetry,
  empty,
  layout = 'fit',
  controls = null,
  inlineControls = false,
  description = null,
  disclosure = null,
  audit = null,
  loadingState = null,
  collapsible = false,
  sectioned = false,
  secondary = false,
  compact = false,
  chartControls = null,
  styleControls = null,
  selectionPanel = null,
  renderHeader = null,
  children,
}) {
  const slots = useContext(WorkspaceSlots);
  const sheet = slots?.nested || secondary ? null : slots;
  const contentId = useId();
  const [collapsed, setCollapsed] = useState(false);
  const [actionRegistry, setActionRegistry] = useState(() => new Map());
  const [toolbarTarget, setToolbarTarget] = useState(null);
  const [toolsTarget, setToolsTarget] = useState(null);
  const [rankTarget, setRankTarget] = useState(null);
  const [footerTarget, setFooterTarget] = useState(null);
  const [supplementTarget, setSupplementTarget] = useState(null);
  const registerActions = useCallback((owner, actions) => {
    setActionRegistry(current => {
      const next = new Map(current);
      next.set(owner, Array.isArray(actions) ? actions : []);
      return next;
    });
    return () => {
      setActionRegistry(current => {
        if (!current.has(owner)) return current;
        const next = new Map(current);
        next.delete(owner);
        return next;
      });
    };
  }, []);
  const frameActions = useMemo(
    () => Array.from(actionRegistry.values()).flat(),
    [actionRegistry],
  );

  let body = children;
  if (loading) body = loadingState || <LoadingState />;
  else if (error) body = <ErrorState message={error} onRetry={onRetry} />;
  else if (empty) body = <EmptyState message="当前图表暂无可展示数据" />;

  const chartContent = <>
    {body}
    {refreshing ? <div className="chart-frame__refreshing" role="status" aria-live="polite">
      <BrandLoader />
      <span>正在计算新选择，当前仍显示上一版本结果</span>
    </div> : null}
    {!refreshing && refreshError ? <div className="chart-frame__refresh-error" role="alert">
      <span>新选择计算失败，当前仍显示上一版本结果</span>
      {onRetry ? <button type="button" onClick={onRetry}>重试</button> : null}
    </div> : null}
  </>;

  const footer = <div className="chart-frame__audit">
    <div className="chart-frame__results" ref={setSupplementTarget} />
    {audit}
    {(renderHeader || sheet) && <div className="chart-frame__footer-tools" ref={setFooterTarget} />}
  </div>;

  if (sheet) return <ChartFrameActionsProvider registerActions={registerActions}
    toolbarTarget={sheet.style} supplementTarget={supplementTarget} footerTarget={footerTarget}>
    <WorkspaceSlot name="title">{title}</WorkspaceSlot>
    <WorkspaceSlot name="tools"><ChartFrameActionGroup actions={frameActions} /></WorkspaceSlot>
    <WorkspaceSlot name="filters">{controls}</WorkspaceSlot>
    <WorkspaceSlot name="summary">{disclosure}{subtitle && <span className="sheet-subtitle">{subtitle}</span>}</WorkspaceSlot>
    <div className="chart-frame__body">
      {description}
      <WorkspaceSlots.Provider value={{ ...sheet, nested: true }}>
        <div className="chart-frame__content">{chartContent}</div>
      </WorkspaceSlots.Provider>
    </div>
    <WorkspaceSlot name="footer">{footer}</WorkspaceSlot>
  </ChartFrameActionsProvider>;

  if (sectioned && renderHeader) return <ChartFrameActionsProvider registerActions={registerActions}
    toolbarTarget={toolbarTarget} supplementTarget={supplementTarget} footerTarget={footerTarget}>
    <section aria-label={`${title}图表区域`} className={`chart-frame chart-frame--${layout} chart-frame--sectioned chart-frame--compact`} data-chart-layout={layout}>
      {renderHeader({ title, controls, selectionPanel, chartControls: <>{chartControls}<div className="sheet-filters" ref={setRankTarget} /></>, disclosure, description,
        styleSlot: <div className="chart-frame__style-slot" ref={setToolbarTarget}>{styleControls}</div>,
        actions: <><div className="sheet-tools" ref={setToolsTarget} /><ChartFrameActionGroup actions={frameActions} /></> })}
      <div className="chart-frame__body">
        <WorkspaceSlots.Provider value={{ nested: true, tools: toolsTarget, filters: rankTarget, style: toolbarTarget }}>
          <div className="chart-frame__content">{chartContent}</div>
        </WorkspaceSlots.Provider>
        {footer}
      </div>
    </section>
  </ChartFrameActionsProvider>;

  const sectionedChart = sectioned ? <section className={`chart-frame chart-frame--${layout} chart-frame--sectioned${compact ? ' chart-frame--compact' : ''}`} data-chart-layout={layout}>
      <header className="chart-frame__header">
        <div><h2 className="chart-frame__title">{title}</h2>
          {subtitle ? <p className="chart-frame__subtitle">{subtitle}</p> : null}</div>
      </header>
      <div className="chart-frame__body">
        <section className={compact ? 'community-chart-section' : 'result-section community-chart-section'} aria-label={`${title}图表区域`}>
          <header className="result-section__bar result-section__bar--toolbar">
            <div className="result-section__lead">
              <h3 className="result-section__heading">
                <button type="button" className="result-section__toggle" aria-label={`${collapsed ? '展开' : '收起'}${title}`}
                  aria-expanded={!collapsed} aria-controls={contentId} onClick={() => setCollapsed(value => !value)}>
                  <svg className={`result-section__chevron${collapsed ? '' : ' is-open'}`} viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
                  <span className="result-section__title">{compact ? (collapsed ? '展开结果' : '收起结果') : title}</span>
                </button>
              </h3>
              {!collapsed && chartControls ? <div className="result-section__controls">{chartControls}</div> : null}
            </div>
            <div className="result-section__actions chart-frame__action-strip--fill" hidden={collapsed}>
              <div className="chart-frame__style-slot" ref={setToolbarTarget}>{styleControls}</div>
              <ChartFrameActionGroup actions={frameActions} />
            </div>
          </header>
          <div id={contentId} className="result-section__body" hidden={collapsed}>
            {inlineControls && controls ? (
              <div className="chart-frame__settings">
                {disclosure}
                {controls}
              </div>
            ) : disclosure ? <div className="chart-frame__disclosure">{disclosure}</div> : null}
            <div className="chart-frame__content">{chartContent}</div>
          </div>
        </section>
        {footer}
      </div>
    </section> : null;

  const panelControls = selectionPanel ? selectionPanel.controls ?? controls : null;
  if (sectioned) return <ChartFrameActionsProvider registerActions={registerActions}
    toolbarTarget={toolbarTarget} supplementTarget={supplementTarget}>
    {description}
    {controls && !inlineControls && (!panelControls || selectionPanel.controls) ?
      <section className="community-scope-card" data-compact={compact || undefined} aria-label="分析范围与筛选">{controls}</section> : null}
    {panelControls ? <SelectionWorkspace controls={panelControls} summary={selectionPanel.summary}
      initiallyCollapsed={selectionPanel.initiallyCollapsed} editing={selectionPanel.editing}>
      {sectionedChart}
    </SelectionWorkspace> : sectionedChart}
  </ChartFrameActionsProvider>;

  return (
    <ChartFrameActionsProvider registerActions={registerActions} toolbarTarget={toolbarTarget} supplementTarget={supplementTarget}>
      <section className={secondary && slots ? 'sheet-detail' : `chart-frame chart-frame--${layout}`} data-chart-layout={layout}>
      <header className="chart-frame__header">
        <div>
          <h2 className="chart-frame__title">{title}</h2>
          {subtitle ? <p className="chart-frame__subtitle">{subtitle}</p> : null}
        </div>
      </header>
      {description}
      {controls ? <div className="chart-frame__controls">{controls}</div> : null}
      {disclosure || frameActions.length || collapsible ? (
        <div className={`chart-frame__context-bar${collapsible ? ' chart-frame__context-bar--collapsible' : ''}`}>
          <div className="chart-frame__context-main">
            {collapsible ? <button type="button" className="chart-frame__fold" aria-label={`${collapsed ? '展开' : '收起'}${title}`}
              aria-expanded={!collapsed} aria-controls={contentId} onClick={() => setCollapsed(value => !value)}>
              <svg className={`result-section__chevron${collapsed ? '' : ' is-open'}`} viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
              <span className="chart-frame__context-title" title={title}>{title}</span>
            </button> : <span className="chart-frame__context-title" title={title}>{title}</span>}
            <div className="chart-frame__disclosure">{disclosure}</div>
          </div>
          <div className="chart-frame__action-strip chart-frame__action-strip--fill" hidden={collapsible && collapsed}>
            <div className="chart-frame__style-slot" ref={setToolbarTarget} />
            <ChartFrameActionGroup actions={frameActions} />
          </div>
        </div>
      ) : null}
      <div className="chart-frame__body">
        <div id={contentId} className="chart-frame__content" hidden={collapsible && collapsed}>
          {chartContent}
        </div>
        {footer}
      </div>
      </section>
    </ChartFrameActionsProvider>
  );
}
