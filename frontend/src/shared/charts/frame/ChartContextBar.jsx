import { useRef } from 'react';
import { Popover } from '@base-ui/react/popover';
import './chart-context-bar.css';

export default function ChartContextBar({ summary, children, label = '范围与口径', className = '', inline = false }) {
  const host = useRef(null);
  return <div ref={host} className={`chart-context-bar${inline ? ' chart-context-bar--inline' : ''} ${className}`.trim()}>
    <div className="chart-context-bar__summary" aria-live="polite">{summary}</div>
    {children ? <Popover.Root>
      <Popover.Trigger className="chart-context-bar__toggle">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <circle cx="8" cy="8" r="5.75" /><path d="M8 7.25v3.5M8 5.25v1" />
        </svg>
        {label}
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </Popover.Trigger>
      <Popover.Portal keepMounted container={host}>
        <Popover.Positioner className="chart-context-bar__positioner" positionMethod="fixed" align="end"
          sideOffset={7} collisionPadding={{ top: 66, bottom: 12, left: 12, right: 12 }}>
          <Popover.Popup aria-label={label} className="chart-context-bar__details selection-popup-transition">
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root> : null}
  </div>;
}
