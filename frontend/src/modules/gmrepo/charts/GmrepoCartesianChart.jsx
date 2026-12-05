import { useCallback, useEffect, useRef } from 'react';
import CartesianEChart from '../../../shared/charts/echarts/CartesianEChart';

export default function GmrepoCartesianChart({ option, title, height }) {
  const host = useRef(null);
  const chart = useRef(null);
  const resize = useCallback(instance => {
    const width = host.current?.clientWidth;
    if (width) instance?.resize({ width });
  }, []);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => resize(chart.current?.getEchartsInstance?.()));
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [resize]);

  return <div ref={host} className="gmrepo-chart-host">
    <CartesianEChart ref={chart} option={option} opts={{ renderer: 'svg' }} notMerge showDataTable={false}
      onChartReady={resize} ariaLabel={title} style={{ height }} />
  </div>;
}
