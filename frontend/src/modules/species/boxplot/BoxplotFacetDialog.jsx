import { useMemo, useRef, useState } from 'react';
import useAvailableViewport from '../../../shared/charts/viewport/useAvailableViewport';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import CartesianEChart from '../../../shared/charts/echarts/CartesianEChart';
import ChartFacetDialog from '../../../shared/charts/facets/ChartFacetDialog';
import { applyAdNcPalette, resolveAdNcPalette } from '../../../shared/charts/palettes/adNcPalettes';
import { boxplotRanges, buildBoxplotView, facetHeight } from './boxplotView';

const RANGE_MODES = [
  ['facet', '沿用分面纵轴'],
  ['full', '完整范围'],
  ['focus', '主体分布放大'],
];

export default function BoxplotFacetDialog({ snapshot, onClose }) {
  const { item, model, transforms, styleConfig, style, paletteControl, trigger } = snapshot;
  const surface = useRef(null);
  const size = useAvailableViewport(surface, { minHeight: 400, maxHeight: 690, bottomMargin: 46 });
  const [transformKey, setTransformKey] = useState(model.activeTransform.key);
  const [rangeMode, setRangeMode] = useState('facet');
  const [paletteValue, setPaletteValue] = useState(paletteControl?.value);
  const [values, setValues] = useState(style);
  const name = item.shortName || item.fullName;
  const activeTransform = transforms.find(entry => entry.key === transformKey);
  const palette = paletteControl && resolveAdNcPalette(paletteValue, paletteControl.field.options);
  const series = useMemo(() => palette ? applyAdNcPalette(model.series, palette) : model.series, [model.series, palette]);
  const localStyleConfig = useMemo(() => ({
    ...styleConfig,
    paletteControl: paletteControl && { field: paletteControl.field, value: palette.value,
      onChange: (_key, value) => setPaletteValue(value), onReset: () => setPaletteValue(paletteControl.field.options[0].value) },
  }), [styleConfig, paletteControl, palette]);
  const inherited = rangeMode === 'facet';
  const focus = inherited ? model.focus : rangeMode === 'focus';
  const range = useMemo(() => {
    if (inherited && model.axisMode === 'shared') {
      return boxplotRanges(model.available, model.series, transformKey, 'shared', focus)[model.available.indexOf(item)];
    }
    return boxplotRanges([item], model.series, transformKey, 'independent', focus)[0];
  }, [inherited, model.available, model.axisMode, model.series, item, transformKey, focus]);
  const rangeLabel = inherited && model.axisMode === 'shared'
    ? `沿用分面纵轴 · ${focus ? '主体分布放大' : '完整范围'}`
    : focus ? '主体分布放大' : '完整范围';
  const buildOption = useMemo(() => ({ size: { width, height }, preview = false }) => buildBoxplotView({
    available: [item], series, activeTransform, groupCounts: model.groupCounts, unitNote: model.unitNote, width, focus,
    singleFacet: { height, range, rangeLabel, name, preview },
  }), [item, series, activeTransform, model.groupCounts, model.unitNote, focus, range, rangeLabel, name]);
  const width = size.width || 820;
  const height = size.height || 580;
  const option = useMemo(() => buildOption({ size: { width, height }, preview: true }), [buildOption, width, height]);
  const exportConfig = useMemo(() => ({
    title: '导出放大箱线图', format: 'svg', pixelRatio: 2, minWidth: 1100, minHeight: 640,
    fileName: `${name.replace(/[<>:"/\\|?*]/g, '-')}-boxplot-${transformKey}-${rangeMode}`,
    menu: { storageKey: 'admeta:chart:boxplot-facet-export-defaults:v1',
      minimumSize: { width: 720, height: facetHeight(1, 1) },
      summary: '导出当前物种的箱线图，使用浮窗中的尺度、纵轴和样式。' },
    buildOption,
  }), [name, transformKey, rangeMode, buildOption]);

  const controls = <div className="boxplot-view-controls">
    <SegmentedControl role="group" aria-label="数值变换">
      {transforms.map(transform => <button key={transform.key} type="button" className="chart-chip"
        aria-pressed={transformKey === transform.key} onClick={() => setTransformKey(transform.key)}>{transform.label}</button>)}
    </SegmentedControl>
    <label>视野 <StyledSelect aria-label="放大箱线图视野" value={rangeMode} onChange={event => setRangeMode(event.target.value)}>
      {RANGE_MODES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </StyledSelect></label>
  </div>;

  return <ChartFacetDialog title={name} label={`${name} 箱线图大图`} closeLabel="关闭箱线图大图"
    trigger={trigger} onClose={onClose} controls={controls}>
    <div ref={surface}>
      <CartesianEChart option={option} boxStyleConfig={localStyleConfig}
        stylePreferences={{ values, update: (key, value) => setValues(current => ({ ...current, [key]: value })),
          reset: () => setValues({}) }}
        showDataTable={false} frameActions notMerge exportConfig={exportConfig}
        ariaLabel={`${name} 箱线图，${activeTransform.label}，${rangeLabel}`}
        style={{ height }} />
    </div>
  </ChartFacetDialog>;
}
