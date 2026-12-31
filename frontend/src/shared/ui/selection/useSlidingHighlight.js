import { useLayoutEffect, useRef } from 'react';

// Geometry only. The caller owns selection, focus, and any pending business value.
export default function useSlidingHighlight({ containerRef, highlightRef, selector, resetKey, observeItems = false, enabled = true }) {
  const config = useRef(null);
  const previousReset = useRef(resetKey);
  useLayoutEffect(() => { config.current = { selector, resetKey }; });
  const measureRef = useRef(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const highlight = highlightRef.current;
    if (!enabled || !container || !highlight) return undefined;
    let frame;
    let previous;
    const measure = () => {
      const selectors = Array.isArray(config.current.selector) ? config.current.selector : [config.current.selector];
      let target;
      for (const selector of selectors) {
        target = container.querySelector(selector);
        if (target) break;
      }
      const reset = previousReset.current !== config.current.resetKey;
      previousReset.current = config.current.resetKey;
      if (!target || target.matches(':disabled, [data-disabled], [aria-disabled="true"]')) {
        previous = null;
        highlight.style.opacity = '0';
        container.removeAttribute('data-highlight-visible');
        return;
      }
      // Read the complete box before writing styles. A reflow can move the
      // same choice to another line. Only animate a change of selection.
      const { offsetWidth: width, offsetHeight: height, offsetLeft: left, offsetTop: top } = target;
      const moved = previous && target !== previous.target;
      if (!reset && previous && !moved && width === previous.width && height === previous.height
        && left === previous.left && top === previous.top) return;
      highlight.style.transition = moved && !reset && previous.width && previous.height ? '' : 'none';
      previous = { target, width, height, left, top };
      highlight.style.width = `${width}px`;
      highlight.style.height = `${height}px`;
      highlight.style.transform = `translate(${left}px, ${top}px)`;
      highlight.style.opacity = '1';
      container.setAttribute('data-highlight-visible', '');
      container.setAttribute('data-highlight-ready', '');
    };
    measureRef.current = measure;
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    // The absolutely positioned highlight is excluded from observation. It
    // can be aligned before paint without resizing the observed controls.
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    const observed = new Set();
    const observeChildren = () => {
      for (const node of observed) {
        if (!container.contains(node)) { resize?.unobserve(node); observed.delete(node); }
      }
      for (const node of container.children) {
        if (node !== highlight && !observed.has(node)) { resize?.observe(node); observed.add(node); }
      }
    };
    resize?.observe(container);
    observeChildren();
    // Library list adapters own DOM-highlight changes; controlled button groups
    // are measured after React commits and don't need an attribute observer.
    const mutations = observeItems ? new MutationObserver(records => {
      if (records.some(record => record.type === 'childList')) observeChildren();
      schedule();
    }) : null;
    mutations?.observe(container, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['data-highlighted', 'data-selected', 'data-disabled', 'aria-selected'] });
    if (!resize) window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame); resize?.disconnect(); mutations?.disconnect();
      if (!resize) window.removeEventListener('resize', schedule);
      measureRef.current = null;
    };
  }, [containerRef, highlightRef, observeItems, enabled]);
  useLayoutEffect(() => { measureRef.current?.(); });
}
