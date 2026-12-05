import { interpolateViridis, interpolateCividis, interpolateMagma, interpolateBlues, interpolatePuBuGn, interpolateYlOrBr,
  interpolateRdBu, interpolateBrBG, interpolatePuOr, interpolatePRGn, interpolateYlOrRd } from 'd3';

const sample = (interpolate, start = 0, end = 1) => Array.from({ length: 17 }, (_, i) => interpolate(start + (end - start) * i / 16));
// ColorBrewer / Matplotlib families, sampled from d3-scale-chromatic.
// Pale ends of the three Brewer sequential families are omitted explicitly.
export const HEATMAP_PALETTE_OPTIONS = [
  { value: 'pubugn', label: 'PuBuGn · 紫蓝—青绿（去浅端）', shortLabel: 'PuBuGn', colors: sample(interpolatePuBuGn, 0.15) },
  { value: 'blues', label: 'Blues · 单色蓝（去浅端）', shortLabel: 'Blues', colors: sample(interpolateBlues, 0.15) },
  { value: 'viridis', label: 'Viridis · 紫—绿—黄', shortLabel: 'Viridis', colors: sample(interpolateViridis) },
  { value: 'cividis', label: 'Cividis · 蓝灰—金黄', shortLabel: 'Cividis', colors: sample(interpolateCividis) },
  { value: 'magma', label: 'Magma · 深紫—红—浅黄', shortLabel: 'Magma', colors: sample(interpolateMagma) },
  { value: 'ylorbr', label: 'YlOrBr · 黄—橙—棕（去浅端）', shortLabel: 'YlOrBr', colors: sample(interpolateYlOrBr, 0.15) },
];
export const ROW_Z_PALETTE_OPTIONS = [
  { value: 'rdbu', label: 'RdBu_r · 蓝—浅灰—红', shortLabel: 'RdBu_r', colors: sample(interpolateRdBu, 1, 0) },
  { value: 'brbg', label: 'BrBG · 棕—浅灰—青绿', shortLabel: 'BrBG', colors: sample(interpolateBrBG) },
  { value: 'puor', label: 'PuOr · 紫—浅灰—橙', shortLabel: 'PuOr', colors: sample(interpolatePuOr) },
  { value: 'prgn', label: 'PRGn · 紫—浅灰—绿', shortLabel: 'PRGn', colors: sample(interpolatePRGn) },
];
export const SPECIES_ABUNDANCE_PALETTE_OPTIONS = [
  { value: 'ylorrd', label: 'YlOrRd · 黄—橙—红', shortLabel: 'YlOrRd', colors: sample(interpolateYlOrRd) },
  ...HEATMAP_PALETTE_OPTIONS,
];
