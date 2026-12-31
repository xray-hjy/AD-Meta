import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { WorkspaceSlot } from '../../../shared/charts/frame/WorkspaceSlots';
import { TitleComponent } from 'echarts/components';
import ReactECharts from '../../../shared/charts/echarts/CartesianEChart';
import { echarts } from '../../../shared/charts/echarts/EChartBase';
import ChartViewport from '../../../shared/charts/viewport/ChartViewport';
import ChartViewportControls from '../../../shared/charts/viewport/ChartViewportControls';
import ChartFrameActionGroup from '../../../shared/charts/frame/ChartFrameActionGroup';
import { useChartFrameToolbarTarget } from '../../../shared/charts/frame/ChartFrameActionsContext';
import OrdinationResources from './OrdinationResources';
import ChartSupplement from '../../../shared/charts/frame/ChartSupplement';
import ResultAction from '../../../shared/data-display/ResultAction';
import { exportEChart, triggerDownload } from '../../../shared/charts/export/chartExport';
import OrdinationToolbar, { DEFAULT_ORDINATION_STYLE } from './OrdinationToolbar';
import { adNcGroupColors, resolveAdNcPalette } from '../../../shared/charts/palettes/adNcPalettes';
import { axisBounds, equalAspectGrid, ordinationOption } from './ordinationPlotOptions';
import './ordination-tools.css';
import '../../../shared/charts/viewport/chart-zoom.css';

echarts.use([TitleComponent]);

function useOrdinationSurfaceSize(surfaceMounted) {
  const surfaceRef = useRef(null);
  const [size, setSize] = useState(null);
  useLayoutEffect(() => {
    if (!surfaceMounted) {
      setSize(null);
      return undefined;
    }
    const element = surfaceRef.current;
    const measure = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (width && height) setSize(previous => previous?.width === width && previous.height === height
        ? previous : { width, height });
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [surfaceMounted]);
  return [surfaceRef, size];
}

function resizeOrdination(chart, size) {
  if (!chart || !size || chart.isDisposed()) return;
  if (chart.getWidth() !== size.width || chart.getHeight() !== size.height) chart.resize(size);
}

const EMPTY = [];

function projectionDimensions(data) {
  if (data?.ordinationDimensions != null) return data.ordinationDimensions;
  if (data?.eigenDiagnostics?.interpretationStatus === 'not_interpretable_no_positive_eigenvalues') return 0;
  if (data?.variance?.[0] > 0 && data.variance[1] === 0) return 1;
  return data?.points?.length ? 2 : 0;
}

function emptyMessage(data) {
  const status = data?.projectionStatus;
  if (status === 'not_interpretable_no_between_sample_variation') {
    return '当前样本组成没有可解释的样本间变异，无法计算 PCA。';
  }
  if (status === 'not_interpretable_no_positive_pcoa_axes'
      || data?.eigenDiagnostics?.interpretationStatus === 'not_interpretable_no_positive_eigenvalues') {
    return '当前 Bray–Curtis 距离没有可解释的正特征轴，无法绘制 PCoA。';
  }
  if (status?.startsWith('not_applicable_insufficient')) {
    return `筛选后需要至少 3 个有效样本和 2 个物种才能计算 ${data.method}。`;
  }
  return '暂无降维分析数据';
}

function OrdinationChart({ data, projection }) {
  const toolbarTarget = useChartFrameToolbarTarget();
  const [axisSelection, setAxisSelection] = useState(null);
  const [style, setStyle] = useState(DEFAULT_ORDINATION_STYLE);
  const [message, setMessage] = useState('');
  const [scale, setScale] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const containerRef = useRef(null);
  const dimensions = projectionDimensions(data);
  const oneDimensional = dimensions === 1;
  const selectedAxisKey = axisSelection?.data === data ? axisSelection?.key : null;
  const selectedView = data?.axisViews?.find(view => view.axes.join(',') === selectedAxisKey);
  const axisX = selectedView?.axes[0] ?? 1;
  const axisY = selectedView?.axes[1] ?? 2;
  const method = data?.method;
  const variance = selectedView?.variance ?? data?.variance;
  const points = dimensions ? (selectedView?.points ?? data?.points ?? EMPTY) : EMPTY;
  const ellipses = dimensions >= 2 ? (selectedView?.ellipses ?? data?.ellipses ?? EMPTY) : EMPTY;
  const bounds = useMemo(() => axisBounds(points, ellipses, oneDimensional), [points, ellipses, oneDimensional]);
  const [surfaceRef, surfaceSize] = useOrdinationSurfaceSize(points.length > 0);
  const chartRef = useRef(null);
  const committedSizeRef = useRef(null);
  const onChartReady = useCallback(chart => {
    chartRef.current = chart;
    resizeOrdination(chart, committedSizeRef.current);
    setScale(1);
  }, []);
  const groupColors = useMemo(() => adNcGroupColors(resolveAdNcPalette(style.palette)), [style.palette]);
  const featureCount = data?.featureCount ?? data?.speciesCount;
  const option = useMemo(() => points.length && surfaceSize ? ordinationOption({
    points, ellipses, bounds, surfaceSize, method, variance, axisX, axisY, featureCount, oneDimensional, groupColors, style,
  }) : null, [points, ellipses, bounds, surfaceSize, method, variance, axisX, axisY, featureCount, oneDimensional, groupColors, style]);

  useLayoutEffect(() => {
    // Resize consumes the chart child's queued grid before the browser paints.
    committedSizeRef.current = surfaceSize;
    resizeOrdination(chartRef.current, surfaceSize);
  }, [surfaceSize]);
  const resetView = useCallback(() => {
    const chart = chartRef.current;
    if (chart && !chart.isDisposed()) chart.dispatchAction({ type: 'dataZoom', start: 0, end: 100 });
    setScale(1);
  }, []);
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (chart && !chart.isDisposed()) chart.dispatchAction({ type: 'legendAllSelect' });
  }, [data]);
  useLayoutEffect(resetView, [data, axisX, axisY, resetView]);
  const syncScale = useCallback(() => {
    const chart = chartRef.current;
    if (!chart || chart.isDisposed()) return;
    const { start = 0, end = 100 } = chart.getOption()?.dataZoom?.[0] || {};
    if (end > start) setScale(100 / (end - start));
  }, []);
  const zoomTo = nextScale => {
    if (nextScale <= 1) { resetView(); return; }
    const chart = chartRef.current;
    const current = chart && !chart.isDisposed() ? chart.getOption()?.dataZoom?.[0] : null;
    if (!current) return;
    const { start = 0, end = 100 } = current;
    const span = Math.max(2, 100 / nextScale);
    const left = Math.max(0, Math.min(100 - span, (start + end - span) / 2));
    chart.dispatchAction({ type: 'dataZoom', start: left, end: left + span });
  };

  const axes = dimensions === 0 ? [] : oneDimensional ? [axisX] : [axisX, axisY];
  const exportConfig = ({ format, width, height, pixelRatio }) => ({
    fileName: `${String(method || 'ordination').toLowerCase()}-full-ordination`, format,
    minWidth: width, maxWidth: width, minHeight: height, maxHeight: height,
    fullDataZoom: true, pixelRatio,
    prepareOption: (current, { size }) => ({
      ...current,
      series: current.series.filter(series => series.type),
      grid: equalAspectGrid(bounds, size),
      title: current.title.map(item => ({ ...item, textStyle: { ...item.textStyle, width: size.width - 24 } })),
    }),
  });
  const exportImage = async settings => {
    try {
      const ok = await exportEChart(chartRef.current, exportConfig(settings));
      setMessage(ok ? '完整分析图已导出' : '导出失败，请重试');
    } catch { setMessage('导出失败，请重试'); }
  };
  const exportData = () => {
    const chart = chartRef.current;
    const groups = chart && !chart.isDisposed() ? chart.getOption().legend?.[0]?.selected : undefined;
    const visibleGroups = [...new Set(points.map(point => point.group))].filter(group => groups?.[group] !== false);
    const { methodVersion, preprocessing, featureSelection, sampleFiltering, inferenceContext, distance,
      distanceFingerprint, eigenDiagnostics, permanova, permanovaStatus, permdisp, permdispStatus } = data;
    const blob = new Blob([JSON.stringify({
      method, methodVersion, distance, distanceFingerprint, points, ellipses, axes,
      variance: variance?.slice(0, axes.length), projectionStatus: data.projectionStatus,
      ordinationDimensions: dimensions,
      provenance: projection ? { projectionKey: projection.projectionKey, runKey: projection.runKey,
        artifactKey: projection.artifactKey, datasetRevision: projection.datasetRevision, scope: projection.scope,
        groupCounts: projection.projection?.groupCounts, parameters: projection.projection?.parameters } : null,
      featureSelection, sampleFiltering, preprocessing, inferenceContext,
      eigenDiagnostics, permanova, permanovaStatus, permdisp, permdispStatus,
      filterAudit: data.resources?.filterAudit || [],
      view: { ...style, resolvedPalette: style.palette, groupColors, visibleGroups },
      exportScope: 'full_analysis',
    }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `${method || 'ordination'}-analysis.json`);
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await containerRef.current?.requestFullscreen();
    } catch { setMessage('当前浏览器无法进入全屏。'); }
  };
  useEffect(() => {
    const syncFullscreen = () => setFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  const dataAction = { label: '导出坐标、筛选明细与参数', onClick: exportData };
  const actions = option ? [{
    id: 'export', label: '导出与复现', text: '导出', dialogTitle: '导出与复现', supportsCustomSize: true,
    summary: '按完整坐标范围导出，沿用当前轴组合、样式和分组显示。',
    suggestedSize: { width: 1200, height: 800 }, onClick: exportImage, secondaryAction: dataAction,
  }] : data?.method ? [{ id: 'export-data', icon: 'export', text: '导出坐标', ...dataAction }] : [];
  const chartActions = <>
    {points.length > 0 && <button type="button" className="analysis-button ordination-fullscreen" onClick={toggleFullscreen}>{fullscreen ? '退出全屏' : '全屏'}</button>}
    <ChartFrameActionGroup actions={actions} />
  </>;
  const headerControls = (points.length > 0 || method) && (
    <div className="ordination-header-controls chart-frame__action-strip--fill">
      {points.length > 0 && <OrdinationToolbar method={method} axisViews={data.axisViews} axisView={`${axisX},${axisY}`}
        onAxisChange={key => setAxisSelection({ key, data })}
        style={style} onStyleChange={(key, value) => setStyle(current => ({ ...current, [key]: value }))}
        onStyleReset={() => setStyle(DEFAULT_ORDINATION_STYLE)} ellipseAvailable={ellipses.length > 0} />}
      {points.length > 0 && <ChartViewportControls zoom={{
        scale, minScale: 1, maxScale: 50, fitMode: scale <= 1.001 ? 'fit' : null,
        onFit: resetView, onZoom: zoomTo, onSlide: zoomTo, showNative: false, zoomStep: 1.25,
      }}>{() => null}</ChartViewportControls>}
      {fullscreen ? chartActions : <WorkspaceSlot name="tools">{chartActions}</WorkspaceSlot>}
    </div>
  );

  return (
    <div className="chart-plain chart-plain--ordination" ref={containerRef}
      style={{ '--ordination-ratio': (bounds.yMax - bounds.yMin) / (bounds.xMax - bounds.xMin || 1) }}>
      {toolbarTarget && !fullscreen ? createPortal(headerControls, toolbarTarget) : headerControls}
      {points.length ? (
        <>
          {oneDimensional && <p className="ordination-viewport-message" role="status">当前仅有一条有效轴，样本沿第一轴显示。</p>}
          <ChartViewport variant="ordination" minHeight={460} preferredHeight={600} maxHeight={oneDimensional ? 480 : 780}>
            <div className="ordination-chart__surface" ref={surfaceRef}>
              {option && <ReactECharts
                option={option}
                onChartReady={onChartReady}
                autoResize={false}
                onEvents={{ datazoom: syncScale }}
                showDataTable={false}
                replaceMerge="series"
                lazyUpdate
                style={{ width: '100%', height: '100%' }}
              />}
            </div>
          </ChartViewport>
        </>
      ) : <p className="placeholder">{emptyMessage(data)}</p>}
      {message && <p className="ordination-viewport-message" role="status">{message}</p>}
      <ChartSupplement>
        {method && <ResultAction kind="info" title="方法与读图">
          <p>{method === 'PCA'
            ? '在当前物种范围内按样本重新闭合，乘法替换零值后做 CLR 转换。轴括号中的百分比为该主成分的方差解释率。'
            : '在当前物种范围内按样本重新闭合，再用 Bray–Curtis 距离做排序。轴括号中的百分比按正特征值总和计算。PERMANOVA 为未校正的探索性检验，应结合 PERMDISP 和特征值诊断解读。'}</p>
          {ellipses.length > 0 && <p>95% 分布椭圆由组内坐标协方差计算，用于观察样本离散程度。组间显著性需结合相应统计检验判断。</p>}
          {!oneDimensional && points.length > 0 && <p>横纵轴以等长单位显示。使用工具栏缩放图表，点击图例可切换分组。</p>}
        </ResultAction>}
        <OrdinationResources data={data} axes={axes} />
      </ChartSupplement>
    </div>
  );
}

export default OrdinationChart;
