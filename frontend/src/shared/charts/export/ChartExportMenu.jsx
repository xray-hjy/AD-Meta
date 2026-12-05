import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ChartImageExportSettings from './ChartImageExportSettings';
import './chart-export-menu.css';

const THEME_VARIABLES = [
  '--workspace-accent', '--workspace-accent-soft', '--workspace-ink', '--workspace-surface', '--workspace-context-background',
  '--workspace-primary', '--workspace-primary-ink',
  '--color-accent', '--color-accent-soft', '--color-border', '--color-border-soft',
  '--color-bg-panel', '--color-text-main', '--color-text-muted',
];

export default function ChartExportMenu({ action, storageKey, renderSettings }) {
  const [portalHost, setPortalHost] = useState(null);
  const open = Boolean(portalHost);
  const id = useId();
  const trigger = useRef(null);
  const panel = useRef(null);
  const [draftSettings, setDraftSettings] = useState(null);
  const heading = action.dialogTitle || '图像导出设置';
  const close = () => {
    setPortalHost(null);
    document.getElementById(`${id}-trigger`)?.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    const button = trigger.current;
    const popup = panel.current;
    const theme = getComputedStyle(button);
    THEME_VARIABLES.forEach(key => popup.style.setProperty(key, theme.getPropertyValue(key)));
    const place = () => {
      const anchor = button.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = window.innerHeight;
      const width = Math.min(340, Math.max(0, viewportWidth - 32));
      const topInset = portalHost === document.body ? 66 : 16;
      const maxHeight = Math.min(640, viewportHeight - topInset - 16);
      const height = Math.min(popup.scrollHeight + 2, maxHeight);
      const below = anchor.bottom + 8;
      const above = anchor.top - height - 8;
      const preferredTop = below + height <= viewportHeight - 16 ? below : above;
      const top = Math.max(topInset, Math.min(preferredTop, viewportHeight - height - 16));
      const left = Math.max(16, Math.min(anchor.right - width, viewportWidth - width - 16));
      Object.assign(popup.style, { top: `${top}px`, left: `${left}px`, width: `${width}px`, maxHeight: `${maxHeight}px` });
    };
    place();
    (popup.querySelector('.chart-image-export__formats [aria-pressed="true"]') || popup.querySelector('button'))
      ?.focus({ preventScroll: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(popup);
    observer?.observe(button);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, portalHost]);

  useEffect(() => {
    if (!open) return undefined;
    const outside = event => {
      if (!trigger.current?.contains(event.target) && !panel.current?.contains(event.target)) setPortalHost(null);
    };
    const escape = event => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        setPortalHost(null);
        trigger.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return <div className="chart-toolbar-popover chart-toolbar-popover--export">
    <button ref={trigger} id={`${id}-trigger`} type="button" className="analysis-button chart-export-trigger"
      disabled={action.disabled} aria-label={action.label || '导出图像'} aria-expanded={open}
      aria-controls={open ? id : undefined} aria-haspopup="dialog"
      onClick={event => setPortalHost(open ? null : event.currentTarget.closest('dialog[open]') || document.fullscreenElement || document.body)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11m0 0 4-4m-4 4-4-4M4 18v3h16v-3" /></svg>
      {action.text || '导出'}<span className="chart-export-trigger__chevron" aria-hidden="true">⌄</span>
    </button>
    {open && createPortal(<div ref={panel} id={id} className="chart-export-panel" role="dialog" aria-labelledby={`${id}-title`}>
      <div className="chart-toolbar-popover__heading">
        <h2 id={`${id}-title`} className="chart-export-panel__title">{heading}</h2>
        <button type="button" className="analysis-button" aria-label={`关闭${heading}`} onClick={close}>×</button>
      </div>
      {renderSettings ? renderSettings(close) : <ChartImageExportSettings action={action} close={close} storageKey={storageKey}
        draft={draftSettings} onDraftChange={setDraftSettings} />}
      {action.secondaryAction && <div className="chart-image-export__secondary">
        <button type="button" className="analysis-button" onClick={() => { action.secondaryAction.onClick(); close(); }}>
          {action.secondaryAction.label}
        </button>
      </div>}
    </div>, portalHost)}
  </div>;
}
