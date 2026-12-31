import { useEffect, useRef, useState } from 'react';

export default function useEChartNavigationPreview(chart, enabled = true, previewKey) {
  const [snapshot, setSnapshot] = useState(null);
  const lastCapture = useRef(null);
  useEffect(() => {
    if (!enabled || !chart || chart.isDisposed()) return undefined;
    let timer;
    const capture = () => {
      // ECharts also fires finished for hover. With an explicit content key
      // only a new option or a resize needs another full-chart rasterization.
      const cached = lastCapture.current;
      if (previewKey !== undefined && cached?.chart === chart && cached.key === previewKey &&
        chart.getWidth() === cached.width && chart.getHeight() === cached.height) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (chart.isDisposed() || !chart.getWidth() || !chart.getHeight()) return;
        // Wait for the next finished event instead of caching a dimmed view.
        if (previewKey !== undefined && chart.getZr().storage.getDisplayList().some(el => el.hoverState)) return;
        const width = chart.getWidth(), height = chart.getHeight();
        const type = chart.getZr().painter.getType() === 'svg' ? 'svg' : 'png';
        // Keep the same raster budget while preserving enough pixels on the
        // short side of a very tall or wide Sankey.
        const pixelRatio = Math.min(1, 1600 / Math.max(width, height), Math.sqrt(320 * 420 / (width * height)));
        const url = chart.getDataURL({ type, backgroundColor: '#ffffff', pixelRatio });
        lastCapture.current = { chart, key: previewKey, width, height };
        setSnapshot({ chart, key: previewKey, url });
      }, 150);
    };
    chart.on('finished', capture);
    capture();
    return () => {
      clearTimeout(timer);
      if (!chart.isDisposed()) chart.off('finished', capture);
    };
  }, [chart, enabled, previewKey]);
  return enabled && snapshot?.chart === chart && snapshot?.key === previewKey ? snapshot?.url : null;
}
