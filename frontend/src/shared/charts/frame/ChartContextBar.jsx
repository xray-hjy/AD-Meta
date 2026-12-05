import { useId, useState } from 'react';
import './chart-context-bar.css';

export default function ChartContextBar({ summary, children, label = '范围与口径', className = '', inline = false }) {
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);

  return <div className={`chart-context-bar${inline ? ' chart-context-bar--inline' : ''} ${className}`.trim()}>
    <div className="chart-context-bar__summary" aria-live="polite">{summary}</div>
    {children ? <>
      <button type="button" className="chart-context-bar__toggle" aria-expanded={expanded} aria-controls={panelId}
        onClick={() => setExpanded(value => !value)}>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <circle cx="8" cy="8" r="5.75" /><path d="M8 7.25v3.5M8 5.25v1" />
        </svg>
        {label}
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>
      <div className="chart-context-bar__details" id={panelId} hidden={!expanded}>{children}</div>
    </> : null}
  </div>;
}
