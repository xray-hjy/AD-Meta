import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ChartViewport from '../viewport/ChartViewport';
import ChartViewportControls from '../viewport/ChartViewportControls';
import useEChartContainerResize from './useEChartContainerResize';
import renderEChartPreview from './renderEChartPreview';
import './echart-data-zoom-viewport.css';

const WORLD = { width: 100, height: 100 };
const FULL_RANGE = { start: 0, end: 100, plotWidth: 1 };
const EMPTY_SELECTION = {};
const INSIDE_ZOOM_ID = 'chart-navigation-inside-zoom';

function createPreview(option, selected) {
  return renderEChartPreview({
    ...option,
    aria: { enabled: false, decal: { show: false } },
    legend: { ...option.legend, selected: { ...option.legend?.selected, ...selected }, show: false },
    ...(option.visualMap && { visualMap: { ...option.visualMap, show: false } }),
    grid: { top: 0, left: 0, right: 0, bottom: 0, outerBoundsMode: 'none' },
    xAxis: { ...option.xAxis, show: false },
    yAxis: { ...option.yAxis, show: false },
    series: option.series.map(series => ({
      ...series,
      ...(series.type === 'bar' && series.stack ? { barCategoryGap: 0 } : {}),
      ...(series.type === 'heatmap' ? { itemStyle: { ...series.itemStyle, borderWidth: 0 } } : {}),
      label: { show: false },
    })),
  });
}

// Building an SVG for thousands of cells is expensive. Paint the opening
// animation first and keep the same preview across pan, zoom and re-opening.
function useZoomPreview(option, selected, open) {
  const [snapshot, setSnapshot] = useState(null);
  const current = snapshot?.option === option && snapshot.selected === selected;
  useEffect(() => {
    if (!open || current) return;
    const render = () => setSnapshot({ option, selected, url: createPreview(option, selected) });
    if (window.requestIdleCallback) {
      const task = window.requestIdleCallback(render, { timeout: 240 });
      return () => window.cancelIdleCallback(task);
    }
    const timer = setTimeout(render, 32);
    return () => clearTimeout(timer);
  }, [current, open, option, selected]);
  return current ? snapshot.url : null;
}

// The chart owns its horizontal range. The shared dock reads and moves that range
// through ECharts dataZoom, the same source of truth as the on-chart slider.
export default function EChartDataZoomViewport({ chart: Chart, option, showNavigation = true,
  showZoomToolbar = true, toolbarTarget, nativeColumnWidth = 18,
  initialNavigationOpen = false, navigationAxis = 'x', formatRange, onLayout, chartProps, ...viewportProps }) {
  const chartRef = useRef(null);
  const resize = useEChartContainerResize();
  const containerRef = useRef(null);
  const rangeRef = useRef(FULL_RANGE);
  const [open, setOpen] = useState(initialNavigationOpen);
  const [containerWidth, setContainerWidth] = useState(0);
  const [range, setRange] = useState(FULL_RANGE);
  const [selected, setSelected] = useState(EMPTY_SELECTION);
  const trackRange = (showNavigation || showZoomToolbar) && Boolean(option.dataZoom?.length);
  const navigationEnabled = trackRange && showNavigation;
  useLayoutEffect(() => {
    if (!navigationEnabled) return;
    const container = containerRef.current;
    const measure = () => setContainerWidth(container.clientWidth);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(container);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [navigationEnabled]);

  const minimumCanvasWidth = Number.parseFloat(viewportProps.minWidth) || 0;
  const canvasWidth = Math.max(minimumCanvasWidth, containerWidth);
  const columns = Math.max(1, option.xAxis.data?.length || 0);
  const columnWidth = Math.max(1, nativeColumnWidth);
  const insideZoom = navigationEnabled ? option.dataZoom.find(entry => entry.type === 'inside') : null;
  const insideZoomId = insideZoom?.id || INSIDE_ZOOM_ID;
  const displayOption = useMemo(() => insideZoom ? {
    ...option,
    dataZoom: option.dataZoom.map(entry => entry === insideZoom ? {
      ...entry, id: insideZoomId, zoomOnMouseWheel: false, moveOnMouseMove: false, moveOnMouseWheel: false,
    } : entry),
  } : option, [option, insideZoom, insideZoomId]);

  const syncLayout = useCallback(chart => {
    // ECharts can emit finished during its synchronous layout.
    queueMicrotask(() => {
      if (chart.isDisposed()) return;
      let current = chart.getOption();
      if (!current) return;
      const canvasWidth = chart.getDom().clientWidth;
      if (canvasWidth && chart.getWidth() !== canvasWidth) {
        chart.resize({ width: canvasWidth });
        current = chart.getOption();
      }
      if (trackRange) {
        const zooms = current.dataZoom || [];
        const { start = 0, end = 100 } = zooms.find(entry => entry.type === 'slider') || zooms[0] || FULL_RANGE;
        const grid = current.grid[0];
        const plotWidth = Math.max(1, chart.getWidth() - (Number(grid.left) || 0) - (Number(grid.right) || 0));
        rangeRef.current = { start, end, plotWidth };
        setRange(previous => previous.start === start && previous.end === end && previous.plotWidth === plotWidth
          ? previous : { start, end, plotWidth });
      }
      if (navigationEnabled) {
        const selection = current.legend?.[0]?.selected || EMPTY_SELECTION;
        const entries = Object.entries(selection);
        setSelected(previous => Object.keys(previous).length === entries.length
          && entries.every(([key, value]) => previous[key] === value) ? previous : selection);
      }
      onLayout?.(chart, current);
    });
  }, [navigationEnabled, onLayout, trackRange]);
  useLayoutEffect(() => {
    if (!navigationEnabled) return;
    const chart = chartRef.current?.getEchartsInstance();
    if (chart) syncLayout(chart);
  }, [containerWidth, navigationEnabled, syncLayout]);
  const onEvents = useMemo(() => ({ finished: (_event, chart) => syncLayout(chart) }), [syncLayout]);
  const preview = useZoomPreview(option, selected, navigationEnabled && open);
  const span = range.end - range.start;
  const applyRange = (x, width) => {
    const chart = chartRef.current?.getEchartsInstance();
    const current = rangeRef.current;
    const start = Math.max(0, Math.min(100 - width, x));
    const end = start + width;
    if (!chart || (start === current.start && end === current.end)) return;
    // Preserve each increment while continuous panning is ahead of React painting.
    rangeRef.current = { ...current, start, end };
    chart.dispatchAction({ type: 'dataZoom', start, end });
  };
  // ECharts uses category centers for percentages. The minimap shows the full
  // cells, so a one-column selection is still visible and can be panned.
  const centerRatio = (columns - 1) / columns;
  const navigate = x => {
    const { start, end } = rangeRef.current;
    if (centerRatio) applyRange(x / centerRatio, end - start);
  };
  const pan = dx => {
    const { start, end, plotWidth } = rangeRef.current;
    if (!centerRatio) return;
    const percentPerPixel = (end - start + 100 / (columns - 1)) / plotWidth;
    applyRange(start + dx * percentPerPixel, end - start);
  };
  const scale = range.plotWidth / (columnWidth * (1 + span * (columns - 1) / 100));
  const minScale = range.plotWidth / (columns * columnWidth);
  const maxScale = range.plotWidth / columnWidth;
  const fit = () => applyRange(0, 100);
  const zoomTo = (nextScale, point) => {
    if (!centerRatio || !Number.isFinite(nextScale) || nextScale <= 0) return;
    const { start, end, plotWidth } = rangeRef.current;
    const count = Math.min(columns, Math.max(1, plotWidth / (columnWidth * nextScale)));
    const width = (count - 1) * 100 / (columns - 1);
    const center = point == null ? (start + end) / 2 : (point - 50 / columns) / centerRatio;
    applyRange(center - width / 2, width);
  };
  const zoom = trackRange && showZoomToolbar ? {
    scale, minScale, maxScale, fitMode: span >= 99.999 ? 'fit' : Math.abs(scale - 1) < .001 ? 'native' : null,
    showNative: minScale < 1, onFit: fit, onZoom: zoomTo, onSlide: zoomTo,
  } : null;
  const slider = option.dataZoom?.find(entry => entry.type === 'slider');
  const navigation = navigationEnabled ? {
    open, onOpenChange: setOpen, world: WORLD, preview, stretch: true,
    axis: navigationAxis, onFit: fit,
    onZoomAt: scale < maxScale ? x => zoomTo(Math.min(maxScale, scale * 2), x) : undefined,
    onStep: dx => {
      const { start, end } = rangeRef.current;
      if (columns > 1) applyRange(start + dx * 100 / (columns - 1), end - start);
    },
    style: { bottom: slider ? (Number(slider.bottom) || 0) + (Number(slider.height) || 30) + 10 : 8 },
    visible: { x: range.start * centerRatio, y: 0, width: span * centerRatio + 100 / columns, height: WORLD.height },
    viewport: { width: range.plotWidth, height: 1 },
    canPan: { left: range.start > .001, right: range.end < 99.999, up: false, down: false },
    onNavigate: navigate, onPan: pan,
  } : null;
  const surface = <ChartViewport {...viewportProps}>
    <Chart {...chartProps} ref={chartRef} option={displayOption}
      style={navigationEnabled ? { ...chartProps?.style, width: canvasWidth } : chartProps?.style}
      autoResize={resize.autoResize}
      onChartReady={chart => {
        resize.onChartReady?.(chart);
        if (trackRange || onLayout) syncLayout(chart);
      }}
      onEvents={trackRange || onLayout ? onEvents : undefined} />
  </ChartViewport>;
  return <ChartViewportControls zoom={zoom} navigation={navigation} toolbarTarget={toolbarTarget}>
    {dock => <div className="echart-data-zoom-viewport" ref={containerRef}>
      <div className="echart-data-zoom-viewport__layout" data-navigation-placement={dock ? 'overlay' : undefined}>
        {(!navigationEnabled || containerWidth > 0) && surface}
        {dock}
      </div>
      {trackRange && formatRange && <p className="echart-data-zoom-viewport__range">{formatRange(range)}</p>}
    </div>}
  </ChartViewportControls>;
}
