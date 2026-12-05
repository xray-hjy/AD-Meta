import { useLayoutEffect, useRef } from 'react';
import ChartFrame from '../frame/ChartFrame';
import './chart-facet-dialog.css';

export default function ChartFacetDialog({ title, subtitle, label, closeLabel, trigger, onClose, controls, styleControls, children }) {
  const dialog = useRef(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
  }, []);

  return <dialog ref={dialog} className="chart-facet-dialog" aria-label={label}
    onClose={() => {
      trigger?.focus({ preventScroll: true });
      onClose();
    }}
    onClick={event => { if (event.target === event.currentTarget) dialog.current.close(); }}>
    <div className="chart-facet-dialog__content">
      <button type="button" className="analysis-button chart-facet-dialog__close" aria-label={closeLabel}
        onClick={() => dialog.current.close()}>
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
      </button>
      <ChartFrame title={title} subtitle={subtitle} sectioned inlineControls controls={controls} styleControls={styleControls}>
        {children}
      </ChartFrame>
    </div>
  </dialog>;
}
