import { useCallback, useMemo, useRef, useState } from 'react';
import HomeHeader from './components/HomeHeader';
import HomeHero from './components/HomeHero';
import HomeShowcase from './components/HomeShowcase';
import HomeFoundation from './components/HomeFoundation';
import GalleryDialog from './components/GalleryDialog';
import useHomeEnvironment from './hooks/useHomeEnvironment';
import useHomeIntro from './hooks/useHomeIntro';
import useSectionReveal from './hooks/useSectionReveal';
import useHomeSectionMotion from './hooks/useHomeSectionMotion';
import useHomeSectionSnap from './hooks/useHomeSectionSnap';
import HomeSection from './components/HomeSection';
import { HomeSectionContext } from './components/HomeSectionContext';
import { createSectionRegistry } from './motion/createSectionRegistry';
import { heroSectionMotion, showcaseSectionMotion, revealSectionMotion } from './motion/sectionMotionPresets';
import { HOME_CHAPTERS, HOME_COPY } from './homeContent';
import './styles/index.css';

const showcaseAnchor = element => element.querySelector('.story-layout');

// Composition only. Content, presentation and motion have separate entry points.
export default function HomePage() {
  const pageRef = useRef(null), showcaseApi = useRef(null);
  const { pinned, reducedMotion, toggleStatic } = useHomeEnvironment();
  const [slide, setSlide] = useState(null);
  const [registry] = useState(createSectionRegistry);
  const showcaseAdapter = useMemo(() => ({
    getStops: () => showcaseApi.current?.sectionStops(),
    isBusy: () => showcaseApi.current?.isBusy() || false,
  }), []);
  const { finish, replayLogo } = useHomeIntro(pageRef, reducedMotion);
  useSectionReveal(pageRef, pinned, reducedMotion);
  useHomeSectionMotion(pageRef, pinned, reducedMotion, registry);
  const sectionApi = useHomeSectionSnap(pageRef, registry, pinned, reducedMotion, Boolean(slide));
  const onChapter = useCallback(key => {
    finish();
    const navigate = () => {
      const article = pageRef.current.querySelector('#' + HOME_CHAPTERS.find(chapter => chapter.key === key).id);
      if (showcaseApi.current) showcaseApi.current.goto(key);
      else if (article) {
        const nearby = Math.abs(article.getBoundingClientRect().top) <= 2 * innerHeight;
        article.scrollIntoView({ behavior: !reducedMotion && nearby ? 'smooth' : 'instant', block: 'start' });
      }
      const target = showcaseApi.current ? pageRef.current.querySelector('[data-stage-key="' + key + '"]') : article;
      target?.focus({ preventScroll: true });
    };
    sectionApi.navigate(navigate);
  }, [finish, reducedMotion, sectionApi]);
  const onSection = useCallback(id => {
    finish();
    sectionApi.goto(id);
    pageRef.current.querySelector('[data-home-section="' + id + '"]')?.focus({ preventScroll: true });
  }, [finish, sectionApi]);
  const onClose = useCallback(() => setSlide(null), []);
  return <HomeSectionContext.Provider value={registry}><div className={'admeta-home motion-ready scroll-ready' + (pinned ? ' scroll-gallery' : '')} ref={pageRef} id="home-top" data-static={reducedMotion}>
    <a className="skip-link" href="#home-entry" onClick={event => {
      event.preventDefault();
      finish();
      pageRef.current.querySelector('.entry-tab[aria-selected="true"]')?.focus();
    }}>{HOME_COPY.hero.skip}</a>
    <HomeHeader onChapter={onChapter} onSection={onSection} />
    <main>
      <HomeSection id="hero" tabIndex={-1} size="viewport" motion={heroSectionMotion}>
        <HomeHero onSection={onSection} toggleStatic={toggleStatic} onReplayLogo={replayLogo} onChapter={onChapter} reducedMotion={reducedMotion} />
      </HomeSection>
      <HomeSection id="showcase" snap="managed" adapter={showcaseAdapter} anchor={showcaseAnchor} motion={showcaseSectionMotion}>
        <HomeShowcase pageRef={pageRef} apiRef={showcaseApi} pinned={pinned} onOpen={setSlide} dialogOpen={Boolean(slide)} onChapter={onChapter} />
      </HomeSection>
      <HomeSection id="foundation" tabIndex={-1} motion={revealSectionMotion}>
        <HomeFoundation />
      </HomeSection>
    </main>
    <footer className="site-footer"><strong>{HOME_COPY.brand.footerName}</strong><span>{HOME_COPY.brand.tagline}</span></footer>
    <GalleryDialog slide={slide} onClose={onClose} />
  </div></HomeSectionContext.Provider>;
}
