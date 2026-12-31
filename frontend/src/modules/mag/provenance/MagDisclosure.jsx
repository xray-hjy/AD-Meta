import { useId, useState } from 'react';

export function MagCollapse({ open, id, children, label, className = '' }) {
  return <div id={id} className={`mag-collapse ${className}`} hidden={!open} inert={!open}>
    <div className="mag-collapse__content" role={label ? 'region' : undefined} aria-label={label}>{children}</div>
  </div>;
}

export default function MagDisclosure({ title, children, className = '', onOpen }) {
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);
  const id = useId();
  return <section className={`mag-disclosure ${className}`}>
    <button className="mag-disclosure__toggle" type="button" aria-expanded={open} aria-controls={id}
      onClick={() => { setOpen(!open); setVisited(true); if (!open) onOpen?.(); }}><span aria-hidden="true" className="mag-disclosure__chevron">›</span>{title}</button>
    <MagCollapse open={open} id={id}>{visited && children}</MagCollapse>
  </section>;
}
