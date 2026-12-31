import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { SidebarContext } from './SidebarContext';

const STORAGE_KEY = 'ad-meta:workspace:sidebar-collapsed-v1';

function readCollapsed() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function AppShell({ topbar, sidebar, main, tone = 'species', compactNavigation = false }) {
  const [desktopCollapsed, setDesktopCollapsed] = useState(readCollapsed);
  const [smallScreen, setSmallScreen] = useState(() => window.matchMedia?.('(max-width: 900px)').matches);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [animateNavigation, setAnimateNavigation] = useState(false);
  const mobile = compactNavigation && smallScreen;
  const collapsed = mobile ? !mobileOpen : desktopCollapsed;
  useEffect(() => {
    if (!compactNavigation || !window.matchMedia) return;
    const query = window.matchMedia('(max-width: 900px)');
    const sync = () => {
      setAnimateNavigation(false);
      setMobileOpen(false);
      setSmallScreen(query.matches);
    };
    sync();
    query.addEventListener?.('change', sync);
    return () => query.removeEventListener?.('change', sync);
  }, [compactNavigation]);
  const regionId = useId();
  const regionRef = useRef(null);
  const toggleRef = useRef(null);
  const registerToggle = useCallback(node => {
    toggleRef.current = node;
  }, []);
  const toggle = useCallback(() => {
    if (!collapsed && regionRef.current?.contains(document.activeElement)) {
      toggleRef.current?.focus({ preventScroll: true });
    }
    setAnimateNavigation(true);
    if (mobile) setMobileOpen(current => !current);
    else setDesktopCollapsed(current => !current);
  }, [collapsed, mobile]);
  const showResults = useCallback((focus = true) => {
    const results = document.getElementById('analysis-results');
    if (mobile) {
      setMobileOpen(false);
      if (window.scrollY) window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (results?.scrollTop) {
      results.scrollTop = 0;
    }
    if (focus) results?.focus({ preventScroll: true });
  }, [mobile]);

  useEffect(() => {
    if (!mobile || !mobileOpen) return;
    const dismiss = event => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open], .topbar-actions:popover-open, [role=listbox]')) return;
      setMobileOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [mobile, mobileOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(desktopCollapsed));
    } catch {
      // Keep the control usable when browser storage is unavailable.
    }
  }, [desktopCollapsed]);

  const sidebarState = useMemo(
    () => ({ collapsed, toggle, regionId, registerToggle, mobile, showResults }),
    [collapsed, toggle, regionId, registerToggle, mobile, showResults],
  );

  return (
    <SidebarContext.Provider value={sidebarState}>
      <div className={`app app--${tone}${collapsed ? ' app--sidebar-collapsed' : ''}`}
        data-auto-navigation={compactNavigation && !animateNavigation || undefined}
        data-mobile-open={mobileOpen || undefined}>
        <a className="skip-link mobile-result-jump" href="#analysis-results" aria-label="跳到当前分析结果"
          onClick={() => setMobileOpen(false)}>查看结果</a>
        {topbar}
        <div className="app-body">
          <div
            id={regionId}
            ref={regionRef}
            className="sidebar-region"
            aria-hidden={collapsed || undefined}
            inert={collapsed}
          >
            <div className="sidebar-region__content">{sidebar}</div>
          </div>
          {main}
        </div>
      </div>
    </SidebarContext.Provider>
  );
}
