import { useCallback, useMemo } from 'react';
import '../../shared/charts/echarts/HeatmapEChart';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import { scatterSelectionSeries } from '../../shared/charts/echarts/scatterSelection';
import useEChartContainerResize from '../../shared/charts/echarts/useEChartContainerResize';
import CollapsibleResultSection from '../../shared/charts/frame/CollapsibleResultSection';
import { numericHeatmapOption } from '../../shared/charts/heatmap/heatmapPresentation';
import { heatmapLabelStep } from '../../shared/charts/heatmap/heatmapGeometry';
import { applyChartExportSettings, exportEChart } from '../../shared/charts/export/chartExport';
import useChartExport from '../../shared/charts/export/useChartExport';
import { ecdfPoints } from '../../shared/charts/statistics/ecdfPoints';
import { escapeTooltipText } from '../../shared/lib/tooltipHtml';
import { formatAbundance, formatCorrelation, metricCount, metricValue } from './jointAssociationModel';
import { jointImageExportMenu } from './jointImageExport';
import JointMatrixRaster from './JointMatrixRaster';
import { MISSING_MATRIX_VALUE } from './jointHeatmapData';
import { JOINT_HEATMAP_FONT, JOINT_HEATMAP_GRID_MIN, JOINT_HEATMAP_SELECTION_STROKE,
  jointHeatmapCellAspect, jointHeatmapColors, jointHeatmapSelectionBox } from './jointHeatmapStyle';

const GROUPS = ['AD', 'NC'];
const MAT_LEFT = 200;
const UNAVAILABLE_CELL_VALUE = -3;
const PAIR_ZOOM = [{ xAxisIndex: 0 }, { yAxisIndex: 0 }].map(axis => ({
  ...axis, type: 'inside', filterMode: 'none', minSpan: 2,
  zoomOnMouseWheel: 'alt', moveOnMouseMove: 'alt', moveOnMouseWheel: false,
}));

function exportOption(option, title, note) {
  return { ...option, title: [{ text: title, subtext: note, left: 20, top: 14 }],
    grid: { ...option.grid, top: option.grid.top + 60 },
    legend: { ...option.legend, top: 66 }, dataZoom: undefined, toolbox: undefined, tooltip: { show: false } };
}

function matrixExportOption(data, metric, heatmapStyle, palette, selectedSpecies, selectedKo, size) {
  const { transposed, labels, values, borders, font } = heatmapStyle;
  const fontSize = JOINT_HEATMAP_FONT[font] || JOINT_HEATMAP_FONT.standard;
  const columns = transposed ? data.species : data.kos;
  const rows = transposed ? data.kos : data.species;
  const extent = metric.extent || 1;
  const speciesIndex = new Map(data.species.map((item, index) => [item.id, index]));
  const koIndex = new Map(data.kos.map((item, index) => [item.id, index]));
  const speciesName = id => data.species[speciesIndex.get(id)]?.name || id;
  const left = labels ? (transposed ? 94 : MAT_LEFT) : 22;
  const top = 118;
  const right = 28;
  const bottom = labels ? 105 : 24;
  const cellAspect = jointHeatmapCellAspect(heatmapStyle.cellAspect);
  const cellHeight = Math.min((size.width - left - right) / (columns.length * cellAspect), (size.height - top - bottom) / rows.length);
  const cellWidth = cellHeight * cellAspect;
  const label = { show: labels, fontSize, overflow: 'truncate' };
  const points = data.cells.map(cell => {
    const ko = koIndex.get(cell.koId), species = speciesIndex.get(cell.speciesId);
    return { value: [...(transposed ? [species, ko] : [ko, species]), metricValue(cell, metric.id) ?? UNAVAILABLE_CELL_VALUE] };
  });
  const selectedSpeciesIndex = speciesIndex.get(selectedSpecies), selectedKoIndex = koIndex.get(selectedKo);
  const [selectedColumn, selectedRow] = transposed ? [selectedSpeciesIndex, selectedKoIndex] : [selectedKoIndex, selectedSpeciesIndex];
  const selection = selectedColumn != null && selectedRow != null
    ? jointHeatmapSelectionBox(left + selectedColumn * cellWidth, top + selectedRow * cellHeight, cellWidth, cellHeight)
    : null;
  return numericHeatmapOption({
    title: [{ text: `物种与 KO · ${metric.title}`, subtext: `${data.runKey} · n=${data.sampleCount}`, left: 20, top: 14 }],
    grid: { left, top, width: cellWidth * columns.length, height: cellHeight * rows.length },
    xAxis: { type: 'category', data: columns.map(item => item.id), axisLabel: { ...label,
      width: transposed ? 110 : 66, rotate: 45, interval: heatmapLabelStep(cellWidth, 68) - 1,
      formatter: id => transposed ? speciesName(id) : id } },
    yAxis: { type: 'category', inverse: true, data: rows.map(item => item.id), axisLabel: { ...label,
      width: left - 8, interval: heatmapLabelStep(cellHeight, fontSize + 4) - 1, formatter: id => transposed ? id : speciesName(id) } },
    visualMap: { min: -extent, max: extent, dimension: 2, left, top: 75, calculable: false, unboundedRange: false,
      text: [`+${extent}`, `−${extent}`], inRange: { color: jointHeatmapColors(palette.colors, heatmapStyle.contrast) }, outOfRange: { color: '#d6dbe4' } },
    ...(selection && { graphic: [{ type: 'rect', shape: selection, silent: true, z: 10,
      style: { fill: 'none', ...JOINT_HEATMAP_SELECTION_STROKE } }] }),
    series: [{ type: 'heatmap', data: points, label: { show: values && cellWidth >= 4 * fontSize && cellHeight >= fontSize + 6,
      fontSize, color: '#172033', textBorderColor: '#fff', textBorderWidth: 2,
      formatter: ({ value }) => formatCorrelation(value[2] === UNAVAILABLE_CELL_VALUE ? null : value[2]) } }],
  }, { grid: borders && cellWidth >= JOINT_HEATMAP_GRID_MIN && cellHeight >= JOINT_HEATMAP_GRID_MIN });
}

export function JointMatrixPlot({ data, metric, selectedSpecies, selectedKo, onPairChange, viewKey, heatmapStyle, palette }) {
  const { exporting, runExport, status } = useChartExport();
  const matrix = useMemo(() => {
    const axes = { species: data.species.map(item => item.id), ko: data.kos.map(item => item.id) };
    const index = ids => new Map(ids.map((id, position) => [id, position]));
    const speciesIndex = index(axes.species), koIndex = index(axes.ko);
    const features = { species: new Map(data.species.map(item => [item.id, item])), ko: new Map(data.kos.map(item => [item.id, item])) };
    const size = axes.species.length * axes.ko.length;
    const values = new Int16Array(size).fill(MISSING_MATRIX_VALUE), details = new Array(size);
    for (const cell of data.cells) {
      const at = speciesIndex.get(cell.speciesId) * axes.ko.length + koIndex.get(cell.koId);
      const value = metricValue(cell, metric.id);
      if (value != null) values[at] = Math.round(value * 10000);
      details[at] = { value, coDetected: cell.coDetected, count: metricCount({ ...data, ...cell }, metric.id) };
    }
    return { axes, features, buffer: values.buffer, details };
  }, [data, metric.id]);
  const buildImageAction = useCallback(axes => ({
    id: 'export', icon: 'export', text: '导出图像', supportsCustomSize: true, disabled: exporting,
    ...jointImageExportMenu('导出关联矩阵', `导出当前显示的完整热图，共 ${axes.species.length} 个物种 × ${axes.ko.length} 个 KO。`),
    suggestedSize: { width: 1600, height: 1000 },
    onClick: (settings = {}) => runExport(() => {
      const speciesIds = new Set(axes.species), koIds = new Set(axes.ko);
      const displayed = axes === matrix.axes ? data : { ...data,
        species: data.species.filter(item => speciesIds.has(item.id)),
        kos: data.kos.filter(item => koIds.has(item.id)),
        cells: data.cells.filter(cell => speciesIds.has(cell.speciesId) && koIds.has(cell.koId)),
      };
      return exportEChart({}, applyChartExportSettings({
        fileName: 'joint-species-ko-matrix', rasterizeSvg: true,
        prepareOption: (_option, { size }) => matrixExportOption(displayed, metric, heatmapStyle, palette, selectedSpecies, selectedKo, size),
      }, { width: 1600, height: 1000, format: 'svg', ...settings }));
    }),
  }), [data, exporting, heatmapStyle, matrix.axes, metric, palette, runExport, selectedKo, selectedSpecies]);
  return <>
    {status === 'error' && <p role="status" className="joint-association-note">图像导出失败，请重试。</p>}
    <JointMatrixRaster {...matrix} metric={metric} viewKey={viewKey} onPairChange={onPairChange} heatmapStyle={heatmapStyle}
      palette={palette} selectedSpecies={selectedSpecies} selectedKo={selectedKo} buildImageAction={buildImageAction} />
  </>;
}

export function JointPairPlot({ data, view, log, scatter, onSampleSelect, focusedSample, speciesUnit, koUnit, viewKey, appearance, actions }) {
  const { colors, symbols, pointOpacity, showSampleLabel } = appearance;
  const chartResize = useEChartContainerResize();
  const ranked = view === 'ranks';
  const option = useMemo(() => {
    const axisTitle = label => log ? `log10(${label} + 1)` : label;
    const axis = (name, nameGap) => ({ type: 'value', min: 0, name, nameLocation: 'middle', nameGap,
      axisLabel: { formatter: formatAbundance, hideOverlap: true } });
    const common = { animation: false, grid: { left: 70, right: 24, top: 49, bottom: 52 },
      legend: { top: 9, type: 'scroll', itemWidth: 13, itemHeight: 9 }, dataZoom: PAIR_ZOOM,
      toolbox: { feature: { restore: {} } } };
    if (scatter) {
      const groups = GROUPS.map(group => ({ group, entries: scatter.entries.filter(({ point }) => point.group === group) }))
        .filter(({ entries }) => entries.length);
      const rankBounds = ranked ? { min: 1, max: Math.max(2, data.points.length) } : {};
      return {
        ...common, xAxis: { ...axis(ranked ? '物种丰度秩' : axisTitle(speciesUnit), 29), ...rankBounds },
        yAxis: { ...axis(ranked ? 'KO 丰度秩' : axisTitle(koUnit), 46), ...rankBounds },
        tooltip: { trigger: 'item', confine: true, renderMode: 'html', enterable: false, formatter: ({ data: { point, value, overlap } }) => {
          const lines = [`${point.sampleCode} · ${point.group}${point.batch != null ? ` · 批次 ${point.batch}` : ''}`];
          if (overlap.AD + overlap.NC > 1) lines.push(`该坐标重叠 ${overlap.AD + overlap.NC} 个样本（AD ${overlap.AD} · NC ${overlap.NC}）`);
          if (ranked) lines.push(`物种秩 ${value[0]} · KO 秩 ${value[1]}`);
          lines.push(`${speciesUnit} ${formatAbundance(point.speciesValue)}`, `${koUnit} ${formatAbundance(point.koValue)}`);
          return lines.map(escapeTooltipText).join('<br>');
        } },
        legend: { ...common.legend, data: groups.map(({ group, entries }) => `${group} · n=${entries.length}`) },
        series: groups.flatMap(({ group, entries }) => {
          const points = entries.map(({ point, value, overlap }) => ({ id: point.sampleCode, name: point.sampleCode, point, value, overlap }));
          const selected = points.find(point => point.id === focusedSample);
          return scatterSelectionSeries({ id: group, type: 'scatter', name: `${group} · n=${entries.length}`,
            cursor: onSampleSelect ? 'pointer' : 'default', symbol: symbols[group], symbolSize: 8,
            itemStyle: { opacity: pointOpacity / 100, color: colors[group] }, emphasis: { scale: 1.25, itemStyle: { opacity: 1 } },
            data: points }, selected, { color: colors[group], label: showSampleLabel ? selected?.id : undefined });
        }),
      };
    }
    const groupPoints = GROUPS.map(group => ({ group, points: data.points.filter(point => point.group === group) })).filter(item => item.points.length);
    const field = view === 'species' ? 'speciesValue' : 'koValue';
    return { ...common, xAxis: axis(axisTitle(view === 'species' ? speciesUnit : koUnit), 29),
      yAxis: { ...axis('累积样本比例（%）', 46), max: 100 },
      tooltip: { trigger: 'axis', confine: true, valueFormatter: value => Number.isFinite(value) ? `${value.toFixed(1)}%` : '—' },
      series: groupPoints.map(({ group, points }) => ({ type: 'line', step: 'end', showSymbol: false,
        name: `${group} · n=${points.length}`, data: ecdfPoints(points.map(point => ({ value: point[field] })), log),
        itemStyle: { color: colors[group] }, lineStyle: { width: 2, color: colors[group], type: group === 'AD' ? 'solid' : 'dashed' } })),
    };
  }, [colors, data.points, focusedSample, koUnit, log, onSampleSelect, pointOpacity, ranked, scatter, showSampleLabel, speciesUnit, symbols, view]);
  const title = scatter ? (ranked ? '配对样本丰度秩散点图' : '配对样本散点图') : `${view === 'species' ? '物种' : 'KO'}分组累积分布`;
  const includedCount = scatter?.entries.length ?? data.sampleCount;
  const detectedOnly = Boolean(scatter?.detectedOnly);
  const exportConfig = useMemo(() => ({ fileName: `joint-paired-${view}`, minWidth: 760, minHeight: 520,
    menu: jointImageExportMenu(`导出${title}`, `导出图中 ${includedCount} 个样本${detectedOnly ? '（仅共同检出）' : ''}。`),
    buildOption: () => exportOption(option, title,
    `${data.species.name} × ${data.ko.id} · ${data.runKey} · n=${includedCount}${detectedOnly ? '（仅共同检出）' : ''}`) }),
  [data.ko.id, data.runKey, data.species.name, detectedOnly, includedCount, option, title, view]);
  const events = useMemo(() => ({ click: event => {
    if (event.componentType === 'series' && event.data?.point) {
      const code = event.data.point.sampleCode;
      onSampleSelect?.(code === focusedSample ? null : code);
    }
  } }), [focusedSample, onSampleSelect]);
  return <CollapsibleResultSection title={title} collapsible={false} stackStyleControls={Boolean(scatter)} className="joint-pair-plot" actions={actions}>
    <CartesianEChart key={`${viewKey}:${view}:${log}:${detectedOnly}`} option={option} replaceMerge={['series']} {...chartResize}
      frameActions showDataTable={false} ariaLabel={title} exportConfig={exportConfig} onEvents={events} style={{ height: scatter ? 'clamp(338px, 44dvh, 510px)' : 'clamp(338px, 38dvh, 420px)' }} />
  </CollapsibleResultSection>;
}
