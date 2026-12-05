import { GROUP_COLORS } from './groupPalette';
import { researchPaletteOptions } from './researchPalettes';

const researchPairs = researchPaletteOptions('pathway');
const researchById = new Map(researchPairs.map(option => [option.value, option]));

function researchPair(value, label) {
  const { colors: [nc, ad], source } = researchById.get(value);
  return { value, label, colors: [ad, nc], source };
}

export const DEFAULT_AD_NC_PALETTE = 'red-green';

export const AD_NC_PALETTES = [
  { value: DEFAULT_AD_NC_PALETTE, label: '红 / 绿', colors: [GROUP_COLORS.AD, GROUP_COLORS.NC] },
  researchPair('okabe-ito', '橙红 / 蓝'),
  researchPair('tol-high-contrast', '金黄 / 深蓝'),
  researchPair('tol-muted', '青绿 / 靛紫'),
  researchPair('jco', '玫瑰红 / 蓝'),
  researchPair('jama', '琥珀 / 墨青'),
  { value: 'plum-green', label: '紫红 / 深绿', colors: ['#aa3377', '#228833'] },
  { value: 'slate-rose', label: '石板灰 / 胭脂粉', colors: ['#475569', '#db5193'] },
];

// Retain previously offered research pairs in views that already supported them.
export const EXTENDED_AD_NC_PALETTES = [
  ...AD_NC_PALETTES,
  ...researchPairs.filter(pair => !AD_NC_PALETTES.some(option => option.value === pair.value))
    .map(({ value, pairLabel, name }) => researchPair(value, `${pairLabel.split(' / ').reverse().join(' / ')} · ${name}`)),
];

export const AD_NC_PALETTE_FIELD = {
  key: 'palette', label: '配色', type: 'palette', discrete: true, options: AD_NC_PALETTES,
  description: '色块从左到右对应 AD、NC。',
};

export function resolveAdNcPalette(value, options = AD_NC_PALETTES) {
  const legacy = { accessible: 'okabe-ito', classic: 'npg', muted: 'tol-muted' };
  return options.find(option => option.value === (Object.hasOwn(legacy, value) ? legacy[value] : value)) || options[0];
}

export function adNcGroupColors(palette) {
  const [AD, NC] = palette.colors;
  return { AD, NC };
}

export function isAdNcGroup(series) {
  return ['AD', 'NC'].includes(series.group || series.key);
}

export function applyAdNcPalette(series, palette) {
  const colors = adNcGroupColors(palette);
  return series.map(group => isAdNcGroup(group) ? { ...group, color: colors[group.group || group.key] } : group);
}

export function adNcPaletteControl(preferences, palette) {
  return { field: AD_NC_PALETTE_FIELD, value: palette.value, onChange: preferences.update, onReset: preferences.reset };
}
