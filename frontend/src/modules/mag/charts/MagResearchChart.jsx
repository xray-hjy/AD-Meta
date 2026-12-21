import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useEChartContainerResize from '../../../shared/charts/echarts/useEChartContainerResize';
import ChartViewport from '../../../shared/charts/viewport/ChartViewport';
import CartesianEChart from '../../../shared/charts/echarts/CartesianEChart';
import ChartStyleToolbar from '../../../shared/charts/appearance/ChartStyleToolbar';
import useChartStylePreferences from '../../../shared/charts/appearance/useChartStylePreferences';
import { useChartFrameToolbarTarget } from '../../../shared/charts/frame/ChartFrameActionsContext';
import { DEFAULT_RESEARCH_STYLE, decorateResearchOption, researchFields } from './magResearchStyle';
import { resolveResearchPalette } from '../../../shared/charts/palettes/researchPalettes';
import { MagChartInteractionTools } from './MagToolbar';
const EMPTY_SELECTION = [];

export default function MagResearchChart({ kind, buildOption, data, exportConfig, onSelect, onBrush, selected = EMPTY_SELECTION, height = 480 }) {
  const preferences = useChartStylePreferences(`mag-research-${kind}`);
  const values = { ...DEFAULT_RESEARCH_STYLE, ...(kind === 'taxonomy' ? { labels: true, palette: 'brewer-paired' } : {}), ...preferences.values };
  values.palette = resolveResearchPalette(kind, values).value;
  const ref = useRef(null);
  const resize = useEChartContainerResize();
  const target = useChartFrameToolbarTarget();
  const [interaction, setInteraction] = useState(null);
  const [annotation, setAnnotation] = useState(null);
  const [brushing, setBrushing] = useState(false);
  const option = useMemo(() => {
    const styled = decorateResearchOption(buildOption(data, preferences.values), kind,
      { ...(kind === 'taxonomy' ? { labels: true } : {}), ...preferences.values }, [...selected, ...(annotation?.source === data ? annotation.ids : [])]);
    const current = interaction?.source === data ? interaction : null;
    return { ...styled, toolbox: { show: false }, ...(styled.legend ? { legend: { ...styled.legend, selected: current?.legend || Object.fromEntries(styled.series.map(series => [series.name, true])) } } : {}),
      ...(kind === 'taxonomy' ? {} : { dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: 'alt',
        start: current?.start ?? 0, end: current?.end ?? 100 }],
        brush: { toolbox: [], brushMode: 'single', xAxisIndex: 0, yAxisIndex: 0, brushType: 'rect', throttleType: 'debounce', throttleDelay: 80,
          inBrush: { opacity: 1 }, outOfBrush: { opacity: 0.25 } } }) };
  }, [buildOption, data, kind, preferences.values, selected, interaction, annotation]);
  const instance = () => ref.current?.getEchartsInstance?.();
  const clear = () => { instance()?.dispatchAction({ type: 'brush', areas: [] }); instance()?.dispatchAction({ type: 'takeGlobalCursor', key: 'brush', brushOption: { brushType: false } }); setBrushing(false); onBrush?.([]); };
  const tools = <div className="mag-chart-tools">
    <ChartStyleToolbar label="图形样式" fields={researchFields(kind, values)} values={values}
      onChange={preferences.update} onReset={() => { preferences.reset(); setInteraction(null); setAnnotation(null); clear(); }} />
    {kind !== 'taxonomy' && <MagChartInteractionTools brushing={brushing} onClear={clear} onRestore={() => setInteraction(null)}
      onBrushToggle={onBrush ? () => {
        const next = !brushing;
        setBrushing(next);
        instance()?.dispatchAction({ type: 'takeGlobalCursor', key: 'brush', brushOption: { brushType: next ? 'rect' : false } });
      } : undefined} />}
  </div>;
  return <section className="mag-research-chart">
    {target ? createPortal(tools, target) : tools}
    <ChartViewport variant="natural" minWidth={kind === 'taxonomy' ? 268 : 360} minHeight={height} ariaLabel="MAG 研究图表，可横向滚动">
      <CartesianEChart {...resize} ref={ref} option={option} opts={{ renderer: 'svg' }} replaceMerge={['series']} frameActions showDataTable={false}
        exportConfig={{ ...exportConfig, prepareOption: exported => ({ ...exported, brush: undefined, dataZoom: undefined, tooltip: { show: false } }) }} style={{ height }} ariaLabel={`MAG ${kind} 研究图表`}
        onEvents={{ click: p => { const id = p.data?.magId || p.data?.details?.magId || p.name; if (p.componentType && p.componentType !== 'series') return;
            setAnnotation({ source: data, ids: [id] }); onSelect?.(id); },
          legendselectchanged: event => setInteraction(current => ({ ...(current?.source === data ? current : {}), source: data, legend: event.selected })),
          datazoom: () => { const zoom = instance()?.getOption().dataZoom?.[0]; if (zoom) setInteraction(current => ({ ...(current?.source === data ? current : {}), source: data, start: zoom.start, end: zoom.end })); },
          brushselected: event => {
            const selection = event.batch?.[0]?.selected || [];
            const ids = selection.flatMap(s => s.dataIndex.map(index => option.series[s.seriesIndex]?.data[index]?.magId || option.series[s.seriesIndex]?.data[index]?.details?.magId)).filter(Boolean);
            onBrush?.(ids);
          } }} />
    </ChartViewport>
  </section>;
}
