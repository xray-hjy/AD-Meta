import { useEffect, useId } from 'react';
import './entity-lookup-dialog.css';

export function LookupIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 4.5 4.5" /></svg>;
}

export default function EntityLookupDialog({ title, closeLabel = '关闭', searchLabel, placeholder, query, onQueryChange,
  dialogRef, searchRef, onClose, filters, status, toolbar, resultsRef, resultsLabel, busy, footer, children }) {
  const headingId = useId();
  useEffect(() => {
    if (!dialogRef.current.open) dialogRef.current.showModal();
    searchRef.current.focus({ preventScroll: true });
  }, [dialogRef, searchRef]);

  return <dialog ref={dialogRef} className="entity-lookup" aria-labelledby={headingId} onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) dialogRef.current.close(); }}>
    <div className="entity-lookup__content">
      <header className="entity-lookup__header">
        <h2 id={headingId}>{title}</h2>
        <button type="button" className="analysis-button entity-lookup__close" aria-label={closeLabel}
          onClick={() => dialogRef.current.close()}>×</button>
      </header>
      <div className="entity-lookup__filters">
        <label className="entity-lookup__search"><LookupIcon />
          <input ref={searchRef} type="search" aria-label={searchLabel} placeholder={placeholder} value={query}
            onChange={event => onQueryChange(event.target.value)} />
        </label>
        {filters}
      </div>
      <div className="entity-lookup__status" aria-live="polite">{status}</div>
      {toolbar}
      <div ref={resultsRef} className="entity-lookup__results" role="list" aria-label={resultsLabel} aria-busy={busy || undefined}>{children}</div>
      <footer className="entity-lookup__footer">{footer}</footer>
    </div>
  </dialog>;
}
