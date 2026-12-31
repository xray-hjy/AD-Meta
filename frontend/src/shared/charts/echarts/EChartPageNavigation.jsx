import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import ChartNavigationDock from '../viewport/navigation/ChartNavigationDock';
import useEChartNavigationPreview from './useEChartNavigationPreview';

import { navigatePageChart, pageChartGeometry } from '../viewport/pageChartGeometry';

export default function EChartPageNavigation({ chart, enabled = true, previewKey, ariaLabel, actions, minTopVisibleHeight = 60 }) {
  const [geometry, setGeometry] = useState(null);
  const [open, setOpen] = useState(false);
  const showDock = enabled || Boolean(actions);
  const preview = useEChartNavigationPreview(chart, enabled && open, previewKey);
  useEffect(() => {
    if (!showDock || !chart || chart.isDisposed()) return undefined;
    const surface = chart.getDom();
    let frame;
    const measure = () => {
      if (frame != null) return;
      frame = requestAnimationFrame(() => { frame = null; setGeometry(pageChartGeometry(surface)); });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(surface);
    if (surface.parentElement) observer.observe(surface.parentElement);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    document.addEventListener('fullscreenchange', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
      document.removeEventListener('fullscreenchange', measure);
      cancelAnimationFrame(frame);
    };
  }, [chart, showDock]);
  if (!showDock || !chart || !geometry || geometry.visible.height < 60 || geometry.visible.width < 60) return null;
  const { world, visible, clip, rect } = geometry;
  if (visible.y <= 1 && visible.height < minTopVisibleHeight) return null;
  const navigate = (x, y) => navigatePageChart(chart.getDom(), x, y);
  const canPan = { left: visible.x > 1, right: visible.x + visible.width < world.width - 1,
    up: geometry.rect.top < clip.top - 1, down: geometry.rect.bottom > clip.bottom + 1 };
  // A long Sankey scrolls with the page. The floating dock's drag bounds are
  // the visible portion of the chart, including in fullscreen and horizontal scroll.
  return createPortal(<div data-navigation-placement="overlay" style={{
    position: 'fixed', pointerEvents: 'none', zIndex: 24,
    left: Math.max(clip.left, rect.left), top: Math.max(clip.top, rect.top),
    width: visible.width, height: visible.height,
  }}>
    <ChartNavigationDock world={world} visible={visible} preview={preview} ariaLabel={ariaLabel}
      stretch={world.height > world.width * 1.5 || world.width > world.height * 3}
      actions={actions} showPreview={enabled} open={open} onOpenChange={setOpen}
      viewport={visible} canPan={canPan} onNavigate={navigate}
      onPan={(dx, dy) => {
        const next = pageChartGeometry(chart.getDom()).visible;
        navigate(next.x + dx, next.y + dy);
      }}
      hint="视野框跟随页面滚动" />
  </div>, document.fullscreenElement || document.body);
}
