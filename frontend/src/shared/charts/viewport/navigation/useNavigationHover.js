import { useCallback, useEffect, useRef } from 'react';

const ENTER_DELAY = 120;
const LEAVE_DELAY = 240;

function distanceTo(element, { clientX, clientY }) {
  const rect = element.getBoundingClientRect();
  return Math.hypot(Math.max(rect.left - clientX, 0, clientX - rect.right),
    Math.max(rect.top - clientY, 0, clientY - rect.bottom));
}

// A ranked chart can place the preview in the opposite corner from its
// button. Extend the grace period while travelling towards either one,
// without putting an invisible hit area over the chart.
export default function useNavigationHover({ orbRef, contentRef, open, pinned, showPreview, changeOpen }) {
  const timer = useRef(null);
  const crossing = useRef(null);
  const cancel = useCallback(() => {
    clearTimeout(timer.current);
    if (crossing.current) document.removeEventListener('pointermove', crossing.current, true);
    crossing.current = null;
  }, []);

  useEffect(() => cancel, [open, pinned, showPreview, cancel]);

  const enter = event => {
    if (open || !showPreview || event.pointerType !== 'mouse' || event.buttons) return;
    cancel();
    timer.current = setTimeout(() => changeOpen(true, false), ENTER_DELAY);
  };
  const leave = event => {
    cancel();
    if (!open || pinned || event.pointerType !== 'mouse') return;
    const target = orbRef.current.contains(event.target) ? contentRef.current : orbRef.current;
    let best = distanceTo(target, event);
    const schedule = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        cancel();
        changeOpen(false, false);
      }, LEAVE_DELAY);
    };
    crossing.current = pointer => {
      if (pointer.pointerType !== 'mouse' || pointer.buttons) return;
      const distance = distanceTo(target, pointer);
      if (distance < best) {
        best = distance;
        schedule();
      }
    };
    document.addEventListener('pointermove', crossing.current, true);
    schedule();
  };
  return { enter, leave, cancel };
}
