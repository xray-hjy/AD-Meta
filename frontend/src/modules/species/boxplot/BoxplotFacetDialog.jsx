import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import CartesianEChart from '../../../shared/charts/echarts/CartesianEChart';
import useEChartContainerResize from '../../../shared/charts/echarts/useEChartContainerResize';
import ChartFacetDialog from '../../../shared/charts/facets/ChartFacetDialog';
import { applyAdNcPalette, resolveAdNcPalette } from '../../../shared/charts/palettes/adNcPalettes';
import { boxplotRanges, buildBoxplotView, facetHeight, formatAbundance } from './boxplotView';
import './boxplot-view.css';

const RANGE_MODES = [
  ['facet', '沿用分面纵轴'],
  ['full', '完整范围'],
  ['focus', '主体分布放大'],
];

// A centered dialog moves up as its chart grows. Measure only the space taken
// by its header and tools, independently of its position in the viewport.
function useDialogPlotSize(surface) {
  const [size, setSize] = useState({ width: 820, height: 580 });
  useLayoutEffect(() => {
    const host = surface.current;
    const content = host.closest('.chart-facet-dialog__content');
    const measure = () => {
      const width = host.clientWidth;
      if (!width) return;
      const inset = host.getBoundingClientRect().top - content.getBoundingClientRect().top + content.scrollTop;
      const limit = Number.parseFloat(getComputedStyle(content).maxHeight) || window.innerHeight - 32;
      const height = Math.max(284, Math.min(620, Math.floor(limit - inset - content.clientTop)));
      setSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    resize?.observe(content);
    resize?.observe(host);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      resize?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [surface]);
  return size;
}

export default function BoxplotFacetDialog({ snapshot, onClose, standalone = false }) {
  const { item, model, transforms, styleConfig, style, paletteControl, trigger } = snapshot;
  const surface = useRef(null);
  const { width, height } = useDialogPlotSize(surface);
  const resize = useEChartContainerResize();
  const [transformKey, setTransformKey] = useState(model.activeTransform.key);
  const [rangeMode, setRangeMode] = useState(standalone ? 'full' : 'facet');
  const [paletteValue, setPaletteValue] = useState(paletteControl?.value);
  const [values, setValues] = useState(style);
  const name = item.shortName || item.fullName;
  const activeTransform = transforms.find(entry => entry.key === transformKey);
  const palette = paletteControl && resolveAdNcPalette(paletteValue, paletteControl.field.options);
  const series = useMemo(() => palette ? applyAdNcPalette(model.series, palette) : model.series, [model.series, palette]);
  const localStyleConfig = useMemo(() => ({
    key: 'species-boxplot', pointLabel: '离群点', formatValue: formatAbundance,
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
    available: [item], series, activeTransform, featureLabel: model.featureLabel, groupCounts: model.groupCounts, unitNote: model.unitNote, width, focus,
    singleFacet: { height, range, rangeLabel, name, preview },
  }), [item, series, activeTransform, model.featureLabel, model.groupCounts, model.unitNote, focus, range, rangeLabel, name]);
  const option = useMemo(() => buildOption({ size: { width, height }, preview: true }), [buildOption, width, height]);
  const exportConfig = useMemo(() => ({
    title: '导出放大箱线图', format: 'svg', pixelRatio: 2, minWidth: 1100, minHeight: 640,
    fileName: `${name.replace(/[<>:"/\\|?*]/g, '-')}-boxplot-${transformKey}-${rangeMode}`,
    menu: { storageKey: 'admeta:chart:boxplot-facet-export-defaults:v1',
      minimumSize: { width: 720, height: facetHeight(1, 1) },
      summary: '按浮窗中的尺度、纵轴和样式导出当前箱线图。' },
    buildOption,
  }), [name, transformKey, rangeMode, buildOption]);

  const controls = <div className="boxplot-view-controls boxplot-dialog-controls">
    <SegmentedControl compact className="boxplot-chart__transforms" role="group" aria-label="数值变换">
      {transforms.map(transform => <button key={transform.key} type="button" className="chart-chip"
        aria-pressed={transformKey === transform.key} onClick={() => setTransformKey(transform.key)}>{transform.label}</button>)}
    </SegmentedControl>
    <label>视野 <StyledSelect aria-label="放大箱线图视野" value={rangeMode} onChange={event => setRangeMode(event.target.value)}>
      {RANGE_MODES.filter(([value]) => !standalone || value !== 'facet').map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </StyledSelect></label>
  </div>;

  return <ChartFacetDialog title={name} subtitle={snapshot.subtitle} label={`${name} 箱线图大图`} closeLabel="关闭箱线图大图"
    trigger={trigger} onClose={onClose} styleControls={controls}>
    <div ref={surface}>
      <CartesianEChart {...resize} option={option} boxStyleConfig={localStyleConfig}
        stylePreferences={{ values, update: (key, value) => setValues(current => ({ ...current, [key]: value })),
          reset: () => setValues({}) }}
        showDataTable={false} frameActions notMerge exportConfig={exportConfig}
        ariaLabel={`${name} 箱线图，${activeTransform.label}，${rangeLabel}`}
        style={{ height }} />
    </div>
  </ChartFacetDialog>;
}
