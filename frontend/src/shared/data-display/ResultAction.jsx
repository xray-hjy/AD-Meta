import { useId, useLayoutEffect, useRef, useState } from 'react';
import './result-dialog.css';

const icons = {
  stats: <path d="M3 20h18M6 16v-5m6 5V4m6 12V8" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-9v.5" /></>,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />,
  data: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 10v10" /></>,
  audit: <path d="M3 5h18l-7 8v5l-4 2v-7z" />,
  results: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M3 15h18M10 10v10" /></>,
};

export function ResultDialog({ title, summary, kind = 'data', className = '', onOpenChange, children }) {
  const ref = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
    return () => dialog.close?.();
  }, []);

  return <dialog className="result-dialog" data-kind={kind} ref={ref} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onOpenChange(false); }}
    onClick={event => { if (event.target === event.currentTarget) onOpenChange(false); }}>
    <div className="result-dialog__surface">
      <header>
        <div><h2 id={titleId}>{title}</h2>{summary && <span className="result-dialog__summary">{summary}</span>}</div>
        <button type="button" aria-label="关闭面板" onClick={() => onOpenChange(false)}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6" /></svg>
        </button>
      </header>
      <div className={`result-dialog__body ${className}`}>{children}</div>
    </div>
  </dialog>;
}

export default function ResultAction({ kind = 'data', title, label = title, summary, hint = summary, open: controlledOpen, onOpenChange, className = '', children }) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const change = onOpenChange ?? setLocalOpen;
  return <>
    <button type="button" className="result-action" data-result={kind} title={typeof hint === 'string' ? hint : undefined}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => change(true)}>
      <svg aria-hidden="true" viewBox="0 0 24 24">{icons[kind]}</svg>
      {label}
    </button>
    {open && <ResultDialog title={title} summary={summary} kind={kind} className={className} onOpenChange={change}>
      {children}
    </ResultDialog>}
  </>;
}
