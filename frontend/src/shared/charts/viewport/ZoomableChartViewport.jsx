import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { select, zoom, zoomIdentity } from 'd3';
import ChartViewport from './ChartViewport';
import ChartViewportControls from './ChartViewportControls';
import { constrainCamera, fitCamera, visibleWorld, zoomCamera, rangeCamera, resizeCamera } from './chartCamera';
import { chartNavigationLayout, CHART_NAVIGATION_GAP, CHART_NAVIGATION_PANEL_HEIGHT } from './navigation/chartNavigationLayout';
import './chart-zoom.css';

const PANEL_STACK_SPACE = 20;
const MIN_PLOT_HEIGHT = 100;

// D3 cancels every touchmove once a gesture starts. Let a single finger
// swiping out of a vertical boundary start a native page scroll instead.
function allowTouchScrollAtEdges(surface, cameraRef, world, plot, navigationAxis) {
  const move = surface.on('touchmove.zoom');
  if (!move) return;
  let start, pageScroll;
  surface.on('touchstart.edge', event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
    pageScroll = undefined;
  }, { capture: true, passive: true });
  surface.on('touchmove.zoom', function (event) {
    if (start && pageScroll === undefined && event.touches.length === 1 && cameraRef.current) {
      const dy = event.touches[0].clientY - start.clientY;
      const dx = event.touches[0].clientX - start.clientX;
      const { y, height } = visibleWorld(cameraRef.current, world, plot, navigationAxis);
      pageScroll = Math.abs(dy) > Math.abs(dx) && (dy > 0 ? y < .001 : y + height > world.height - .001);
    }
    if (!pageScroll) move.call(this, event);
  }, { passive: false });
}

// Chart adapters draw in these coordinates; labels and tooltips are not CSS-scaled.
export default function ZoomableChartViewport({ world, resetKey, preview, insets, children, toolbarTarget, coordinateKey, remapCamera, viewportHeight, minimumViewportWidth, minimumPlotWidth, minimumViewportHeight, navigationAxis = 'both', navigationUnit = 1, initialScale, initialNavigationOpen = true, showNavigation = true, showZoomToolbar = true, overlayZoomToolbar = false, fitTopPadding = 0, previewStretch = false, renderFooter: Footer, footerProps, extraBottom = 0, extraRight = 0, navigationDockBottom, navigationBottomInset = 95, navigationActions, nativeWheel = false, wheelZoom = true, touchPan = false, interactionLocked = false, ariaLabel = '可缩放图表' }) {
  const initialLeft = initialScale == null ? 0 : insets.left, initialTop = initialScale == null ? 0 : insets.top;
  const hostRef = useRef(null), behaviorRef = useRef(null), cameraRef = useRef(initialScale == null ? null : { k: initialScale, x: initialLeft, y: initialTop }), modeRef = useRef(initialScale == null ? 'fit' : 'manual');
  const [dimensions, setDimensions] = useState({ width: 1000, height: 560 });
  const [manualCamera, setManualCamera] = useState(initialScale == null ? null : { k: initialScale, x: initialLeft, y: initialTop });
  const [panMode, setPanMode] = useState(false);
  const [dockOpen, setDockOpen] = useState(initialNavigationOpen);
  const [navigationHeight, setNavigationHeight] = useState(CHART_NAVIGATION_PANEL_HEIGHT);
  const navigationOpen = showNavigation && dockOpen;
  const [coordinateLayout, setCoordinateLayout] = useState({ key: coordinateKey, plot: null });
  const scaleFrameRef = useRef(null), pendingScaleRef = useRef(null);
  const cameraFrameRef = useRef(null);
  const cameraReset = useRef({ key: resetKey, scale: initialScale });
  const cancelCameraMotion = useCallback(() => {
    if (cameraFrameRef.current != null) cancelAnimationFrame(cameraFrameRef.current);
    cameraFrameRef.current = null;
  }, []);
  useEffect(() => cancelCameraMotion, [cancelCameraMotion]);
  const cancelScale = useCallback(() => {
    if (scaleFrameRef.current != null) cancelAnimationFrame(scaleFrameRef.current);
    scaleFrameRef.current = null; pendingScaleRef.current = null;
  }, []);
  useEffect(() => cancelScale, [cancelScale]);
  useEffect(() => {
    const host = hostRef.current;
    const measure = () => {
      if (host.clientWidth && host.clientHeight) setDimensions(current => current.width === host.clientWidth && current.height === host.clientHeight
        ? current : { width: host.clientWidth, height: host.clientHeight });
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(host);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  const plotLeft = Math.min(insets.left, Math.max(insets.minLeft || 0, dimensions.width * .35));
  const availableWidth = dimensions.width - plotLeft - extraRight;
  const { panelWidth, placement, reserveRight } = chartNavigationLayout({ width: dimensions.width, left: plotLeft, right: extraRight, minPlotWidth: minimumPlotWidth });
  const stackedNavigation = navigationOpen && placement === 'bottom';
  const navigationRight = navigationOpen && placement === 'side' ? reserveRight : CHART_NAVIGATION_GAP;
  const navigationBottom = stackedNavigation ? navigationBottomInset + navigationHeight + PANEL_STACK_SPACE : navigationBottomInset;
  const plot = useMemo(() => ({ left: plotLeft, top: insets.top,
    width: Math.max(80, availableWidth - navigationRight),
    height: Math.max(MIN_PLOT_HEIGHT, dimensions.height - insets.top - navigationBottom - extraBottom) }),
  [plotLeft, insets.top, availableWidth, navigationRight, dimensions.height, navigationBottom, extraBottom]);
  const fitted = useMemo(() => {
    // Give the full view breathing room while letting manual zoom and pan use
    // the drawable area behind an overlaid toolbar.
    const fitPlot = fitTopPadding > 0
      ? { ...plot, top: plot.top + fitTopPadding, height: Math.max(100, plot.height - fitTopPadding) }
      : plot;
    return fitCamera(world, fitPlot, false, navigationAxis);
  }, [world, plot, navigationAxis, fitTopPadding]);
  const coordinatesChanged = coordinateLayout.key !== coordinateKey;
  const plotChanged = coordinateLayout.plot != null && coordinateLayout.plot !== plot;
  const mappedCamera = coordinatesChanged && remapCamera && manualCamera
    ? remapCamera({ camera: manualCamera, previousPlot: coordinateLayout.plot || plot, plot, world })
    : plotChanged && manualCamera
      ? resizeCamera(manualCamera, coordinateLayout.plot || plot, plot, world, navigationAxis)
      : manualCamera;
  const camera = mappedCamera ? constrainCamera(mappedCamera, world, plot, navigationAxis) : fitted;
  const canTouchPan = touchPan && !interactionLocked && camera.k > fitted.k * 1.001;
  useLayoutEffect(() => {
    if (coordinatesChanged || plotChanged) {
      cancelScale(); cancelCameraMotion();
      cameraRef.current = camera;
      setManualCamera(manualCamera ? camera : null);
    }
    if (coordinatesChanged || coordinateLayout.plot !== plot) {
      setCoordinateLayout({ key: coordinateKey, plot });
    }
  }, [coordinatesChanged, plotChanged, coordinateLayout.plot, coordinateKey, camera, manualCamera, plot, cancelScale, cancelCameraMotion]);
  const minScale = navigationAxis === 'both' ? Math.min(.05, fitted.k) : fitted.k;
  const maxScale = Math.max(8, fitted.k, navigationAxis === 'both' ? 0 : (navigationAxis === 'x' ? plot.width : plot.height) / navigationUnit);
  useEffect(() => {
    if (cameraReset.current.key === resetKey && cameraReset.current.scale === initialScale) return;
    cameraReset.current = { key: resetKey, scale: initialScale };
    modeRef.current = initialScale == null ? 'fit' : 'manual';
    cameraRef.current = initialScale == null ? null : { k: initialScale, x: initialLeft, y: initialTop };
    setManualCamera(initialScale == null ? null : { k: initialScale, x: initialLeft, y: initialTop });
  }, [resetKey, initialScale, initialLeft, initialTop]);
  // D3 owns the live gesture position. A passive effect from an older React
  // commit must not overwrite it while the next animation frame is panning.
  const apply = useCallback((next, mode = 'manual', animate = false) => {
    cancelScale();
    cancelCameraMotion();
    const commit = (position, nextMode) => {
      modeRef.current = nextMode;
      if (behaviorRef.current && hostRef.current) select(hostRef.current).call(behaviorRef.current.transform,
        zoomIdentity.translate(position.x, position.y).scale(position.k));
    };
    const start = cameraRef.current;
    // A single camera drives both the matrix and its labels during the short
    // transition. Independent text animation would cross the visible cells.
    if (!animate || !start || (Math.abs(Math.max(plot.left, start.x) - Math.max(plot.left, next.x)) < 1
      && Math.abs(Math.max(plot.top, start.y) - Math.max(plot.top, next.y)) < 1)
      || !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
      commit(next, mode); return;
    }
    const started = performance.now();
    const tick = time => {
      cameraFrameRef.current = null;
      const progress = Math.max(0, Math.min(1, (time - started) / 180));
      const eased = 1 - (1 - progress) ** 3;
      const position = constrainCamera({ x: start.x + (next.x - start.x) * eased,
        y: start.y + (next.y - start.y) * eased, k: start.k + (next.k - start.k) * eased }, world, plot, navigationAxis);
      commit(progress === 1 ? next : position, progress === 1 ? mode : 'manual');
      if (progress < 1) cameraFrameRef.current = requestAnimationFrame(tick);
    };
    cameraFrameRef.current = requestAnimationFrame(tick);
  }, [cancelScale, cancelCameraMotion, world, plot, navigationAxis]);
  useEffect(() => {
    const host = hostRef.current;
    const behavior = zoom().extent([[plot.left, plot.top], [plot.left + plot.width, plot.top + plot.height]])
      .translateExtent([[0, 0], [world.width, world.height]]).scaleExtent([minScale, maxScale])
      .constrain(transform => {
        const bounded = constrainCamera({ x: transform.x, y: transform.y, k: transform.k }, world, plot, navigationAxis);
        return zoomIdentity.translate(bounded.x, bounded.y).scale(bounded.k);
      })
      .filter(event => {
        if (interactionLocked) return false;
        if (event.target.closest?.('.chart-navigation-dock')) return false;
        if (touchPan && event.type.startsWith('touch')) return cameraRef.current?.k > fitted.k * 1.001;
        // Native adapters own their dataZoom wheel action; D3 still owns drag,
        // keyboard and navigation controls. Never apply both to one gesture.
        if ((!wheelZoom || nativeWheel) && event.type === 'wheel') return false;
        if (event.target.closest?.('[data-native-zoom-control]')) return false;
        const bounds = host.getBoundingClientRect(), x = event.clientX - bounds.left, y = event.clientY - bounds.top;
        if (x < plot.left || x > plot.left + plot.width || y < plot.top || y > plot.top + plot.height) return false;
        return event.type === 'wheel' ? event.altKey && !event.ctrlKey && !event.metaKey && event.deltaY !== 0
          : (panMode || event.altKey) && !event.button && event.type !== 'dblclick';
      }).on('zoom', event => {
        if (event.sourceEvent) { cancelCameraMotion(); modeRef.current = 'manual'; }
        const next = { x: event.transform.x, y: event.transform.y, k: event.transform.k };
        cameraRef.current = next;
        setManualCamera(modeRef.current === 'fit' ? null : next);
      });
    behaviorRef.current = behavior;
    const surface = select(host).call(behavior).on('dblclick.zoom', null);
    if (touchPan) allowTouchScrollAtEdges(surface, cameraRef, world, plot, navigationAxis);
    apply(modeRef.current === 'fit' ? fitted : constrainCamera(cameraRef.current || fitted, world, plot, navigationAxis), modeRef.current);
    return () => { cancelCameraMotion(); surface.on('.zoom', null).on('.edge', null); behaviorRef.current = null; };
  }, [world, plot, fitted, minScale, maxScale, panMode, apply, resetKey, cancelCameraMotion, navigationAxis, nativeWheel, wheelZoom, touchPan, interactionLocked]);
  const scaleTo = useCallback((k, animate = true) => apply(zoomCamera(cameraRef.current || fitted, Math.min(maxScale, Math.max(minScale, k)), world, plot, undefined, navigationAxis), 'manual', animate),
    [apply, fitted, minScale, maxScale, world, plot, navigationAxis]);
  useEffect(() => cancelScale, [scaleTo, cancelScale]);
  const slideTo = k => {
    pendingScaleRef.current = k;
    if (scaleFrameRef.current == null) scaleFrameRef.current = requestAnimationFrame(() => {
      const next = pendingScaleRef.current;
      scaleFrameRef.current = null; pendingScaleRef.current = null;
      if (next != null) scaleTo(next, false);
    });
  };
  const visible = visibleWorld(camera, world, plot, navigationAxis);
  const panBy = useCallback((dx, dy) => {
    const current = cameraRef.current;
    if (!current) return;
    const next = constrainCamera({ ...current, x: current.x - dx, y: current.y - dy }, world, plot, navigationAxis);
    if (Math.abs(next.x - current.x) > .001 || Math.abs(next.y - current.y) > .001) apply(next);
  }, [world, plot, apply, navigationAxis]);
  const canPan = { up: visible.y > .001, left: visible.x > .001,
    right: visible.x + visible.width < world.width - .001, down: visible.y + visible.height < world.height - .001 };
  const naturalHeight = world.height * plot.width / world.width + insets.top + navigationBottomInset + fitTopPadding;
  const baseHeight = typeof viewportHeight === 'number' ? `${viewportHeight}px` : viewportHeight
    || `clamp(${minimumViewportHeight ?? (dimensions.width > 900 ? 340 : 480)}px, ${naturalHeight}px, min(720px, 65vh))`;
  const stackHeight = navigationBottom - navigationBottomInset;
  const fitMode = !manualCamera ? 'fit' : Math.abs(camera.k - 1) < .00001 ? 'native'
    : Math.abs(camera.k - fitCamera(world, plot, true, navigationAxis).k) < .00001 ? 'width' : null;
  const onRange = (start, end) => apply(rangeCamera(start, end, world, plot, navigationAxis));
  const zoomControls = showZoomToolbar ? { scale: camera.k, minScale, maxScale, fitMode,
    onFit: () => apply(fitted, 'fit', true), onWidth: () => apply(fitCamera(world, plot, true, navigationAxis), 'manual', true),
    onZoom: scaleTo, onSlide: slideTo } : null;
  const navigation = showNavigation ? { open: navigationOpen, onOpenChange: setDockOpen,
    onPanelHeightChange: setNavigationHeight,
    style: { maxWidth: panelWidth, bottom: stackedNavigation && extraBottom ? extraBottom + 8 : navigationDockBottom, transition: 'none' },
    onPan: panBy, canPan, panMode, world, visible, viewport: plot, onTogglePan: () => setPanMode(value => !value),
    preview, actions: navigationActions, hint: wheelZoom ? undefined : "Alt + 拖动平移", stretch: previewStretch || navigationAxis !== 'both', ariaLabel: `${ariaLabel}全局预览`,
    onNavigate: (x, y) => apply(constrainCamera({ ...camera,
      x: plot.left - x * camera.k, y: plot.top - y * camera.k }, world, plot, navigationAxis)) } : null;
  const wrapViewport = (content, dock) => minimumViewportWidth
    ? <div className="zoomable-chart__scroll-layout">
      <ChartViewport variant="natural" minHeight={0} minWidth={minimumViewportWidth} ariaLabel={`${ariaLabel}，可横向滚动`}>{content}</ChartViewport>
      {dock}
    </div>
    : content;
  return <section className={overlayZoomToolbar ? 'zoomable-chart zoomable-chart--overlay-toolbar' : 'zoomable-chart'} aria-label={ariaLabel}>
    <ChartViewportControls toolbarTarget={toolbarTarget} zoom={zoomControls} navigation={navigation}>
      {dock => wrapViewport(<div ref={hostRef} className={`zoomable-chart__viewport${panMode ? ' is-panning' : ''}${canTouchPan ? ' is-touch-pannable' : ''}`} tabIndex={0} role="group"
        style={{ height: stackHeight ? `calc(${baseHeight} + ${stackHeight}px)` : baseHeight,
          minHeight: stackedNavigation ? insets.top + navigationBottom + extraBottom + MIN_PLOT_HEIGHT : undefined }}
        aria-label={`${ariaLabel}视口；方向键平移，加减键缩放，Home 查看全图`} data-scale={camera.k}
        data-navigation-placement={navigationOpen ? placement : undefined}
        onKeyDown={event => {
          if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
          const delta = {
            ArrowLeft: canPan.left && [-80, 0], ArrowRight: canPan.right && [80, 0],
            ArrowUp: canPan.up && [0, -80], ArrowDown: canPan.down && [0, 80],
          }[event.key];
          if (delta) {
            if (event.shiftKey) return;
            event.preventDefault();
            panBy(delta[0], delta[1]);
          }
          else if (event.key === '+' || event.key === '=') { event.preventDefault(); scaleTo(camera.k * 1.35); }
          else if (event.key === '-') { event.preventDefault(); scaleTo(camera.k / 1.35); }
          else if (event.key === 'Home') { event.preventDefault(); apply(fitted, 'fit', true); }
        }}>
        {children({ camera, plot, dimensions, visible, panMode, onRange, onFit: () => apply(fitted, 'fit'),
          navigationPlacement: navigationOpen ? placement : null })}
        {!minimumViewportWidth && dock}
      </div>, dock)}
    </ChartViewportControls>
    {Footer && <Footer {...footerProps} visible={visible} onRange={onRange} />}
  </section>;
}
