import { describe, expect, it } from 'vitest';
import * as echarts from 'echarts/core';
import { CustomChart, HeatmapChart, ScatterChart } from 'echarts/charts';
import { GridComponent, VisualMapComponent, TooltipComponent, DataZoomComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { setPlatformAPI } from 'zrender/lib/core/platform';
import { functionBarOption, functionMatrixOption, geneTrackOption, coverageSensitivityOption, coverageOption } from './magFunctionOptions';
import { functionalMatrixGeometry } from './magFunctionalGeometry';

const matrix = { namespace: 'kofam_ko', valueKind: 'count', mags: [{ magId: 'M1', quality: { completenessPercent: 90, contaminationPercent: 1 } }, { magId: 'M2' }],
  features: [{ featureId: 'K00929', description: 'butyrate kinase' }, { featureId: 'K01580' }], values: [[2, 0], [null, 1]] };
echarts.use([CustomChart, HeatmapChart, ScatterChart, GridComponent, VisualMapComponent, TooltipComponent, DataZoomComponent, SVGRenderer]);
// SVG engine validation, not a font/layout benchmark; jsdom has no canvas text metrics.
setPlatformAPI({ measureText: text => ({ width: String(text).length * 7 }) });

describe('functional ECharts projections', () => {
  it('keeps the ranking plot usable on mobile without capturing wheel gestures', () => {
    const items = Array.from({ length: 30 }, (_, i) => ({ featureId: 'K0000' + i, carrierCount: i }));
    const option = functionBarOption(items, { containerWidth: 300 });
    expect(option.grid.left + option.grid.right).toBeLessThan(150);
    expect(option.dataZoom).toEqual([expect.objectContaining({ type: 'slider', startValue: 0, endValue: 23 })]);
    expect(option.series[0].data[0].value).toBe(0);
    expect(functionBarOption(items.slice(0, 24)).dataZoom).toEqual([]);
  });
  it('keeps coverage legends above the plot with consistent group colors, shapes and line styles', () => {
    const data = { items: [{ disease: 'AD', coveredFraction: .8, abundancePercent: .1, meanCoverage: 2 },
      { disease: 'NC', coveredFraction: .6, abundancePercent: .2, meanCoverage: 3 }] };
    const scatter = coverageOption(data), sensitivity = coverageSensitivityOption(data);
    for (const option of [scatter, sensitivity]) {
      expect(option.legend.top).toBeLessThan(option.grid.top);
      expect(option.legend.bottom).toBe('auto');
      expect(option.grid.bottom).toBeGreaterThan(option.xAxis.nameGap);
    }
    expect(scatter.series.map(series => series.symbol)).toEqual(['circle', 'diamond']);
    expect(sensitivity.series.map(series => series.lineStyle.type)).toEqual(['solid', 'dashed']);
    expect(sensitivity.legend.data.map(item => item.icon)).toEqual(['line', 'line']);
    expect(sensitivity.legend.data.map(item => item.itemStyle.borderType)).toEqual(['solid', 'dashed']);
    expect(sensitivity.series.map(series => series.itemStyle.color)).toEqual(scatter.series.map(series => series.itemStyle.color));
    expect(sensitivity.series[0].data[80]).toEqual([80, 1]);
    expect(sensitivity.series[0].data[81]).toEqual([81, 0]);
  });
  it('keeps raw values and stable identity through transpose', () => {
    const normal = functionMatrixOption(matrix, { annotations: true });
    const transposed = functionMatrixOption(matrix, { transposed: true });
    const a = normal.series[0].data.find(r => r.magId === 'M1' && r.featureId === 'K00929');
    const b = transposed.series[0].data.find(r => r.id === a.id);
    expect(a.rawCount).toBe(2);
    expect(a.value[2]).toBe(Math.log1p(2));
    expect(b.rawCount).toBe(a.rawCount);
    expect(normal.series[1].data[0].magId).toBe('M2');
    expect(normal.visualMap.seriesIndex).toBe(0);
    expect(normal.series[2].data).toHaveLength(4);
  });

  it('uses interval endpoints and retains raw reverse coordinates', () => {
    const chart = geneTrackOption([{ geneId: 'g1', contigId: 'c1', start: 100, end: 20, strand: -1 }]);
    expect(chart.series[0].encode.x).toEqual([0, 1]);
    expect(chart.dataZoom[0].filterMode).toBe('weakFilter');
    expect(chart.series[0].data[0].value).toEqual([20, 100, 0, -1]);
    expect(chart.series[0].data[0].start).toBe(100);
  });

  it('keeps quality tracks narrow and outside feature columns', () => {
    const chart = functionMatrixOption(matrix, { annotations: true });
    expect(chart.xAxis.data).toEqual(['K00929', 'K01580']);
    expect(chart.series[2].data.map(r => r.trackIndex)).toEqual([0, 1, 0, 1]);
    expect(functionalMatrixGeometry(872, 2)).toMatchObject({ cellWidth: 64, cellHeight: 24, viewportHeight: 760 });
    expect(functionalMatrixGeometry(3, 2).viewportHeight).toBe(280);
  });

  it('computes threshold counts including the exact boundary without altering abundance', () => {
    const chart = coverageSensitivityOption({ items: [{ disease: 'AD', coveredFraction: .5 }, { disease: 'NC', coveredFraction: 0 }] });
    expect(chart.series[0].data[50]).toEqual([50, 1]);
    expect(chart.series[0].data[51]).toEqual([51, 0]);
    expect(chart.series[1].data[0]).toEqual([0, 1]);
  });

  it('renders heatmaps and gene intervals with the actual SVG engine', () => {
    const clustered = { ...matrix, dendrograms: { mags: { leafIds: ['M1', 'M2'], merges: [{ left: 0, right: 1, distance: 1, size: 2 }] } } };
    const options = [functionMatrixOption(clustered, {}), geneTrackOption([{ geneId: 'g1', contigId: 'c1', start: 100, end: 20, strand: -1 }])];
    for (const option of options) {
      const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 1200, height: 600 });
      try {
        chart.setOption(option);
        const svg = chart.renderToSVGString();
        expect(svg).toContain('<svg');
        expect(svg).not.toMatch(/(?:x|y|width|height)="NaN"/);
      } finally { chart.dispose(); }
    }
  });
});
