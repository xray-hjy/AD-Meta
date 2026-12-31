import { useCallback, useState } from 'react';
import { TitleComponent } from 'echarts/components';
import { echarts } from '../../../../shared/charts/echarts/EChartBase';
import HeatmapEChart from '../../../../shared/charts/echarts/HeatmapEChart';
import EChartDataZoomViewport from '../../../../shared/charts/echarts/EChartDataZoomViewport';
import { NumericHeatmapSurface } from '../../../../shared/charts/heatmap/HeatmapSurface';
import '../../../../shared/charts/echarts/CartesianEChart';
import { phylumLegendGridTop } from './phylumViews';

echarts.use([TitleComponent]);

export default function PhylumChartCanvas({ option, view }) {
  const [legendGridTop, setLegendGridTop] = useState(0);
  const fitLegendRows = useCallback((chart, current) => {
    const legend = current.legend?.[0];
    if (!legend?.show) return;
    const top = phylumLegendGridTop(legend, chart.getWidth());
    setLegendGridTop(top);
    if (top !== current.grid[0].top) chart.setOption({ grid: { top } });
  }, []);
  const hasPreview = view === 'samples' || view === 'heatmap';
  const columns = option.xAxis.data?.length || 0;
  const itemCount = ['heatmap', 'difference'].includes(view) ? option.yAxis.data.length : 0;
  const gridTop = Math.max(option.grid.top, option.legend.show ? legendGridTop : 0);
  const plotHeight = Math.max(260, itemCount * (option.yAxis.axisLabel.fontSize + 6));
  const minHeight = Math.max(520, gridTop + option.grid.bottom + plotHeight);
  const autoLimit = { stacked: 600, samples: 740, heatmap: 180 + itemCount * 34, difference: 160 + itemCount * 42 };
  const samplePosition = percent => 1 + Math.round(percent / 100 * (columns - 1));

  const chart = <EChartDataZoomViewport chart={HeatmapEChart} option={option} showNavigation={hasPreview} showZoomToolbar={hasPreview}
    navigationAxis={view === 'heatmap' ? 'both' : 'x'}
    formatRange={({ start, end }) => `${samplePosition(start)}–${samplePosition(end)} / ${columns} 个样本`}
    onLayout={option.legend.show ? fitLegendRows : undefined}
    minHeight={minHeight} preferredHeight={600} maxHeight={Math.max(minHeight, Math.min(780, autoLimit[view] ?? 680))} minWidth={view === 'heatmap' ? 720 : 640}
    ariaLabel="门级图形画布，窄屏可左右滚动"
    chartProps={{
      style: { height: '100%', width: '100%' }, notMerge: true, showDataTable: false, frameActions: true,
      exportConfig: {
        fileName: `phylum-${view}-complete`, title: '导出完整门级图像', format: 'svg', fullDataZoom: true,
        menu: { summary: '图像包含当前门级视图的完整范围，保留样式和图例选择。' },
        minWidth: hasPreview ? Math.max(1200, columns * 18 + 240) : 1200,
        maxWidth: 12000, minHeight: Math.max(650, minHeight),
        prepareOption: (current, { size }) => ({
          ...current,
          grid: [{ ...current.grid[0], top: phylumLegendGridTop(current.legend?.[0], size.width) }],
        }),
      },
    }} />;
  return view === 'heatmap' ? <NumericHeatmapSurface>{chart}</NumericHeatmapSurface> : chart;
}
