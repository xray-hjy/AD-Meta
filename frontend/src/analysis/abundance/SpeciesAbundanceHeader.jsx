import '../workspace/workspace-sheet.css';
import ObjectPoolDrawer from './ObjectPoolDrawer';
import { useId, useState } from 'react';
import './species-abundance.css';

function Icon({ path }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>;
}

export default function ComparisonHeader({
  title, source, descriptionOpen, onDescriptionChange, description, disclosure,
  selectionPanel, styleSlot, actions, controls, chartControls, filterRowRef,
}) {
  const id = useId();
  const [stylesOpen, setStylesOpen] = useState(true);
  const [toolsOpen, setToolsOpen] = useState(false);
  return <header className="abundance-head">
    <div className="abundance-head__title">
      <h2 className="chart-frame__title">{title}</h2>
      {source || (description && <button type="button" className="abundance-tool" aria-expanded={descriptionOpen} aria-controls={id + '-source'}
        onClick={() => onDescriptionChange(!descriptionOpen)}>
        <Icon path="M4 4h12l4 4v12H4z M15 4v5h5 M8 12h8 M8 16h6" />数据说明
      </button>)}
      <button type="button" className="abundance-tool abundance-head__mobile" aria-expanded={toolsOpen}
        aria-controls={id + '-tools'} onClick={() => setToolsOpen(value => !value)}>图表工具</button>
      <div className="abundance-head__tools" id={id + '-tools'} data-open={toolsOpen}>
        <button type="button" className="abundance-tool abundance-head__style-toggle" aria-expanded={stylesOpen} aria-controls={id + '-style'}
          onClick={() => setStylesOpen(value => !value)}>
          <Icon path="M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0" />图形样式
        </button>
        {actions}
      </div>
      <div id={id + '-style'} className="abundance-head__style" data-open={stylesOpen} inert={!stylesOpen}>{styleSlot}</div>
    </div>
    <div className="abundance-head__source" id={id + '-source'} hidden={!descriptionOpen}>{descriptionOpen ? description : null}</div>
    <div className="abundance-head__filters" ref={filterRowRef}>
      {controls}
      <div className="abundance-head__rank">{chartControls}</div>
    </div>
    <div className="abundance-head__meta">
      {disclosure}
      {selectionPanel && <ObjectPoolDrawer panel={selectionPanel} />}
    </div>
  </header>;
}
