import { AD_NC_PALETTES } from '../../shared/charts/palettes/adNcPalettes';
import { jointHeatmapPalettes } from './jointHeatmapStyle';
import { PCA_SYMBOL_LABELS } from './jointOrdinationPlot';

export const JOINT_DOT_DEFAULTS = {
  palette: 'auto', stems: true, stemPaint: { mode: 'sign', color: '#a1adbd' }, stemWidth: 1, stemOpacity: 45,
  pointSize: 85, pointOpacity: 100, sizeByDetection: true, rowSpacing: 'standard', labelInterval: 'auto', rowGuides: 'none',
  rowGuideColor: '#a5b3c5', backgroundPaint: { mode: 'paper', color: '#f8f7f2' }, gridLines: true,
  negativeSymbol: 'diamond', positiveSymbol: 'circle',
};

const BACKGROUNDS = { paper: '#ffffff', neutral: '#f6f7f9', transparent: 'transparent' };
export const JOINT_CHART_BACKGROUND_FIELD = { key: 'backgroundPaint', label: '背景', type: 'color', options: [
  { value: 'paper', label: '纯白', color: BACKGROUNDS.paper }, { value: 'neutral', label: '浅灰', color: BACKGROUNDS.neutral },
  { value: 'transparent', label: '透明', color: BACKGROUNDS.transparent },
] };
export const JOINT_DOT_SIGN_GROUPS = [{ id: 'negative', label: '负值', field: 'negativeSymbol' }, { id: 'positive', label: '正值', field: 'positiveSymbol' }];

export function resolveJointDotStyle(preferences) {
  const defaults = JOINT_DOT_DEFAULTS;
  return { ...defaults, ...preferences,
    rowGuides: preferences.rowGuides ?? (preferences.bandedRows === true ? 'bands' : defaults.rowGuides),
    stemPaint: preferences.stemPaint ?? { mode: preferences.stemMode ?? defaults.stemPaint.mode, color: preferences.stemColor ?? defaults.stemPaint.color },
    backgroundPaint: preferences.backgroundPaint ?? { mode: preferences.background ?? defaults.backgroundPaint.mode, color: preferences.backgroundColor ?? defaults.backgroundPaint.color },
    negativeSymbol: Object.hasOwn(PCA_SYMBOL_LABELS, preferences.negativeSymbol) ? preferences.negativeSymbol : defaults.negativeSymbol,
    positiveSymbol: Object.hasOwn(PCA_SYMBOL_LABELS, preferences.positiveSymbol) ? preferences.positiveSymbol : defaults.positiveSymbol,
  };
}

export function jointDotBackground(style) {
  const { mode, color } = style.backgroundPaint;
  return mode === 'custom' ? color : BACKGROUNDS[mode] ?? BACKGROUNDS.paper;
}

const SIGN_PALETTES = AD_NC_PALETTES.map(option => ({
  ...option, label: option.label.split(' / ').reverse().join(' / '), colors: [...option.colors].reverse(),
}));

export function jointDotPalettes(colorBlindFriendly) {
  const { colors } = jointHeatmapPalettes(colorBlindFriendly)[0];
  return [{ value: 'auto', label: '跟随全局色盲设置', shortLabel: '跟随全局', colors: [colors[2], colors.at(-3)] }, ...SIGN_PALETTES];
}

export function jointDotFields(palettes, style) {
  return [
    { key: 'palette', label: '配色', type: 'palette', discrete: true, options: palettes,
      description: '预览从左到右对应当前指标的负值、正值。' },
    { key: 'stems', label: '棒棒糖', type: 'switch', description: '从零线到相关点绘制棒线' },
    { key: 'stemPaint', label: '棒线颜色', type: 'color', disabled: !style.stems, options: [
      { value: 'neutral', label: '灰蓝', color: JOINT_DOT_DEFAULTS.stemPaint.color }, { value: 'sign', label: '跟随点色' },
    ] },
    JOINT_CHART_BACKGROUND_FIELD,
    { key: 'rowGuides', label: '行底纹', more: true, options: [
      { value: 'none', label: '无' }, { value: 'rules', label: '细分隔线' }, { value: 'bands', label: '交替底色' },
    ] },
    ...(style.rowGuides === 'none' ? [] : [{ key: 'rowGuideColor', label: '行底纹颜色', type: 'color', more: true }]),
    { key: 'rowSpacing', label: '行间距', more: true, options: [
      { value: 'standard', label: '标准' }, { value: 'compact', label: '紧凑' }, { value: 'dense', label: '密集（单行标签）' },
    ] },
    { key: 'labelInterval', label: '标签间隔', more: true, options: [
      { value: 'auto', label: '自动避让' }, { value: '1', label: '每行' }, { value: '2', label: '每 2 行' },
      { value: '5', label: '每 5 行' }, { value: '10', label: '每 10 行' },
    ] },
    { key: 'stemWidth', label: '棒线宽度', type: 'range', min: 0.5, max: 4, step: 0.5, showValue: true, disabled: !style.stems, more: true },
    { key: 'stemOpacity', label: '棒线不透明度（%）', type: 'range', min: 10, max: 100, step: 5, showValue: true, disabled: !style.stems, more: true },
    { key: 'pointSize', label: '点大小（%）', type: 'range', min: 60, max: 135, step: 5, showValue: true, more: true },
    { key: 'pointOpacity', label: '点不透明度（%）', type: 'range', min: 30, max: 100, step: 5, showValue: true, more: true },
    { key: 'sizeByDetection', label: '按共同检出缩放点', type: 'switch', more: true },
    { key: 'gridLines', label: '竖向网格线', type: 'switch', more: true },
  ];
}
