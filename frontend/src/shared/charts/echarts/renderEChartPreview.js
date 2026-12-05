import { echarts } from './EChartBase';

export default function renderEChartPreview(option) {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 650, height: 400 });
  try {
    chart.setOption({ ...option, animation: false, title: [], dataZoom: [], tooltip: { show: false },
      toolbox: { show: false }, brush: [] });
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(chart.renderToSVGString())}`;
  } finally {
    chart.dispose();
  }
}
