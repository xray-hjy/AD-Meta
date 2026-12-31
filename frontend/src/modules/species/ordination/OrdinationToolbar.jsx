import ChartStyleToolbar from '../../../shared/charts/appearance/ChartStyleToolbar';
import { AD_NC_PALETTE_FIELD, DEFAULT_AD_NC_PALETTE } from '../../../shared/charts/palettes/adNcPalettes';

export const DEFAULT_ORDINATION_STYLE = {
  showEllipses: true, pointSize: 8, opacity: 0.86, shape: 'circle', showGrid: true,
  showLegend: true, showLabels: false, palette: DEFAULT_AD_NC_PALETTE, ellipseLine: 'dashed',
  title: '', fontSize: 12, legendPosition: 'top',
};

const selectField = (key, label, options, more = true) => ({
  key, label, more, options: options.map(([value, text]) => ({ value, label: text })),
});

const STYLE_FIELDS = [
  { key: 'showEllipses', label: '95% 分布椭圆', type: 'switch', description: '显示组内样本分布椭圆' },
  AD_NC_PALETTE_FIELD,
  { key: 'pointSize', label: '点大小', type: 'range', min: 3, max: 20, showValue: true, more: true },
  { key: 'showGrid', label: '网格', type: 'switch', more: true },
  { key: 'showLegend', label: '图例', type: 'switch', more: true },
  { key: 'showLabels', label: '样本标签（自动避让）', type: 'switch', more: true },
  { key: 'opacity', label: '点透明度', type: 'range', min: 0.1, max: 1, step: 0.01, more: true },
  selectField('shape', '点形状', [['circle', '圆形'], ['rect', '方形'], ['triangle', '三角形'], ['diamond', '菱形']]),
  selectField('ellipseLine', '椭圆线型', [['dashed', '虚线'], ['solid', '实线'], ['dotted', '点线']]),
  selectField('legendPosition', '图例位置', [['top', '上方'], ['bottom', '下方']]),
  { key: 'fontSize', label: '坐标标题字号', type: 'range', min: 9, max: 20, more: true },
  { key: 'title', label: '图标题', type: 'text', more: true },
];

export default function OrdinationToolbar({
  method, axisViews, axisView, onAxisChange, style, onStyleChange, onStyleReset, ellipseAvailable,
}) {
  const fields = ellipseAvailable ? STYLE_FIELDS : STYLE_FIELDS.filter(field => !['showEllipses', 'ellipseLine'].includes(field.key));
  const prefix = method === 'PCA' ? 'PC' : 'Axis';
  const axisField = axisViews?.length > 1 ? selectField('axisView', '坐标轴组合',
    axisViews.map(({ axes }) => [axes.join(','), `${prefix} ${axes.join(' / ')}`]), false) : null;
  return (
    <div className="ordination-chart-style chart-frame__style-slot">
      <ChartStyleToolbar fields={axisField ? [axisField, ...fields] : fields} values={{ ...style, axisView }}
        onChange={(key, value) => key === 'axisView' ? onAxisChange(value) : onStyleChange(key, value)} onReset={onStyleReset} />
    </div>
  );
}
