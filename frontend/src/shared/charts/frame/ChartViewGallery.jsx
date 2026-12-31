import { useId, useLayoutEffect, useRef } from 'react';
import SegmentedControl from '../../ui/selection/SegmentedControl';
import './chart-view-gallery.css';

export function ChartViewSwitch({ views, active, onChange, ariaLabel, hint }) {
  const previous = useRef(active);
  const current = useRef(null);
  useLayoutEffect(() => {
    // The activated preview unmounts. Keep keyboard navigation at its matching tab.
    if (previous.current === 'overview' && active !== 'overview' && document.activeElement === document.body) {
      current.current?.focus();
    }
    previous.current = active;
  }, [active]);
  return <>
    <SegmentedControl as="nav" className="chart-view-switch" data-overview={active === 'overview' || undefined} aria-label={ariaLabel}>
      <button type="button" className="chart-chip" aria-pressed={active === 'overview'} onClick={() => onChange('overview')}>总览</button>
      {views.map(({ key, name }) => <button key={key} type="button" className="chart-chip"
        ref={active === key ? current : null} aria-pressed={active === key} onClick={() => onChange(key)}>{name}</button>)}
    </SegmentedControl>
    {active === 'overview' && hint && <span className="chart-view-switch__hint">{hint}</span>}
  </>;
}

export default function ChartViewGallery({ views, preview, status, onChange, ariaLabel = '可视化总览' }) {
  const id = useId();
  return <div className="chart-view-gallery" role="region" aria-label={ariaLabel}>
    {views.map(view => {
      const note = status?.(view);
      return <button key={view.key} type="button" className="chart-view-gallery__card"
        aria-label={view.name} aria-describedby={id + view.key} onClick={() => onChange(view.key)}>
        <span className="chart-view-gallery__copy">
          <strong>{view.name}
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
              <path d="M3 10h13m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </strong>
          <span id={id + view.key}>{view.use}{note && <small>{note}</small>}</span>
        </span>
        <span className="chart-view-gallery__preview" aria-hidden="true">{preview(view)}</span>
      </button>;
    })}
  </div>;
}
