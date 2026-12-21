import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import ChartNavigationDock from '../viewport/navigation/ChartNavigationDock';
import { CHART_NAVIGATION_PANEL_HEIGHT, chartNavigationLayout } from '../viewport/navigation/chartNavigationLayout';
import useEChartNavigationPreview from './useEChartNavigationPreview';

import { navigatePageChart, pageChartGeometry } from '../viewport/pageChartGeometry';

export default function EChartPageNavigation({ chart, enabled = true, previewKey, ariaLabel, actions, minTopVisibleHeight = 60 }) {
  const [geometry, setGeometry] = useState(null);
  const [panelHeight, setPanelHeight] = useState(CHART_NAVIGATION_PANEL_HEIGHT);
  const [preferredOpen, setPreferredOpen] = useState(null);
  const showDock = enabled || Boolean(actions);
  const preview = useEChartNavigationPreview(chart, enabled, previewKey);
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
  const availableWidth = clip.right - clip.left;
  const layout = chartNavigationLayout({ width: availableWidth });
  const open = preferredOpen ?? (layout.placement === 'side');
  const dockHeight = enabled && open ? panelHeight + 16 : 60;
  const minimumVisibleHeight = Math.max(visible.y <= 1 ? minTopVisibleHeight : 60, dockHeight);
  const needsRoom = visible.height < minimumVisibleHeight;
  const anchorRight = clip.right - rect.right >= layout.panelWidth + 16 ? clip.right : Math.min(clip.right, rect.right);
  const navigate = (x, y) => navigatePageChart(chart.getDom(), x, y);
  const canPan = { left: visible.x > 1, right: visible.x + visible.width < world.width - 1,
    up: geometry.rect.top < clip.top - 1, down: geometry.rect.bottom > clip.bottom + 1 };
  return createPortal(<ChartNavigationDock world={world} visible={visible} preview={preview} ariaLabel={ariaLabel}
    actions={actions} showPreview={enabled} open={open} onOpenChange={setPreferredOpen} onPanelHeightChange={setPanelHeight}
    viewport={visible} canPan={canPan} onNavigate={navigate}
    onPan={(dx, dy) => {
      const next = pageChartGeometry(chart.getDom()).visible;
      navigate(next.x + dx, next.y + dy);
    }}
    hint="视野框跟随页面滚动"
    style={{ position: 'fixed', right: window.innerWidth - anchorRight + 8,
      bottom: window.innerHeight - Math.min(clip.bottom, rect.bottom) + 8, zIndex: 24,
      width: Math.min(layout.panelWidth, availableWidth - 16), visibility: needsRoom ? 'hidden' : undefined }} />,
  document.fullscreenElement || document.body);
}
