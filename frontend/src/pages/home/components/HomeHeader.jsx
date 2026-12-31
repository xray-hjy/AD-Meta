import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import BrandMark from '../../../shared/brand/BrandMark';
import { HOME_CHAPTERS, HOME_COPY } from '../homeContent';

const copy = HOME_COPY.header;

function jumpTo(action) {
  return event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    action();
  };
}

function QuickNavigation({ onChapter, onSection }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = event => {
      if (!root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  return <div ref={root} className="home-jump" onKeyDown={event => {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    setOpen(false);
    trigger.current.focus({ preventScroll: true });
  }}>
    <button type="button" ref={trigger} aria-expanded={open} aria-controls="home-jump-links"
      onClick={() => setOpen(!open)}>{copy.jump}
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
    <div id="home-jump-links" className="home-jump-links" hidden={!open}>
      <div className="home-jump-columns" aria-hidden="true"><span>{copy.gallery}</span><span>{copy.direct}</span></div>
      {HOME_CHAPTERS.map(chapter =>
        <div className="home-jump-row" key={chapter.key} style={{ '--chapter-accent': chapter.accent }}>
          <a href={'#' + chapter.id} aria-label={copy.galleryLink(chapter.label)}
            onClick={jumpTo(() => { setOpen(false); onChapter(chapter.key); })}>{chapter.label}</a>
          <Link to={chapter.route}>{chapter.entry?.direct ?? copy.analysis}
            <span aria-hidden="true">{HOME_COPY.symbols.external}</span>
          </Link>
        </div>)}
      <a className="home-jump-foundation" href="#home-evidence"
        onClick={jumpTo(() => { setOpen(false); onSection('foundation'); })}>{copy.foundation}</a>
    </div>
  </div>;
}

export default function HomeHeader({ onChapter, onSection }) {
  return <header className="site-header">
    <a className="brand" href="#home-top" aria-label={HOME_COPY.brand.homeLabel}
      onClick={jumpTo(() => onSection('hero'))}><BrandMark size="home" /><span>{HOME_COPY.brand.name}</span></a>
    <nav className="header-nav" aria-label={copy.navigationLabel}>
      <QuickNavigation onChapter={onChapter} onSection={onSection} />
      <a href="#home-showcase" onClick={jumpTo(() => onChapter('species'))}>{copy.showcase}</a>
      <a href="#home-evidence" onClick={jumpTo(() => onSection('foundation'))}>{copy.foundation}</a>
      <a href="#home-customization" onClick={jumpTo(() => onChapter('custom'))}>{copy.customization}</a>
      <Link className="header-reference" to="/reference/gmrepo">{copy.reference}</Link>
      <Link className="header-cta" to="/analysis/abundance">{copy.analysis} <span aria-hidden="true">{HOME_COPY.symbols.external}</span></Link>
    </nav>
  </header>;
}
