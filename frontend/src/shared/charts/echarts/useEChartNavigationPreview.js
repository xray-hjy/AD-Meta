import { useEffect, useState } from 'react';

export default function useEChartNavigationPreview(chart, enabled = true, previewKey) {
  const [snapshot, setSnapshot] = useState(null);
  useEffect(() => {
    if (!enabled || !chart || chart.isDisposed()) return undefined;
    let timer;
    let capturedWidth, capturedHeight;
    const capture = () => {
      // ECharts also fires finished for hover. With an explicit content key
      // only a new option or a resize needs another full-chart rasterization.
      if (previewKey !== undefined && chart.getWidth() === capturedWidth && chart.getHeight() === capturedHeight) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (chart.isDisposed() || !chart.getWidth() || !chart.getHeight()) return;
        // Wait for the next finished event instead of caching a dimmed view.
        if (previewKey !== undefined && chart.getZr().storage.getDisplayList().some(el => el.hoverState)) return;
        capturedWidth = chart.getWidth();
        capturedHeight = chart.getHeight();
        const type = chart.getZr().painter.getType() === 'svg' ? 'svg' : 'png';
        const pixelRatio = Math.min(1, 320 / capturedWidth, 420 / capturedHeight);
        setSnapshot({ chart, url: chart.getDataURL({ type, backgroundColor: '#ffffff', pixelRatio }) });
      }, 150);
    };
    chart.on('finished', capture);
    capture();
    return () => {
      clearTimeout(timer);
      if (!chart.isDisposed()) chart.off('finished', capture);
    };
  }, [chart, enabled, previewKey]);
  return enabled && snapshot?.chart === chart ? snapshot.url : null;
}
