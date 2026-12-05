import { createHeatmapColorScale } from '../../../shared/charts/heatmap/heatmapPresentation';
import { PRESENCE_BACKGROUND, PRESENCE_GEOMETRY, PRESENCE_STATES, presenceFill, presenceState, presenceZeroCenter } from '../../../shared/charts/heatmap/heatmapStateCells';

const mixWhite = (hex, ratio) => '#' + hex.slice(1).match(/../g).map(channel => Math.round(parseInt(channel, 16) * (1 - ratio) + 255 * ratio).toString(16).padStart(2, '0')).join('');
const definitions = [
  ['light-teal', '青绿', '#258575', '#7E3A78'], ['light-blue', '学术蓝', '#0072B2', '#9C420C'],
  ['light-orange', '赭橙', '#B85C28', '#173C78'], ['light-berry', '莓紫', '#9B4D79', '#17684F'],
  ['light-indigo', '靛紫', '#6556A3', '#805000'], ['light-gray', '灰度', '#4B5563', '#202020'],
  ['dark-navy', '墨蓝', '#354A68', '#AD4300'], ['dark-purple', '烟紫', '#584965', '#007449'],
  ['dark-brick', '陶砖红', '#794C48', '#005CA8'], ['dark-bronze', '古铜', '#695537', '#7927A8'],
  ['dark-steel', '钢蓝灰', '#495962', '#AA2157'], ['dark-graphite', '石墨', '#424349', '#936100'],
];
export const PRESENCE_PALETTES = definitions.map(([value, name, theme, stripe]) => {
  const light = value.startsWith('light');
  const family = light ? '浅色系' : '深色系';
  const hit = light ? mixWhite(theme, .88) : theme;
  const zeroStroke = mixWhite(theme, .18);
  const grid = light ? '#bac4d1' : mixWhite(theme, .24);
  const swatches = [
    { background: hit },
    { background: PRESENCE_BACKGROUND.zero, boxShadow: `inset 0 0 0 3px ${zeroStroke}` },
    { background: `repeating-linear-gradient(135deg, ${stripe} 0 2.8px, transparent 2.8px 9.5px), ${PRESENCE_BACKGROUND.missing}` },
  ];
  return { value, label: `${family} · ${name}`, shortLabel: name, family, theme, stripe, hit, zeroStroke, grid,
    hitLabelColor: light ? '#334155' : '#fff',
    colors: [hit, PRESENCE_BACKGROUND.zero, PRESENCE_BACKGROUND.missing],
    states: PRESENCE_STATES.map((raw, index) => ({ label: presenceState(raw), style: swatches[index] })),
  };
});
export const presencePalette = style => PRESENCE_PALETTES.find(p => p.value === style?.presencePalette) || PRESENCE_PALETTES[0];

export function functionalMatrixPreview(data, style, continuousColors) {
  const transposed = Boolean(style.transposed), binary = data.valueKind === 'presence', preset = presencePalette(style);
  const rows = transposed ? data.features.length : data.mags.length, columns = transposed ? data.mags.length : data.features.length;
  const rowStep = Math.max(1, Math.ceil(rows / 100)), columnStep = Math.max(1, Math.ceil(columns / 100));
  const cells = [], g = PRESENCE_GEOMETRY, scale = Math.min(12 / g.width, 8 / g.height);
  const countColor = binary ? null : createHeatmapColorScale({ colors: continuousColors, min: 0,
    max: data.values.reduce((max, row) => row.reduce((value, raw) => raw == null ? value : Math.max(value, Math.log1p(raw)), max), 1) });
  const pattern = `<defs><pattern id="missing" patternUnits="userSpaceOnUse" width="${g.stripeStep * scale}" height="${g.stripeStep * scale}"><path d="M-1 1L1 -1 M0 ${g.stripeStep * scale}L${g.stripeStep * scale} 0" stroke="${preset.stripe}" stroke-width="${g.stripeWidth * scale}"/></pattern></defs>`;
  for (let y = 0; y < rows; y += rowStep) for (let x = 0; x < columns; x += columnStep) {
    const raw = transposed ? data.values[x][y] : data.values[y][x];
    const width = Math.min(columnStep, columns - x) * 12, height = Math.min(rowStep, rows - y) * 8;
    const fill = binary ? presenceFill(raw, preset) : raw == null ? '#a2aab5' : countColor(Math.log1p(raw));
    cells.push(`<rect x="${x * 12}" y="${y * 8}" width="${width}" height="${height}" fill="${fill}"/>`);
    if (binary && raw == null) cells.push(`<rect x="${x * 12}" y="${y * 8}" width="${width}" height="${height}" fill="url(#missing)"/>`);
    if (binary && raw === 0) {
      const center = presenceZeroCenter({ x: x * 12, y: y * 8, width, height });
      cells.push(`<rect x="${center.x}" y="${center.y}" width="${center.width}" height="${center.height}" fill="${PRESENCE_BACKGROUND.zero}"/>`);
    }
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(1, columns) * 12} ${Math.max(1, rows) * 8}" preserveAspectRatio="none">${pattern}${cells.join('')}</svg>`)}`;
}
