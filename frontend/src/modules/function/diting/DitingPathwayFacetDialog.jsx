import { useCallback, useMemo, useRef, useState } from 'react';
import useAvailableViewport from '../../../shared/charts/viewport/useAvailableViewport';
import CartesianEChart from '../../../shared/charts/echarts/CartesianEChart';
import ChartFacetDialog from '../../../shared/charts/facets/ChartFacetDialog';
import ChartStyleToolbar from '../../../shared/charts/appearance/ChartStyleToolbar';
import { adNcGroupColors, EXTENDED_AD_NC_PALETTES, resolveAdNcPalette } from '../../../shared/charts/palettes/adNcPalettes';
import { PathwayChartTypeControl, PathwayGroupControl, PathwaySampleControl, PathwayTransformControl } from './DitingPathwayDisplayControls';
import { buildPathwayOption, PATHWAY_VIEWS } from './ditingPathwayOptions';

const FACET_VIEWS = PATHWAY_VIEWS.distribution.filter(([key]) => key !== 'ridge');

export default function DitingPathwayFacetDialog({ snapshot, defaultStyle, getStyleFields, onClose }) {
  const { item, samples, revision, trigger } = snapshot;
  const surface = useRef(null);
  const size = useAvailableViewport(surface, { minHeight: 400, maxHeight: 690, bottomMargin: 46 });
  const width = size.width || 820;
  const height = size.height || 580;
  const [view, setView] = useState(snapshot.view);
  const [group, setGroup] = useState(snapshot.group);
  const [transform, setTransform] = useState(snapshot.transform);
  const [highlighted, setHighlighted] = useState(snapshot.highlighted);
  const [style, setStyle] = useState(snapshot.style);
  const [legendSelected, setLegendSelected] = useState(snapshot.legendSelected);
  const visibleSamples = useMemo(() => samples.filter(sample => group === 'all' || sample.group === group), [samples, group]);
  const colors = useMemo(() => adNcGroupColors(resolveAdNcPalette(style.palette, EXTENDED_AD_NC_PALETTES)), [style.palette]);
  const buildOption = useCallback(({ size: { width, height } }) => {
    const built = buildPathwayOption({ view, items: [item], samples, style: { ...style, fullNames: true },
      colors, group, transform, highlighted, width, height });
    return { ...built, legend: { ...built.legend, selected: legendSelected } };
  }, [view, item, samples, style, colors, group, transform, highlighted, legendSelected]);
  const option = useMemo(() => {
    const built = buildOption({ size: { width, height } });
    return { ...built, title: built.title.map(title => ({ ...title, text: '', itemGap: 0 })) };
  }, [buildOption, width, height]);
  const events = useMemo(() => ({
    click: event => {
      if (event.componentType === 'series' && event.data?.sampleId) setHighlighted(event.data.sampleId);
    },
    legendselectchanged: event => setLegendSelected(event.selected),
  }), []);
  const exportConfig = useMemo(() => ({
    title: '导出放大通路图', format: 'svg', pixelRatio: 2, rasterizeSvg: true,
    minWidth: 1100, minHeight: 640,
    fileName: `diting-${item.id}-${view}-${transform}-${group}-${revision.slice(0, 8)}`,
    menu: { storageKey: 'admeta:chart:diting-facet-export-defaults:v1',
      minimumSize: { width: 720, height: 400 }, summary: '导出当前通路，使用浮窗中的图形类型、分组、丰度变换和样式。' },
    buildOption,
  }), [item.id, view, transform, group, revision, buildOption]);
  const controls = <div className="diting-display-options">
    <PathwayChartTypeControl views={FACET_VIEWS} value={view} onChange={setView} />
    <PathwayGroupControl value={group} onChange={value => {
      setGroup(value);
      setHighlighted('');
      setLegendSelected({});
    }} />
    <PathwayTransformControl value={transform} onChange={setTransform} />
    <PathwaySampleControl value={highlighted} samples={visibleSamples} onChange={setHighlighted} />
  </div>;
  return <ChartFacetDialog title={item.name} label={`${item.name} 通路大图`} closeLabel="关闭通路大图"
    trigger={trigger} onClose={onClose} controls={controls}
    styleControls={<ChartStyleToolbar fields={getStyleFields(view, style)} values={style}
      onChange={(key, value) => setStyle(current => ({ ...current, [key]: value }))}
      onReset={() => setStyle(defaultStyle)} />}>
    <div ref={surface}>
      <CartesianEChart option={option} onEvents={events} opts={{ renderer: 'svg' }} showDataTable={false}
        frameActions notMerge exportConfig={exportConfig} ariaLabel={`${item.name} 样本分布`} style={{ height }} />
    </div>
  </ChartFacetDialog>;
}
