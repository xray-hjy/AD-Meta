import { interpolateRgb, piecewise, scaleSequential } from 'd3';
import { HEATMAP_CELL_GRID, heatmapGridSeries } from './heatmapCellStyle';
import { HEATMAP_PALETTE_OPTIONS } from './heatmapPalettes';

const DEFAULT_NUMERIC_COLORS = HEATMAP_PALETTE_OPTIONS.find(palette => palette.value === 'viridis').colors;

export const HEATMAP_TOOLTIP_STYLE = {
  confine: true,
  backgroundColor: '#ffffff',
  borderColor: '#cbd5e1',
  borderWidth: 1,
  padding: [8, 10],
  textStyle: { color: '#1e293b', fontSize: 11 },
};

export function createHeatmapColorScale({ colors = DEFAULT_NUMERIC_COLORS, min, max }) {
  return scaleSequential(piecewise(interpolateRgb, colors))
    .domain([min, max === min ? min + 1 : max]).clamp(true);
}

// The adapters supply the domain, the displayed values and the cell metadata.
export function numericHeatmapOption(option, { grid = false, seriesIndex = 0 } = {}) {
  const presentScale = scale => ({
    orient: 'horizontal', itemWidth: 12, itemHeight: 140, seriesIndex,
    ...scale, inRange: { color: DEFAULT_NUMERIC_COLORS, ...scale.inRange },
  });
  const visualMap = Array.isArray(option.visualMap)
    ? option.visualMap.map((scale, index) => index === 0 ? presentScale(scale) : scale)
    : option.visualMap && presentScale(option.visualMap);
  const series = option.series.map((item, index) => index === seriesIndex && item.type === 'heatmap'
    ? { ...item, itemStyle: { ...item.itemStyle, borderWidth: 0 } } : item);
  return {
    ...option,
    aria: { ...option.aria, decal: { show: false } },
    tooltip: { trigger: 'item', ...option.tooltip, ...HEATMAP_TOOLTIP_STYLE,
      textStyle: { ...option.tooltip?.textStyle, ...HEATMAP_TOOLTIP_STYLE.textStyle } },
    ...(visualMap && { visualMap }),
    series: grid ? [...series, heatmapGridSeries(HEATMAP_CELL_GRID.borderColor)] : series,
  };
}
