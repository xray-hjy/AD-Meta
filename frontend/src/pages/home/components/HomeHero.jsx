import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import HomeLogo from './HomeLogo';
import HomeHeroBackdrop from './HomeHeroBackdrop';
import { HOME_CHAPTERS, HOME_COPY } from '../homeContent';

export default function HomeHero({ onReplayLogo, onChapter, onSection, reducedMotion, toggleStatic }) {
  const heroRef = useRef(null);
  const entries = HOME_CHAPTERS.filter(chapter => chapter.entry);
  const [selected, setSelected] = useState(entries[0].key);
  const chapter = entries.find(item => item.key === selected);
  return <section className="hero" aria-labelledby="home-title" ref={heroRef}>
    <HomeHeroBackdrop heroRef={heroRef} reducedMotion={reducedMotion} />
    <div className="hero-surface">
    <div className="hero-identity">
      <HomeLogo onReplay={reducedMotion ? null : onReplayLogo} />
      <h1 id="home-title"><span className="hero-title-line">{HOME_COPY.hero.title[0]}</span><em className="hero-title-line">{HOME_COPY.hero.title[1]}</em></h1>
    </div>
    <p className="hero-lead">{HOME_COPY.hero.lead.map(line => <span key={line}>{line}</span>)}</p>
    <div id="home-entry" className="entry-panel" aria-label={HOME_COPY.hero.entryLabel} style={{ '--entry-accent': chapter.accent }}>
      <div className="entry-tabs" role="tablist" aria-label={HOME_COPY.hero.tabsLabel}>
        {entries.map((entry, index) => <button key={entry.key} className="entry-tab" type="button" role="tab" id={'home-tab-' + entry.key}
          aria-controls="home-entry-summary" aria-selected={entry.key === selected} tabIndex={entry.key === selected ? 0 : -1}
          onClick={() => setSelected(entry.key)} onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + entries.length) % entries.length;
            setSelected(entries[next].key);
            event.currentTarget.parentElement.children[next].focus();
          }}>{entry.label}</button>)}
      </div>
      <div className="entry-content" id="home-entry-summary" role="tabpanel" aria-labelledby={'home-tab-' + selected}>
        <div className="entry-copy"><strong>{chapter.entry.title}</strong><p>{chapter.entry.description}</p></div>
        <div className="entry-actions">
          <Link className="button-primary" to={chapter.route}>{chapter.entry.direct} <span aria-hidden="true">{HOME_COPY.symbols.forward}</span></Link>
          <a className="entry-preview" href={'#' + chapter.id} onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onChapter(chapter.key);
          }}>{chapter.entry.action}</a>
        </div>
      </div>
    </div>
    <div className="hero-options">
      <a href="#home-evidence" onClick={event => { event.preventDefault(); onSection('foundation'); }}>
        {HOME_COPY.hero.scrollCue} <span aria-hidden="true">↓</span>
      </a>
      {toggleStatic && <button type="button" aria-pressed={reducedMotion} title={HOME_COPY.hero.staticHint} onClick={toggleStatic}>
        <span aria-hidden="true" className="motion-switch" />{HOME_COPY.hero.staticMode}
      </button>}
    </div>
    </div>
  </section>;
}
