import { interpolateRdYlBu, interpolateSpectral, interpolateRdGy } from 'd3';
import { HEATMAP_PALETTE_OPTIONS, ROW_Z_PALETTE_OPTIONS } from '../../shared/charts/heatmap/heatmapPalettes';
import { createHeatmapColorScale } from '../../shared/charts/heatmap/heatmapPresentation';

export const JOINT_HEATMAP_DEFAULTS = {
  transposed: false, palette: 'auto', labels: true, values: true, hideEmpty: false, borders: false, font: 'standard', contrast: 'enhanced',
  cellAspect: 1.1,
};

const CELL_ASPECTS = [1, 1.1, 1.25];

export function jointHeatmapCellAspect(value) {
  return CELL_ASPECTS.includes(value) ? value : JOINT_HEATMAP_DEFAULTS.cellAspect;
}

export function jointHeatmapAxisLabel(transposed) {
  return transposed ? '横轴 物种 · 纵轴 KO' : '横轴 KO · 纵轴 物种';
}

export const JOINT_HEATMAP_FONT = { small: 10, standard: 11, large: 14 };
export const JOINT_HEATMAP_GRID_MIN = 12;

export const JOINT_HEATMAP_SELECTION_STROKE = { stroke: '#ffffff', lineWidth: 0.85 };

export function jointHeatmapSelectionBox(x, y, width, height) {
  const frameWidth = Math.max(2, width);
  const frameHeight = Math.max(2, height);
  return { x: x + (width - frameWidth) / 2, y: y + (height - frameHeight) / 2, width: frameWidth, height: frameHeight };
}

const divergingPalettes = [
  ['rdylbu', 'RdYlBu · 蓝—浅黄—红', 'RdYlBu', interpolateRdYlBu],
  ['spectral', 'Spectral · 紫蓝—浅黄—红', 'Spectral', interpolateSpectral],
  ['rdgy', 'RdGy · 深灰—白—红', 'RdGy', interpolateRdGy],
].map(([value, label, shortLabel, interpolate]) => ({
  value, label, shortLabel, colors: Array.from({ length: 17 }, (_, index) => interpolate(1 - index / 16)),
}));

export function jointHeatmapPalettes(colorBlindFriendly) {
  const automatic = ROW_Z_PALETTE_OPTIONS.find(option => option.value === (colorBlindFriendly ? 'puor' : 'rdbu'));
  return [
    { ...automatic, value: 'auto', label: '跟随全局色盲设置', shortLabel: '跟随全局' },
    ...ROW_Z_PALETTE_OPTIONS, ...divergingPalettes, ...HEATMAP_PALETTE_OPTIONS,
  ];
}

export function jointHeatmapColors(colors, contrast) {
  if (contrast !== 'enhanced') return colors;
  const color = createHeatmapColorScale({ colors, min: -1, max: 1 });
  // Expand color distances near zero, keeping zero and both limits anchored.
  return Array.from({ length: 65 }, (_, index) => {
    const position = (index - 32) / 32;
    return color(Math.sign(position) * Math.abs(position) ** .65);
  });
}

export const jointHeatmapFields = paletteOptions => [
  { key: 'transposed', label: '交换横纵轴', type: 'toggle', description: '互换横轴和纵轴上的物种与 KO。' },
  { key: 'palette', label: '配色', type: 'palette', options: paletteOptions,
    description: '发散色板与 MAG 同款连续色板。左侧负值，中心零，右侧正值。' },
  { key: 'labels', label: '标签', type: 'switch' },
  { key: 'values', label: '数值', type: 'switch', description: '放大到足够空间时显示单元格内的相关系数' },
  { key: 'hideEmpty', label: '隐藏空行列', type: 'switch', description: '隐藏当前关联指标下所有单元格均无法计算的物种或 KO' },
  { key: 'cellAspect', label: '单元格宽高比', type: 'segments', more: true,
    options: CELL_ASPECTS.map(value => ({ value, label: `${value}:1` })) },
  { key: 'borders', label: '单元格边界', type: 'switch', more: true },
  { key: 'contrast', label: '色阶对比', more: true, options: [
    { value: 'enhanced', label: '增强零点附近的色差' }, { value: 'standard', label: '标准线性' },
  ] },
  { key: 'font', label: '标签字号', more: true, options: [
    { value: 'small', label: '小' }, { value: 'standard', label: '标准' }, { value: 'large', label: '大' },
  ] },
];
