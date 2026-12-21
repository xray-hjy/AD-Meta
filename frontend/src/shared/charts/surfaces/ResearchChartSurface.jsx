import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import EChart from '../echarts/CartesianEChart';
import ChartFacetSurface from '../facets/ChartFacetSurface';
import renderEChartPreview from '../echarts/renderEChartPreview';
import { CHART_NAVIGATION_GAP } from '../viewport/navigation/chartNavigationLayout';
import ZoomableChartViewport from '../viewport/ZoomableChartViewport';
import { useChartFrameActions, useChartFrameToolbarTarget } from '../frame/ChartFrameActionsContext';
import { applyChartExportSettings, exportEChart } from '../export/chartExport';
import useChartExport from '../export/useChartExport';
import './research-chart-surface.css';

const list = value => Array.isArray(value) ? value : [value];
const ids = datum => datum?.entityIds || (datum?.entityId ? [datum.entityId] : datum?.pathwayIds || (datum?.pathwayId ? [datum.pathwayId] : []));

function previewImage(option) {
  const sideScale = option.visualMap && option.visualMap.orient !== 'horizontal';
  return renderEChartPreview({ ...option, grid: { left: 32, right: sideScale ? 65 : 20, top: 24, bottom: 28 },
    visualMap: sideScale ? option.visualMap : option.visualMap && { ...option.visualMap, show: false },
    xAxis: list(option.xAxis).map(axis => ({ ...axis, name: '', axisLabel: { show: false } })),
    yAxis: list(option.yAxis).map(axis => ({ ...axis, name: '', axisLabel: { show: false } })) });
}

function CameraChart({ option, world, visible, plot, dimensions, chartRef, onEvents, brushing, legendSelected, label, adaptViewportOption }) {
  const rendered = useMemo(() => {
    const zoom = (axis, orientation) => {
      const from = orientation === 'x' ? visible.x / world.width : visible.y / world.height;
      const size = orientation === 'x' ? visible.width / world.width : visible.height / world.height;
      const flipped = orientation === 'y' ? !axis.inverse : Boolean(axis.inverse);
      return { type: 'inside', disabled: true, filterMode: 'none', ...(orientation === 'x' ? { xAxisIndex: 0 } : { yAxisIndex: 0 }),
        start: Math.max(0, (flipped ? 1 - from - size : from) * 100), end: Math.min(100, (flipped ? 1 - from : from + size) * 100) };
    };
    const scale = option.visualMap;
    const horizontal = scale?.orient === 'horizontal';
    const visualMap = scale && (horizontal
      ? { ...scale, left: Math.min(plot.left, Math.max(0, dimensions.width - 320)), right: undefined }
      : { ...scale, left: plot.left + plot.width + 24, right: undefined, top: plot.top + plot.height / 2 - 65 });
    const fitAxis = axis => {
      const labels = axis.axisLabel;
      const width = Math.max(40, plot.left - (labels?.margin ?? 8) - 12);
      return { ...axis, axisLabel: { hideOverlap: true, ...labels,
        ...(axis.type === 'category' && { width: Math.min(labels?.width ?? width, width), overflow: labels?.overflow ?? 'truncate' }) } };
    };
    const screenOption = { ...option, toolbox: { show: false }, grid: { left: plot.left, top: plot.top, width: plot.width, height: plot.height },
      yAxis: list(option.yAxis).map(fitAxis),
      xAxis: list(option.xAxis).map(axis => ({ ...axis,
        axisLabel: { hideOverlap: true, ...axis.axisLabel } })),
      title: list(option.title || []).map(title => ({ ...title, left: 12, top: 24,
        textStyle: { ...title.textStyle, width: dimensions.width - 40 },
        subtextStyle: { ...title.subtextStyle, width: dimensions.width - 40 } })),
      visualMap,
      legend: option.legend ? { ...option.legend, ...(horizontal && { top: 36 }), selected: legendSelected } : undefined,
      dataZoom: [zoom(list(option.xAxis)[0], 'x'), zoom(list(option.yAxis)[0], 'y')],
      brush: onEvents.brushselected ? { toolbox: [], brushMode: 'single', brushType: brushing ? 'rect' : false, xAxisIndex: 0, yAxisIndex: 0,
        throttleType: 'debounce', throttleDelay: 100, inBrush: { opacity: 1 }, outOfBrush: { opacity: .25 } } : undefined };
    return adaptViewportOption ? adaptViewportOption(screenOption, { world, visible, plot }) : screenOption;
  }, [option, world, visible, plot, dimensions.width, onEvents, brushing, legendSelected, adaptViewportOption]);
  return <EChart ref={chartRef} option={rendered} replaceMerge={['series']} showDataTable={false} opts={{ renderer: 'svg' }}
    ariaLabel={label} style={{ width: '100%', height: '100%' }} onEvents={onEvents} />;
}

function FacetChart({ exportSpec, getFacets, onExpandFacet, height: defaultHeight, chartRef, legendSelected, label, events }) {
  const host = useRef(null), [width, setWidth] = useState(720);
  const height = exportSpec.displayHeight?.(width) ?? defaultHeight;
  const chartInstance = useRef(null);
  useLayoutEffect(() => {
    const element = host.current;
    const measure = () => { if (element.clientWidth) setWidth(element.clientWidth); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const chart = chartInstance.current;
    if (chart && !chart.isDisposed()) chart.resize({ width, height });
  }, [width, height]);
  const option = useMemo(() => exportSpec.displayOption({ width, height }), [exportSpec, width, height]);
  const facets = useMemo(() => getFacets({ width, height }), [getFacets, width, height]);
  return <div ref={host} className="research-chart-facet-surface">
    <ChartFacetSurface facets={facets} width={width} style={{ width, overflowX: 'clip' }}
      onExpand={onExpandFacet && ((facet, trigger) => onExpandFacet(facet, trigger, legendSelected))}>
      <EChart ref={chartRef} option={{ ...option, toolbox: { show: false },
        legend: option.legend ? { ...option.legend, selected: legendSelected } : undefined }} notMerge
        showDataTable={false} opts={{ renderer: 'svg' }} ariaLabel={label} style={{ height }} onEvents={events}
        autoResize={false} onChartReady={chart => {
          chartInstance.current = chart;
          chart.resize({ width: chart.getDom().clientWidth, height: chart.getDom().clientHeight });
        }} />
    </ChartFacetSurface>
  </div>;
}

// The shared viewport controls the camera, minimap and joystick.
// ECharts receives the visible data window, so text and symbols stay unscaled.
export default function ResearchChartSurface({ option, world, resetKey, label, onSelect, onBrush, exportSpec, getFacets, onExpandFacet, height = 600,
  exportLabel = '导出通路图形', brushLabel = '框选通路', zoomInPlot = false, controlsTarget,
  minimumPlotWidth, viewportHeight = 'clamp(500px, 68vh, 760px)', initialNavigationOpen = true, adaptViewportOption, active = true }) {
  const facet = Boolean(getFacets);
  const ref = useRef(null), target = useChartFrameToolbarTarget();
  const onSelectRef = useRef(onSelect), onBrushRef = useRef(onBrush);
  useEffect(() => { onSelectRef.current = onSelect; onBrushRef.current = onBrush; }, [onSelect, onBrush]);
  const [brushing, setBrushing] = useState(false), [legendSelected, setLegendSelected] = useState({});
  const { status, exporting, runExport } = useChartExport();
  const exportMessage = { exporting: '正在导出…', success: '图像已导出', error: '导出失败，请重试' }[status];
  useEffect(() => {
    ref.current?.getEchartsInstance?.()?.dispatchAction({ type: 'takeGlobalCursor', key: 'brush', brushOption: { brushType: brushing ? 'rect' : false } });
  }, [brushing]);
  const preview = useMemo(() => facet ? '' : previewImage(option), [option, facet]);
  const grid = list(option.grid)[0];
  const rowLabels = list(option.yAxis)[0].axisLabel;
  const sideScale = option.visualMap && option.visualMap.orient !== 'horizontal';
  const stackedLegend = option.visualMap && !sideScale && option.legend;
  const right = sideScale ? 100 : 24;
  // Preserve dendrogram space and explicit full-name mode on narrow plots.
  const minLeft = rowLabels?.overflow === 'break' ? grid.left : (rowLabels?.margin ?? 8) + 78;
  const insets = { left: Number(grid.left) || 85, minLeft,
    top: option.title?.length ? 116 : (Number(grid.top) || 52) + (stackedLegend ? 32 : 0) };
  const minimumWidth = minimumPlotWidth
    ? insets.left + minimumPlotWidth + right + CHART_NAVIGATION_GAP
    : Math.max(option.visualMap ? 340 : 300, Math.min(insets.left, minLeft) + right + 218);
  const clear = () => {
    ref.current?.getEchartsInstance?.()?.dispatchAction({ type: 'brush', areas: [] });
    ref.current?.getEchartsInstance?.()?.dispatchAction({ type: 'takeGlobalCursor', key: 'brush', brushOption: { brushType: false } });
    setBrushing(false); onBrush?.([]);
  };
  const brushEnabled = Boolean(onBrush);
  const events = useMemo(() => ({
    click: event => { if (event.componentType === 'series') onSelectRef.current?.(event.data); },
    legendselectchanged: event => setLegendSelected(event.selected),
    ...(brushEnabled && !facet ? { brushselected: event => {
      const selected = event.batch?.[0]?.selected || [];
      onBrushRef.current?.([...new Set(selected.flatMap(series => series.dataIndex.flatMap(index => ids(option.series[series.seriesIndex]?.data[index]))))]);
    } } : {}),
  }), [option, brushEnabled, facet]);
  const actions = useMemo(() => [{ id: 'export', icon: 'export', label: exportLabel, supportsCustomSize: true,
    suggestedSize: exportSpec.suggestedSize || { width: 1600, height: Math.max(700, height) }, disabled: exporting,
    ...exportSpec.menu,
    onClick: (settings = {}) => runExport(() => {
      const width = settings.width || 1600, h = settings.height || Math.max(700, height);
      return exportEChart(ref, applyChartExportSettings({ fileName: exportSpec.fileName, rasterizeSvg: true,
        prepareOption: () => {
          const full = exportSpec.buildOption({ width, height: h });
          return { ...full, legend: full.legend ? { ...full.legend, selected: legendSelected } : undefined,
            tooltip: { show: false }, brush: undefined, dataZoom: undefined, backgroundColor: '#fff' };
        } }, { ...settings, width, height: h, format: settings.format || 'svg' }));
    }) }], [exportSpec, height, legendSelected, exporting, exportLabel, runExport]);
  useChartFrameActions(actions, active);
  const brushControls = onBrush && !facet && <div className="research-chart-brush-actions" role="group" aria-label="框选操作">
    <button type="button" className="analysis-button" aria-pressed={brushing} onClick={() => {
      const next = !brushing; setBrushing(next);
      ref.current?.getEchartsInstance?.()?.dispatchAction({ type: 'takeGlobalCursor', key: 'brush', brushOption: { brushType: next ? 'rect' : false } });
    }}>{brushLabel}</button>
    <button type="button" className="analysis-button" onClick={clear}>清除框选</button>
    {!controlsTarget && <span>框选定位下方完整结果；检验与全表校正保持同一口径。</span>}
  </div>;
  return <div className="research-chart-surface">
    {brushControls && (controlsTarget ? createPortal(brushControls, controlsTarget) : brushControls)}
    {exportMessage && <p className="research-chart-status" role="status">{exportMessage}</p>}
    {facet ? <FacetChart chartRef={ref} exportSpec={exportSpec} getFacets={getFacets} onExpandFacet={onExpandFacet}
      height={height} legendSelected={legendSelected} label={label} events={events} />
      : <ZoomableChartViewport world={world} resetKey={resetKey} preview={preview} insets={insets} toolbarTarget={controlsTarget ?? (zoomInPlot ? null : target)}
        viewportHeight={viewportHeight} initialNavigationOpen={initialNavigationOpen} extraRight={right}
        minimumViewportWidth={minimumWidth} minimumPlotWidth={minimumPlotWidth} navigationBottomInset={Math.max(grid.bottom || 95, list(option.xAxis)[0].axisLabel?.rotate ? 158 : 64)}
        extraBottom={55} interactionLocked={brushing} ariaLabel={label}>
        {viewport => <CameraChart {...viewport} option={option} world={world} chartRef={ref} onEvents={events}
          brushing={brushing} legendSelected={legendSelected} label={label} adaptViewportOption={adaptViewportOption} />}
      </ZoomableChartViewport>}
  </div>;
}
