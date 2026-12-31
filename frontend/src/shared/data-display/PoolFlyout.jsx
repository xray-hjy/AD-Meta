import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './pool-flyout.css';

export function Layers() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5" />
  </svg>;
}

export default function PoolFlyout({ editing, initiallyCollapsed = true, heading, children, triggerClass, className = '', portal = false, ...attributes }) {
  const id = useId();
  const [open, setOpen] = useState(!initiallyCollapsed);
  const [trigger, setTrigger] = useState(null);
  const drawer = useRef(null);
  const closeButton = useRef(null);

  useEffect(() => { if (editing) setOpen(true); }, [editing]);

  useLayoutEffect(() => {
    if (!open || !trigger || !drawer.current) return;
    const position = () => {
      const { bottom, right } = trigger.getBoundingClientRect();
      drawer.current.style.setProperty('--pool-top', Math.round(bottom + 10) + 'px');
      drawer.current.style.setProperty('--pool-right', Math.round(window.innerWidth - right) + 'px');
    };
    position();
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [open, trigger]);

  const close = () => {
    setOpen(false);
    trigger?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!open) return;
    const onEscape = event => {
      if (event.key !== 'Escape' || event.defaultPrevented || Array.from(document.querySelectorAll('dialog[open], [role="listbox"], [role="dialog"]'))
        .some(element => element.getClientRects().length)) return;
      setOpen(false);
      if (drawer.current?.contains(document.activeElement)) trigger?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [open, trigger]);

  const surface = <section className={'pool-flyout ' + className} id={id} ref={drawer}
    aria-label="对象池编辑" data-open={open} inert={!open} aria-hidden={!open} {...attributes}>
    <header className="pool-drawer__header">
      <Layers />{heading}
      <button type="button" className="pool-drawer__close" ref={closeButton} onClick={close} aria-label="关闭对象池">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <path d="m6 6 12 12M6 18 18 6" />
        </svg>
      </button>
    </header>
    <div className="pool-drawer__content">{children}</div>
  </section>;
  return <>
    <button ref={setTrigger} type="button" className={triggerClass} aria-expanded={open} aria-controls={id}
      onClick={event => {
        if (!open && !event.detail) requestAnimationFrame(() => closeButton.current?.focus({ preventScroll: true }));
        setOpen(value => !value);
      }}>
      <Layers />{open ? '收起对象池' : '展开对象池'}
    </button>
    {portal ? trigger && createPortal(surface, trigger.closest('.app') || document.body) : surface}
  </>;
}
