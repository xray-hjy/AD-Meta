import { useEffect, useState } from 'react';

export default function useEChartNavigationPreview(chart, enabled = true) {
  const [snapshot, setSnapshot] = useState(null);
  useEffect(() => {
    if (!enabled || !chart || chart.isDisposed()) return undefined;
    let timer;
    const capture = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (chart.isDisposed() || !chart.getWidth() || !chart.getHeight()) return;
        const type = chart.getZr().painter.getType() === 'svg' ? 'svg' : 'png';
        const pixelRatio = Math.min(1, 320 / chart.getWidth(), 420 / chart.getHeight());
        setSnapshot({ chart, url: chart.getDataURL({ type, backgroundColor: '#ffffff', pixelRatio }) });
      }, 150);
    };
    chart.on('finished', capture);
    capture();
    return () => {
      clearTimeout(timer);
      if (!chart.isDisposed()) chart.off('finished', capture);
    };
  }, [chart, enabled]);
  return enabled && snapshot?.chart === chart ? snapshot.url : null;
}
