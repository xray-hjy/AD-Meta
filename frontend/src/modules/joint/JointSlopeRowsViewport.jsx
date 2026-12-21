import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { jointRankWindow } from './jointRankWindow';

export default function JointSlopeRowsViewport({ children, data, busy, locateTarget, onViewportChange, headerHeight, rowHeight }) {
  const viewportRef = useRef(null);
  const edgeNavigation = useRef(null);
  const previousLocation = useRef(null);
  const { offset, span, estimableCount: total } = data;
  const [continuous, setContinuous] = useState(false);
  const changeWindow = direction => {
    const next = jointRankWindow({ offset: offset + direction * span, span }, total);
    onViewportChange(next.offset, next.span);
  };

  useLayoutEffect(() => {
    if (busy) return;
    const element = viewportRef.current;
    const boundary = edgeNavigation.current;
    edgeNavigation.current = null;
    const fromLocate = locateTarget && previousLocation.current !== locateTarget;
    previousLocation.current = locateTarget;
    if (fromLocate && locateTarget.rank > offset && locateTarget.rank <= offset + span) {
      const rowCenter = (locateTarget.rank - offset - .5) * rowHeight;
      element.scrollTop = rowCenter - (element.clientHeight - headerHeight) / 2;
    } else {
      element.scrollTop = boundary?.offset === offset ? boundary.scrollTop : 0;
    }
  }, [offset, span, busy, locateTarget, headerHeight, rowHeight]);

  const crossBoundary = (direction, move = true) => {
    const element = viewportRef.current;
    // Only consume the gesture that actually requests another rank window.
    // Further scrolling while it loads belongs to the enclosing page.
    if (!continuous || busy || edgeNavigation.current || element.scrollHeight <= element.clientHeight + 1) return false;
    const atStart = element.scrollTop <= 1;
    const atEnd = element.scrollTop + element.clientHeight >= element.scrollHeight - 1;
    if (!direction || (direction < 0 && !atStart) || (direction > 0 && !atEnd)) return false;
    const visibleRows = Math.max(1, Math.ceil((element.clientHeight - headerHeight) / rowHeight));
    // Keep the last screen of the previous window in view while fetching its neighbor.
    const next = jointRankWindow({ offset: offset + direction * Math.max(1, span - visibleRows), span }, total);
    if (next.offset === offset) return false;
    if (move) {
      edgeNavigation.current = { offset: next.offset, scrollTop: element.scrollTop + (offset - next.offset) * rowHeight };
      onViewportChange(next.offset, next.span);
    }
    return true;
  };
  const navigateAtBoundary = useEffectEvent(crossBoundary);

  useEffect(() => {
    if (!continuous) return undefined;
    const element = viewportRef.current;
    let swipeOrigin;
    let swipeDirection = 0;
    let swipeUp = false, swipeDown = false;
    const handleWheel = event => {
      if (event.cancelable && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
        && Math.abs(event.deltaY) > Math.abs(event.deltaX)
        && navigateAtBoundary(Math.sign(event.deltaY))) event.preventDefault();
    };
    const startSwipe = event => {
      swipeOrigin = event.touches.length === 1 ? event.touches[0] : null;
      swipeDirection = 0;
      swipeUp = Boolean(swipeOrigin && navigateAtBoundary(-1, false));
      swipeDown = Boolean(swipeOrigin && navigateAtBoundary(1, false));
    };
    const moveSwipe = event => {
      if (!swipeOrigin || event.touches.length !== 1) return;
      if (swipeDirection) {
        if (event.cancelable) event.preventDefault();
        return;
      }
      const touch = event.touches[0];
      const dy = swipeOrigin.clientY - touch.clientY;
      if (Math.abs(dy) <= Math.abs(swipeOrigin.clientX - touch.clientX) || !(dy < 0 ? swipeUp : swipeDown)) return;
      // Own an outward swipe from its first movement so it cannot continue into the next interval.
      if (event.cancelable) event.preventDefault();
      if (Math.abs(dy) >= 16) swipeDirection = Math.sign(dy);
    };
    const endSwipe = event => {
      if (event.type === 'touchend' && !event.touches.length && swipeDirection) navigateAtBoundary(swipeDirection);
      swipeOrigin = null;
      swipeDirection = 0;
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    element.addEventListener('touchstart', startSwipe, { passive: true });
    element.addEventListener('touchmove', moveSwipe, { passive: false });
    element.addEventListener('touchend', endSwipe);
    element.addEventListener('touchcancel', endSwipe);
    return () => {
      element.removeEventListener('wheel', handleWheel);
      element.removeEventListener('touchstart', startSwipe);
      element.removeEventListener('touchmove', moveSwipe);
      element.removeEventListener('touchend', endSwipe);
      element.removeEventListener('touchcancel', endSwipe);
    };
  }, [continuous]);

  return <>
    {total > span && <div className="joint-correlation-comparison__toolbar" role="group" aria-label="差值排名区间">
      <button type="button" className="analysis-button" disabled={busy || offset <= 0} onClick={() => changeWindow(-1)}>上一段</button>
      <span aria-live="polite">{offset + 1}–{offset + span} / {total}</span>
      <button type="button" className="analysis-button" disabled={busy || offset + span >= total} onClick={() => changeWindow(1)}>下一段</button>
      <label><input type="checkbox" checked={continuous} onChange={event => setContinuous(event.target.checked)} />滚动到边界时自动切换排名区间</label>
    </div>}
    <div ref={viewportRef} className="joint-slope-rows-viewport" role="region" aria-label="按名次浏览配对差值" tabIndex={0}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const direction = { ArrowDown: 1, ArrowUp: -1, PageDown: 1, PageUp: -1 }[event.key];
        if (direction && crossBoundary(direction)) event.preventDefault();
      }}>{children}</div>
  </>;
}
