import { comparisonHeight } from '../viewport/plotHeight';
import { useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { scaleLinear } from 'd3';
import '../echarts/CartesianEChart'; // Register bar/axis components for isolated exports.
import ZoomableChartViewport from '../viewport/ZoomableChartViewport';
import NativeGroupedBarSurface from './NativeGroupedBarSurface';
import ClientDataTable from '../../data-display/ClientDataTable';
import ResultAction from '../../data-display/ResultAction';
import ChartSupplement from '../frame/ChartSupplement';
import BarStyleToolbar from './BarStyleToolbar';
import useChartStylePreferences from '../appearance/useChartStylePreferences';
import { AD_NC_PALETTE_FIELD, applyAdNcPalette, isAdNcGroup, resolveAdNcPalette } from '../palettes/adNcPalettes';
import { useChartFrameActions, useChartFrameToolbarTarget } from '../frame/ChartFrameActionsContext';
import ChartFrameActionGroup from '../frame/ChartFrameActionGroup';
import { applyBarStyle, barStyleDefaults, cleanBarStyle } from './barStyle';
import { buildGroupedBarOption } from './GroupedBarChart';
import { CATEGORY_SIZE } from './groupedBarNativeOption';
import { rangeCamera } from '../viewport/chartCamera';
import { groupedBarMarkers } from './groupedBarMarkers';
import { exportEChart } from '../export/chartExport';
import { exportPixelRatio } from '../export/imageExportSize';
import { useColorVision } from '../../accessibility/ColorVisionContext';
import './zoomable-bar.css';

const VALUE_SIZE = 1200;

export function groupedBarWorld(count, transposed) {
  return transposed ? { width: Math.max(1, count) * CATEGORY_SIZE, height: VALUE_SIZE }
    : { width: VALUE_SIZE, height: Math.max(1, count) * CATEGORY_SIZE };
}

export function groupedBarExportOption(model, preferences, config, seriesMode = 'bar') {
  const option = buildGroupedBarOption(model);
  if (preferences.transposed) {
    const category = option.yAxis[0], value = option.xAxis[0];
    option.xAxis = [{ ...category, inverse: false, axisLabel: { ...category.axisLabel, rotate: 45, width: 100, overflow: 'truncate', interval: 0 } }];
    option.yAxis = [{ ...value, nameGap: 45 }];
    option.grid = { left: 85, right: 80, top: 52, bottom: 145 };
    option.series = option.series.map(series => ({ ...series, itemStyle: { ...series.itemStyle, borderRadius: [6, 6, 0, 0] },
      label: { ...series.label, position: 'top' } }));
  } else option.yAxis[0].axisLabel = { ...option.yAxis[0].axisLabel, width: 285, overflow: 'truncate', interval: 0 };
  const styled = applyBarStyle(option, preferences, config);
  if (!preferences.transposed || seriesMode !== 'line') return styled;
  return { ...styled, series: styled.series.map((series, index) => {
    const line = { ...series };
    delete line.barWidth; delete line.barMaxWidth; delete line.barGap; delete line.barCategoryGap;
    return { ...line, type: 'line', smooth: false, connectNulls: false, symbol: 'circle', symbolSize: 5,
      itemStyle: { color: series.itemStyle.color }, lineStyle: { color: series.itemStyle.color, width: 2, type: index % 2 ? 'dashed' : 'solid' },
      label: { ...series.label, position: 'top' } };
  }) };
}

export default function ZoomableGroupedBarChart({ model: inputModel, barStyleConfig, exportConfig, onSelect, toolbarTarget, showDataTable = true,
  selectedId, renderReadout, viewportHeight,
  initialScale, initialNavigationOpen = false, alignedRange = false, showNavigation = true, showZoomToolbar = true, renderFooter, footerProps }) {
  const { defaultTransposed, allowOrientation, mapPreferences } = barStyleConfig;
  const storedPreferences = useChartStylePreferences(barStyleConfig.key);
  const color = barStyleConfig.singleColor && (storedPreferences.values.color || barStyleConfig.singleColor);
  const groupPalette = !barStyleConfig.paletteControl && inputModel.series.some(isAdNcGroup)
    ? resolveAdNcPalette(storedPreferences.values.palette ?? barStyleConfig.defaultPalette) : null;
  const paletteControl = barStyleConfig.paletteControl || (groupPalette && {
    field: AD_NC_PALETTE_FIELD, value: groupPalette.value, onChange: storedPreferences.update,
  });
  const model = useMemo(() => ({ featureLabel: '分类', ...inputModel,
    series: color ? inputModel.series.map(series => ({ ...series, color }))
      : groupPalette ? applyAdNcPalette(inputModel.series, groupPalette) : inputModel.series,
    items: inputModel.items.map(item => ({ ...item, id: item.id || item.feature || item.label,
      label: item.label || item.feature || item.id })) }), [inputModel, groupPalette, color]);
  const preferenceValues = useMemo(() => ({ transposed: Boolean(defaultTransposed),
    ...(mapPreferences?.(storedPreferences.values) || storedPreferences.values),
    ...(allowOrientation === false ? { transposed: false } : {}) }),
  [storedPreferences.values, defaultTransposed, allowOrientation, mapPreferences]);
  const preferences = { ...storedPreferences, values: preferenceValues };
  const frameToolbar = useChartFrameToolbarTarget();
  const { colorBlindFriendly } = useColorVision();
  const [exportStatus, setExportStatus] = useState('');
  const [hiddenSeries, setHiddenSeries] = useState([]);
  const [seriesMode, setSeriesMode] = useState('bar');
  const [tableOpen, setTableOpen] = useState(false);
  const [visibleItems, setVisibleItems] = useState(null);
  const trackVisibleItems = useCallback((first, end) => {
    setVisibleItems(current => current?.first === first && current?.end === end ? current : { first, end });
  }, []);
  const nativeRef = useRef(null);
  const tableRows = useMemo(() => model.items.map(item => ({ id: item.id, name: item.fullName || item.label,
    ...Object.fromEntries(model.series.map(series => [series.key, item.values[series.key] == null ? '—'
      : item.values[series.key] * (barStyleConfig.scale ?? 1)])) })), [model, barStyleConfig.scale]);
  const displaySeries = useMemo(() => model.series.filter(series => !hiddenSeries.includes(series.key)), [model.series, hiddenSeries]);
  const transposed = Boolean(preferences.values.transposed);
  const lineMode = barStyleConfig.allowLine !== false && transposed && seriesMode === 'line';
  const groupMarkersEnabled = !model.overlapSeries && barStyleConfig.allowGroupMarkers !== false;
  const base = useMemo(() => buildGroupedBarOption(model), [model]);
  const settings = useMemo(() => ({ ...barStyleDefaults(base), groupHover: true, ...cleanBarStyle(preferences.values),
    ...(groupMarkersEnabled ? {} : { groupMarkers: false }) }), [base, preferences.values, groupMarkersEnabled]);
  const option = useMemo(() => {
    const result = groupedBarExportOption(model, preferences.values, barStyleConfig, lineMode ? 'line' : 'bar');
    return { ...result, legend: { ...result.legend, selected: Object.fromEntries(model.series.map(series => [series.label, !hiddenSeries.includes(series.key)])) } };
  }, [model, preferences.values, barStyleConfig, hiddenSeries, lineMode]);
  const world = useMemo(() => groupedBarWorld(model.items.length, transposed), [model.items.length, transposed]);
  const insets = useMemo(() => ({ left: transposed ? 72 : Math.min(305, Math.max(120, ...model.items.map(item => String(item.label).length * 7 + 22))), top: 42 }), [transposed, model.items]);
  // The resize observer may report a new plot height after the axes swap.
  // Preserve both ends of the category range across both layout passes.
  const remapCamera = ({ previousKey: wasVertical, camera, previousPlot, plot, world }) => {
    const start = ((wasVertical ? previousPlot.left : previousPlot.top) - (wasVertical ? camera.x : camera.y)) / camera.k;
    const span = (wasVertical ? previousPlot.width : previousPlot.height) / camera.k;
    return rangeCamera(start, start + span, world, plot, transposed ? 'x' : 'y');
  };
  const preview = useCallback(() => {
    const width = 464, height = 310;
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d'); if (!context) return null;
    const values = model.items.flatMap(item => displaySeries.map(series => item.values[series.key])).filter(Number.isFinite);
    const scale = scaleLinear().domain([Math.min(0, ...values), Math.max(0, ...values) || 1]).nice(5).range([0, 1]);
    if (lineMode) {
      displaySeries.forEach(series => {
        context.strokeStyle = series.color; context.lineWidth = 3;
        context.setLineDash(model.series.indexOf(series) % 2 ? [8, 5] : []);
        context.beginPath();
        let connected = false;
        model.items.forEach((item, index) => {
          const value = item.values[series.key];
          if (!Number.isFinite(value)) { connected = false; return; }
          const x = (index + .5) / model.items.length * width, y = (1 - scale(value)) * height;
          if (connected) context.lineTo(x, y); else context.moveTo(x, y);
          connected = true;
        });
        context.stroke();
      });
      return canvas.toDataURL('image/png');
    }
    model.items.forEach((item, index) => displaySeries.forEach((series, s) => {
      const value = item.values[series.key]; if (!Number.isFinite(value)) return;
      context.fillStyle = series.color;
      const groups = model.overlapSeries ? 1 : displaySeries.length;
      const zero = scale(0), extent = scale(value);
      const step = (transposed ? width : height) / model.items.length;
      const thickness = step * .76 / groups;
      const offset = (index + .12) * step + (model.overlapSeries ? 0 : s) * thickness;
      if (transposed) context.fillRect(offset, (1 - Math.max(zero, extent)) * height, Math.max(1, thickness), Math.abs(extent - zero) * height);
      else context.fillRect(Math.min(zero, extent) * width, offset, Math.abs(extent - zero) * width, Math.max(1, thickness));
    }));
    return canvas.toDataURL('image/png');
  }, [model, displaySeries, transposed, lineMode]);
  const visibleExport = exportConfig.visibleOnly && visibleItems;
  const exportCount = visibleExport ? visibleExport.end - visibleExport.first : model.items.length;
  const suggestedSize = useMemo(() => ({
    width: Math.max(exportConfig.minWidth || 1100, transposed ? exportCount * CATEGORY_SIZE + 165 : 1500),
    height: Math.max(exportConfig.minHeight || 640, transposed ? 1000 : exportCount * CATEGORY_SIZE + 104),
  }), [exportConfig.minWidth, exportConfig.minHeight, transposed, exportCount]);
  const actions = useMemo(() => [{ id: 'export', icon: 'export', label: exportConfig.title, supportsCustomSize: true, suggestedSize,
    dialogTitle: exportConfig.dialogTitle, storageKey: exportConfig.storageKey, text: exportConfig.text,
    summary: visibleExport ? `当前可见名次 ${visibleExport.first + 1}–${visibleExport.end} / ${model.items.length}。全部结果可下载 CSV。` : exportConfig.summary,
    disabled: exportStatus.startsWith('正在'), onClick: async (requested = {}) => {
    setExportStatus(visibleExport ? '正在导出当前区间…' : lineMode ? '正在导出完整折线图…' : '正在导出完整条形图…');
    const width = Math.max(640, Math.min(60000, Math.round(Number(requested.width) || suggestedSize.width)));
    const height = Math.max(420, Math.min(60000, Math.round(Number(requested.height) || suggestedSize.height)));
    const exportOption = { ...option, aria: { enabled: true, decal: { show: colorBlindFriendly } } };
    const category = transposed ? 'xAxis' : 'yAxis';
    const nameRange = visibleExport ? `-${visibleExport.first + 1}-${visibleExport.end}` : '';
    if (visibleExport) {
      const { first, end } = visibleExport;
      exportOption[category] = option[category].map(axis => ({ ...axis, data: axis.data.slice(first, end) }));
      exportOption.series = option.series.map(series => ({ ...series, data: series.data.slice(first, end) }));
    }
    if (exportConfig.heading) {
      exportOption.title = { text: exportConfig.heading, subtext: exportConfig.subheading,
        left: 14, top: 12, textStyle: { fontSize: 16 } };
      exportOption.legend = { ...option.legend, top: 56 };
      exportOption.grid = { ...option.grid, top: 82 };
    }
    if (settings.groupMarkers && !lineMode) {
      const markerModel = visibleExport ? { ...model, items: model.items.slice(visibleExport.first, visibleExport.end) } : model;
      exportOption[category] = exportOption[category].map(axis => ({ ...axis, axisLabel: { ...axis.axisLabel, margin: transposed ? 32 : 38 } }));
      exportOption.graphic = groupedBarMarkers(markerModel, displaySeries, settings, transposed, exportOption.grid, width, height);
    }
    const ok = await exportEChart({ getOption: () => exportOption, getWidth: () => width, getHeight: () => height }, {
      ...exportConfig, format: requested.format || exportConfig.format,
      fileName: exportConfig.fileName + nameRange + (lineMode ? '-line' : transposed ? '-vertical' : '-horizontal'), minWidth: width, maxWidth: width, minHeight: height, maxHeight: height,
      rasterizeSvg: true, pixelRatio: exportPixelRatio({ width, height }, requested.pixelRatio) });
    setExportStatus(ok ? '' : '导出失败，请重试。');
  } }], [exportConfig, suggestedSize, option, model, displaySeries, settings, transposed, lineMode, colorBlindFriendly, exportStatus, visibleExport]);
  const viewActions = useMemo(() => {
    if (!transposed || barStyleConfig.allowLine === false) return [];
    const next = lineMode ? 'bar' : 'line';
    const text = next === 'line' ? '折线图' : '柱状图';
    return [{
      id: 'chart-type', icon: 'bar', alternateIcon: 'line', alternateActive: next === 'line',
      text, label: '切换为' + text,
      onClick: () => { nativeRef.current?.setType(next); setSeriesMode(next); },
    }];
  }, [transposed, lineMode, barStyleConfig.allowLine]);
  const utilityActions = useMemo(() => [
    { id: 'restore', icon: 'restore', label: '恢复图表视图', onClick: () => { nativeRef.current?.restore(); setSeriesMode('bar'); setHiddenSeries([]); } },
  ], []);
  const frameActions = useMemo(() => [...actions, ...viewActions, ...utilityActions], [actions, viewActions, utilityActions]);
  useChartFrameActions(frameActions);
  const toolbar = <BarStyleToolbar option={base} preferences={preferences.values} config={{ ...barStyleConfig, featureLabel: model.featureLabel, paletteControl,
    allowOrientation: barStyleConfig.allowOrientation !== false, allowGroupMarkers: groupMarkersEnabled, allowGroupHover: true, allowValueZoom: true, lineMode }} onChange={preferences.update}
    onReset={() => { preferences.reset(); setHiddenSeries([]); setSeriesMode('bar'); }} />;
  return <>
    {frameToolbar ? createPortal(toolbar, frameToolbar) : toolbar}
    {!frameToolbar && <ChartFrameActionGroup actions={frameActions} />}
    {exportStatus && <p role="status">{exportStatus}</p>}
    {renderReadout?.(model, groupPalette)}
    <ZoomableChartViewport initialScale={initialScale} initialNavigationOpen={initialNavigationOpen} showNavigation={showNavigation} showZoomToolbar={showZoomToolbar} world={world} resetKey={model.items.map(item => item.id).join('|')} preview={preview} insets={insets}
      coordinateKey={transposed} remapCamera={remapCamera} toolbarTarget={toolbarTarget} navigationAxis={transposed ? 'x' : 'y'} navigationUnit={CATEGORY_SIZE}
      navigationBottomInset={transposed ? (settings.groupMarkers && !lineMode ? 152 : 136) : (settings.valueZoom === false ? 66 : 98)}
      extraRight={42} navigationDockBottom={2} renderFooter={renderFooter} footerProps={{ ...footerProps, transposed }}
      viewportHeight={viewportHeight ?? comparisonHeight({
        count: model.items.length, vertical: transposed, series: model.overlapSeries ? 1 : model.series.length, line: lineMode,
      })} ariaLabel={model.title || '条形图'}>
      {viewport => <NativeGroupedBarSurface {...viewport} alignedRange={alignedRange} nativeRef={nativeRef} model={model} option={option} settings={settings} transposed={transposed} lineMode={lineMode} onSelect={onSelect} selectedId={selectedId} colorBlindFriendly={colorBlindFriendly}
        onVisibleItemsChange={exportConfig.visibleOnly ? trackVisibleItems : undefined}
        hiddenSeries={hiddenSeries} onLegendChange={selected => setHiddenSeries(model.series.filter(series => selected[series.label] === false).map(series => series.key))} onToggleSeries={key => setHiddenSeries(current => current.includes(key) ? current.filter(value => value !== key) : [...current, key])} />}
    </ZoomableChartViewport>
    {showDataTable ? <ChartSupplement><ResultAction title="当前图表数据（只读）" summary={`${model.items.length} 个${model.featureLabel} · 当前排序与数值${barStyleConfig.suffix || ''}`} open={tableOpen} onOpenChange={setTableOpen}>
      {tableOpen && <ClientDataTable ariaLabel={`${model.featureLabel}图表原始数据，只读`} rows={tableRows}
        renderRow={row => <tr key={row.id}><td>{row.id}</td><td>{row.name}</td>{model.series.map(series => <td key={series.key}>{model.tableFormatValue ? model.tableFormatValue(row[series.key]) : row[series.key]}</td>)}</tr>}>
        <thead><tr><th>{model.featureLabel} ID</th><th>{model.nameColumn || '名称 / 分类'}</th>{model.series.map(series => <th key={series.key}>{series.label}{barStyleConfig.suffix ? `（${barStyleConfig.suffix}）` : ''}</th>)}</tr></thead>
      </ClientDataTable>}
    </ResultAction></ChartSupplement> : null}
  </>;
}
