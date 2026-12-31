import { useCallback, useLayoutEffect, useRef } from 'react';

const clamp = (v, max) => Math.min(Math.max(0, v), Math.max(0, max));

// Position only the floating card. Never resize its chart or dispatch a camera
// update on drag. Relative coordinates keep the chosen corner after resizing.
export default function useNavigationPosition(dockRef, panelRef, open, categoryAxis) {
  const position = useRef(null), drag = useRef(null), bounds = useRef(null);
  const place = useCallback((left, top) => {
    const box = bounds.current;
    if (!box) return;
    const x = clamp(left, box.w), y = Math.max(box.minY, Math.min(box.maxY, top));
    position.current = { x: box.w ? x / box.w : 1, y: box.h ? y / box.h : 1 };
    box.x = x;
    box.y = y;
    const el = dockRef.current;
    el.style.setProperty('--map-x', Math.round(x - box.originX) + 'px');
    el.style.setProperty('--map-y', Math.round(y - box.originY) + 'px');
  }, [dockRef]);

  useLayoutEffect(() => {
    const dock = dockRef.current, panel = panelRef.current;
    const parent = dock.offsetParent || dock.parentElement;
    if (!parent || !open) return;
    const scroller = parent.closest('.main-content');
    let frame;
    const measure = () => {
      const height = parent.clientHeight;
      if (!height || !parent.clientWidth) return;
      const actions = dock.querySelector('.chart-navigation-actions')?.offsetHeight || 0;
      const gutter = actions ? actions + 14 : 8;
      dock.style.setProperty('--map-max-height', Math.max(64, height - gutter - 8) + 'px');
      const originX = dock.offsetLeft - 8;
      const originY = dock.offsetTop + dock.offsetHeight - panel.offsetHeight - gutter;
      const w = Math.max(0, parent.clientWidth - panel.offsetWidth - 16);
      const h = Math.max(0, height - panel.offsetHeight - gutter - 8);
      // A chart can extend below the fold or scroll behind the workspace
      // header. Keep the grip accessible without moving the chart itself.
      const rect = parent.getBoundingClientRect();
      const clip = scroller?.getBoundingClientRect();
      const minY = clamp(Math.max(0, clip?.top ?? 0) - rect.top, h);
      const bottom = Math.min(window.innerHeight, clip?.bottom ?? window.innerHeight);
      const maxY = clamp(h - Math.max(0, rect.bottom - bottom), h);
      // Ranked charts usually taper to the right or bottom. Start in the
      // quieter corner, leaving both range sliders accessible on desktop.
      const homeX = categoryAxis ? Math.max(0, originX - 52) : originX;
      // Leave the button reachable for a click after hovering.
      const homeY = categoryAxis === 'x' ? minY + 40 : originY - 48;
      bounds.current = { originX, originY, homeX, homeY, w, h, minY, maxY };
      const saved = position.current;
      place(saved ? saved.x * w : homeX, saved ? saved.y * h : homeY);
      position.current = saved;
      dock.style.setProperty('--map-height', panel.offsetHeight + 'px');
    };
    const scroll = event => {
      if (frame != null || dock.contains(event.target) || drag.current) return;
      frame = requestAnimationFrame(() => { frame = null; measure(); });
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(parent);
    observer?.observe(panel);
    window.addEventListener('resize', measure);
    document.addEventListener('scroll', scroll, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      document.removeEventListener('scroll', scroll, true);
      if (frame != null) cancelAnimationFrame(frame);
      drag.current = null;
      dock.removeAttribute('data-moving');
    };
  }, [dockRef, panelRef, open, place, categoryAxis]);

  const stop = () => {
    drag.current = null;
    dockRef.current?.removeAttribute('data-moving');
  };
  return {
    onPointerDown(event) {
      if (event.button !== 0 || !bounds.current || drag.current) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      drag.current = { id: event.pointerId, dx: event.clientX - bounds.current.x, dy: event.clientY - bounds.current.y };
      dockRef.current.dataset.moving = 'true';
    },
    onPointerMove(event) {
      const current = drag.current;
      if (current && current.id === event.pointerId) place(event.clientX - current.dx, event.clientY - current.dy);
    },
    onPointerUp: stop, onPointerCancel: stop, onLostPointerCapture: stop,
    onDoubleClick() {
      const box = bounds.current;
      if (box) place(box.homeX, box.homeY);
      position.current = null;
    },
    onKeyDown(event) {
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      const box = bounds.current;
      if (!box || !delta) return;
      event.preventDefault();
      const speed = event.shiftKey ? 80 : 24;
      place(box.x + delta[0] * speed, box.y + delta[1] * speed);
    },
  };
}
