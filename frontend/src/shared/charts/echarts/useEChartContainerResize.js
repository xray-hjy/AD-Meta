import { useEffect, useState } from 'react';

// Observe the container for charts whose width changes with workspace panels.
export default function useEChartContainerResize(enabled = true) {
  const [chart, setChart] = useState(null);
  const observe = enabled && typeof ResizeObserver !== 'undefined';
  useEffect(() => {
    if (!observe || !chart || chart.isDisposed()) return undefined;
    const host = chart.getDom();
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = host;
      if (!chart.isDisposed() && width && height && (chart.getWidth() !== width || chart.getHeight() !== height)) {
        chart.resize({ width, height });
      }
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    return () => observer.disconnect();
  }, [chart, observe]);

  return { autoResize: !observe, onChartReady: observe ? setChart : undefined };
}
