import { createHeatmapColorScale } from '../../shared/charts/heatmap/heatmapPresentation';
import { HEATMAP_PALETTE_OPTIONS } from '../../shared/charts/heatmap/heatmapPalettes';
import { JOINT_CHART_BACKGROUND_FIELD } from './jointDotStyle';

export const CORRELATION_OVERVIEW_DEFAULTS = {
  palette: 'slate-blue', scale: 'log', backgroundPaint: { mode: 'paper', color: '#fff' },
  identity: true, zeroLines: true, grid: true, cellBorders: false, legend: true, notes: true,
};

const PALETTES = [
  { value: 'slate-blue', label: '雾蓝 / 深蓝', colors: ['#d6e5f3', '#163c68'] },
  ...HEATMAP_PALETTE_OPTIONS,
];

export const CORRELATION_OVERVIEW_FIELDS = [
  { key: 'palette', label: '配色', type: 'palette', options: PALETTES, description: '色阶从低到高对应每格配对数。' },
  { key: 'scale', label: '色阶', options: [{ value: 'log', label: '对数' }, { value: 'linear', label: '线性' }] },
  JOINT_CHART_BACKGROUND_FIELD,
  { key: 'identity', label: '等值线', type: 'switch', description: '显示 AD ρ = NC ρ 的对角线。' },
  { key: 'zeroLines', label: '零值线', type: 'switch', more: true },
  { key: 'grid', label: '坐标网格', type: 'switch', more: true },
  { key: 'cellBorders', label: '色格边框', type: 'switch', more: true },
  { key: 'legend', label: '图例', type: 'switch', more: true },
  { key: 'notes', label: '读图说明', type: 'switch', more: true },
];

export function correlationCountScale(max, style) {
  const { colors } = PALETTES.find(palette => palette.value === style.palette) ?? PALETTES[0];
  const logarithmic = style.scale !== 'linear';
  const transform = logarithmic ? Math.log : value => value;
  const color = createHeatmapColorScale({ colors, min: transform(1), max: transform(max) });
  const midpoint = Math.round(logarithmic ? Math.sqrt(max) : (max + 1) / 2);
  return {
    paint: count => color(max === 1 ? transform(1) + .6 : transform(count)),
    legend: [...new Set([1, midpoint, max])],
    label: `每格配对数（${logarithmic ? '对数' : '线性'}色阶）`,
  };
}
