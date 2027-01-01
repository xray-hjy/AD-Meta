import { memo, useId, useMemo, useRef, useState } from 'react';
import '../../../shared/charts/echarts/HeatmapEChart'; // Register the heatmap renderer for isolated exports.
import NumericHeatmapViewport from '../../../shared/charts/heatmap/NumericHeatmapViewport';
import { HeatmapScale, HeatmapTooltip } from '../../../shared/charts/heatmap/HeatmapSurface';
import { createHeatmapColorScale } from '../../../shared/charts/heatmap/heatmapPresentation';
import { createHeatmapPreview } from '../../../shared/charts/heatmap/heatmapPreview';
import { HEATMAP_CELL_GRID, heatmapGridPath } from '../../../shared/charts/heatmap/heatmapCellStyle';
import { heatmapLabelStep } from '../../../shared/charts/heatmap/heatmapGeometry';
import { useChartFrameActions } from '../../../shared/charts/frame/ChartFrameActionsContext';
import { exportEChart } from '../../../shared/charts/export/chartExport';
import useChartExport from '../../../shared/charts/export/useChartExport';
import { buildMagHeatmapOption, HEATMAP_STYLE_DEFAULTS, heatmapColors } from './magHeatmapOption';
import HeatmapTransposeMotion from './HeatmapTransposeMotion';
import { CELL_W, CELL_H, sourceCell } from './magHeatmapGeometry';
import { chartTextMetrics, shortenChartLabel } from '../../../shared/charts/appearance/chartLabel';
import { dendrogramSegments, heatmapTrees, treeMaximum, TREE_DEPTH, TREE_SPACE } from './magDendrogram';
import './mag-heatmap.css';

const number = value => value == null || !Number.isFinite(value) ? '缺失' : Number(value).toLocaleString('en-US', { maximumSignificantDigits: 4 });
const shortMag = id => id.replace(/__(CRR\d+)_cleanbin_/, ' · ');
const ROW_LABEL_MAX_WIDTH = 248;
const ROW_LABEL_GAP = 8;
const LEFT_PADDING = 4;

export function heatmapRenderModel(data, preferences) {
  const style = { ...HEATMAP_STYLE_DEFAULTS, ...preferences };
  // Reuse the export option's scientific color domain and annotation semantics.
  const option = buildMagHeatmapOption(data, { ...style, transposed: false, borders: false }, { count: 0 });
  const z = data.settings?.colorMode === 'rowZ';
  const colors = heatmapColors(style, z);
  const { min, max } = option.visualMap[0];
  const color = createHeatmapColorScale({ colors, min, max });
  const display = data.displayValues || data.values.map(row => row.map(value => value == null ? null : Math.log10(1 + value)));
  const constant = new Set(data.constantMagIds || []);
  const fills = display.map(row => row.map((value, y) => value == null || !Number.isFinite(value) ? '#8f929b'
    : z && constant.has(data.magIds[y]) ? colors[8] : color(value)));
  return { data, style, z, min, max, colors, display, fills, constant,
    features: new Map((data.features || []).map(row => [row.magId, row])),
    annotations: option.yAxis[1]?.data || [], annotationCells: option.series[1]?.data || [] };
}

const HeatmapSurface = memo(function HeatmapSurface({ model, transposed, rowAxis, image, camera, plot, dimensions, visible, panMode, onSelect }) {
  const uid = useId().replace(/:/g, '');
  const [hover, setHover] = useState(null);
  const surfaceRef = useRef(null), matrixRef = useRef(null), movingRef = useRef(false);
  const { data, style } = model;
  const trees = heatmapTrees(data, { ...style, transposed });
  const xCount = transposed ? data.magIds.length : data.samples.length, yCount = transposed ? data.samples.length : data.magIds.length;
  const xStart = Math.max(0, Math.floor(visible.x / CELL_W) - 1), xEnd = Math.min(xCount, Math.ceil((visible.x + visible.width) / CELL_W) + 1);
  const yStart = Math.max(0, Math.floor(visible.y / CELL_H) - 1), yEnd = Math.min(yCount, Math.ceil((visible.y + visible.height) / CELL_H) + 1);
  const sampleStart = transposed ? yStart : xStart, sampleEnd = transposed ? yEnd : xEnd;
  const magStart = transposed ? xStart : yStart, magEnd = transposed ? xEnd : yEnd;
  // Group equal-color cells into vector paths instead of creating one SVG DOM node per cell.
  const paths = useMemo(() => {
    const groups = new Map();
    for (let x = sampleStart; x < sampleEnd; x++) for (let y = magStart; y < magEnd;) {
      const fill = model.fills[x][y];
      let end = y + 1;
      while (end < magEnd && model.fills[x][end] === fill) end++;
      if (!groups.has(fill)) groups.set(fill, []);
      groups.get(fill).push(`M${x * CELL_W},${y * CELL_H}h${CELL_W}v${(end - y) * CELL_H}h-${CELL_W}Z`);
      y = end;
    }
    return Array.from(groups, ([fill, commands]) => ({ fill, d: commands.join('') }));
  }, [model, sampleStart, sampleEnd, magStart, magEnd]);
  const cellWidth = CELL_W * camera.k, cellHeight = CELL_H * camera.k;
  const gridPath = style.borders ? heatmapGridPath({
    x: camera.x + xStart * cellWidth, y: camera.y + yStart * cellHeight,
    width: (xEnd - xStart) * cellWidth, height: (yEnd - yStart) * cellHeight,
    xEdges: cellWidth >= 2 ? Array.from({ length: Math.max(0, xEnd - xStart - 1) }, (_, index) => camera.x + (xStart + index + 1) * cellWidth) : [],
    yEdges: cellHeight >= 2 ? Array.from({ length: Math.max(0, yEnd - yStart - 1) }, (_, index) => camera.y + (yStart + index + 1) * cellHeight) : [],
    snap: true,
  }) : '';
  const { fontSize, labels: rowLabels, measure, annotationWidth } = rowAxis;
  const columnMetrics = useMemo(() => chartTextMetrics(fontSize - 1), [fontSize]);
  const rowStep = heatmapLabelStep(cellHeight, fontSize + 4);
  const columnStep = heatmapLabelStep(cellWidth, 68);
  const rows = [], columns = [];
  for (let y = Math.ceil(yStart / rowStep) * rowStep; y < yEnd; y += rowStep) {
    const center = camera.y + (y + .5) * CELL_H * camera.k;
    if (center >= plot.top && center <= plot.top + plot.height) rows.push(y);
  }
  for (let x = Math.ceil(xStart / columnStep) * columnStep; x < xEnd; x += columnStep) columns.push(x);
  const locate = event => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - bounds.left, py = event.clientY - bounds.top;
    const x = Math.floor((px - camera.x) / (CELL_W * camera.k)), y = Math.floor((py - camera.y) / (CELL_H * camera.k));
    return px >= plot.left && px <= plot.left + plot.width && py >= plot.top && py <= plot.top + plot.height
      && x >= 0 && x < xCount && y >= 0 && y < yCount ? { x, y, px, py, ...sourceCell(x, y, transposed) } : null;
  };
  const active = hover && hover.camera === camera && hover.transposed === transposed && !panMode ? hover : null;
  const sample = active ? data.samples[active.sample] : null, id = active ? data.magIds[active.mag] : null;
  const boundary = data.settings?.sampleOrder !== 'cluster' ? data.samples.findIndex((s, i) => i > 0 && s.disease !== data.samples[i - 1].disease) : -1;
  // Anchor the legend and annotation names to the visible matrix, which may
  // be centered inside the plot when the complete matrix is fitted.
  const matrixLeft = Math.max(plot.left, camera.x);
  const matrixTop = Math.max(plot.top, camera.y);
  const headerOffset = matrixTop - plot.top;
  const rowLabelX = matrixLeft - annotationWidth - (trees.left.length ? TREE_SPACE : 0) - ROW_LABEL_GAP;
  const legendWidth = Math.min(140, Math.max(60, dimensions.width - 148));
  const legendLeft = Math.max(6, Math.min(matrixLeft, dimensions.width - legendWidth - 142));
  const axisBottom = Math.min(plot.top + plot.height, camera.y + yCount * CELL_H * camera.k);
  const columnLabelBottom = Math.min(axisBottom + 90, dimensions.height - 8);
  const view = useMemo(() => ({ data, transposed, image, camera: { x: camera.x, y: camera.y, k: camera.k }, plot, dimensions,
    visible: { x: visible.x, y: visible.y, width: visible.width, height: visible.height } }),
    [data, transposed, image, camera.x, camera.y, camera.k, plot, dimensions, visible.x, visible.y, visible.width, visible.height]);
  const magLabel = index => {
    const id = data.magIds[index], taxonomy = model.features.get(id)?.taxonomyName;
    return `${taxonomy ? `${taxonomy} · ` : ''}${shortMag(id)}`;
  };
  return <>
    <svg ref={surfaceRef} className="mag-heatmap-svg" role="img" aria-label={`MAG 热图，完整集合 ${data.magIds.length} 个 MAG、${data.samples.length} 个样本；横轴 ${transposed ? 'MAG' : '样本'}，纵轴 ${transposed ? '样本' : 'MAG'}`}
      data-renderer="svg" data-transposed={transposed} data-visible-cells={(xEnd - xStart) * (yEnd - yStart)} data-total-rows={yCount}
      onMouseMove={event => { const point = event.buttons || movingRef.current ? null : locate(event); setHover(point ? { ...point, camera, transposed } : null); }}
      onMouseLeave={() => setHover(null)} onClick={event => { const point = locate(event); if (point && !movingRef.current && !panMode && !event.altKey) onSelect?.(data.magIds[point.mag]); }}>
      <defs>
        <clipPath id={`${uid}-plot`}><rect x={plot.left} y={plot.top} width={plot.width} height={plot.height} /></clipPath>
        <clipPath id={`${uid}-rows`}><rect x="0" y={plot.top - fontSize} width={rowLabelX + 3} height={plot.height + fontSize * 2} /></clipPath>
        <clipPath id={`${uid}-tree-top`}><rect x={plot.left} y={matrixTop - TREE_SPACE} width={plot.width} height={TREE_SPACE} /></clipPath>
        <clipPath id={`${uid}-tree-left`}><rect x={matrixLeft - annotationWidth - TREE_SPACE} y={plot.top}
          width={TREE_SPACE} height={plot.height} /></clipPath>
        <clipPath id={`${uid}-annotations`}><rect x={transposed ? matrixLeft - annotationWidth : plot.left} y={transposed ? plot.top : headerOffset + 43}
          width={transposed ? model.annotations.length * 14 : plot.width} height={transposed ? plot.height : model.annotations.length * 14} /></clipPath>
      </defs>
      <g className="mag-heatmap-color-legend">
        <HeatmapScale x={legendLeft} width={legendWidth} y={headerOffset + 8} colors={model.colors} min={model.min} max={model.max} format={number}
          center={model.z ? 0 : undefined} tickPlacement="side" label={model.z ? '按 MAG 标准化 Z-score' : 'log10(1 + 丰度%)'} />
      </g>
      <g className="mag-heatmap-annotations" clipPath={`url(#${uid}-annotations)`}>{model.annotationCells.filter(cell => cell.value[0] >= (transposed ? yStart : xStart) && cell.value[0] < (transposed ? yEnd : xEnd)).map(cell => {
        const [x, y] = cell.value;
        return <rect key={`${x}-${y}`} x={transposed ? matrixLeft - annotationWidth + y * 14 : camera.x + x * CELL_W * camera.k}
          y={transposed ? camera.y + x * CELL_H * camera.k : headerOffset + 43 + y * 14} width={transposed ? 12 : CELL_W * camera.k + .2}
          height={transposed ? CELL_H * camera.k + .2 : 12} fill={cell.itemStyle.color} />;
      })}</g>
      {model.annotations.map((label, y) => <text key={label} x={transposed ? matrixLeft - annotationWidth + y * 14 + 6 : matrixLeft - 7}
        y={transposed ? matrixTop - 5 : headerOffset + 49 + y * 14} dominantBaseline={transposed ? 'auto' : 'middle'} textAnchor={transposed ? 'start' : 'end'}
        transform={transposed ? `rotate(-90 ${matrixLeft - annotationWidth + y * 14 + 6} ${matrixTop - 5})` : undefined}
        fontSize="9" fill="currentColor">{label}</text>)}
      {['top', 'left'].map(orientation => {
        const ids = orientation === 'top' ? (transposed ? data.magIds : data.samples.map(s => s.sampleId))
          : (transposed ? data.samples.map(s => s.sampleId) : data.magIds);
        const center = i => orientation === 'top' ? camera.x + (i + .5) * CELL_W * camera.k : camera.y + (i + .5) * CELL_H * camera.k;
        const baseline = orientation === 'top' ? matrixTop - 8 : matrixLeft - annotationWidth - 8;
        const maxDistance = treeMaximum(trees[orientation]);
        return trees[orientation].length ? <g key={orientation} className={`mag-heatmap-dendrogram mag-heatmap-dendrogram--${orientation}`}
          data-axis={orientation === 'top' ? (transposed ? 'MAG' : 'sample') : (transposed ? 'sample' : 'MAG')}
          clipPath={`url(#${uid}-tree-${orientation})`} fill="none" stroke="#64748b" strokeWidth="1" pointerEvents="none">
          {trees[orientation].map((tree, group) => <g key={group} data-group={tree.group || 'MAG'}>
            {dendrogramSegments(tree, ids, { orientation, center, baseline, depth: TREE_DEPTH, maxDistance }).map(segment =>
              <polyline key={segment.id} points={segment.points.map(point => point.join(',')).join(' ')}>
                <title>{tree.group && tree.group !== 'all' ? `${tree.group} · ` : ''}{segment.size} 个对象合并 · 欧氏距离 {number(segment.distance)}</title>
              </polyline>)}
          </g>)}
        </g> : null;
      })}
      <g ref={matrixRef} clipPath={`url(#${uid}-plot)`}>
        <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.k})`}>
          <g transform={transposed ? `matrix(0 ${CELL_H / CELL_W} ${CELL_W / CELL_H} 0 0 0)` : undefined}>
          {paths.map(path => <path key={path.fill} {...path} shapeRendering="crispEdges" />)}
          </g>
        </g>
        {gridPath && <path data-heatmap-grid-lines="" d={gridPath} fill="none" stroke={HEATMAP_CELL_GRID.borderColor} strokeWidth="1" pointerEvents="none" />}
        {boundary > 0 && <line x1={camera.x + (transposed ? 0 : boundary) * cellWidth} x2={camera.x + (transposed ? xCount : boundary) * cellWidth}
          y1={camera.y + (transposed ? boundary : 0) * cellHeight} y2={camera.y + (transposed ? boundary : yCount) * cellHeight}
          stroke="#586677" strokeDasharray="4 3" pointerEvents="none" />}
        {active && <rect x={camera.x + active.x * CELL_W * camera.k} y={camera.y + active.y * CELL_H * camera.k}
          width={CELL_W * camera.k} height={CELL_H * camera.k} fill="none" stroke="var(--color-text-main)" />}
      </g>
      {style.labels && <><g className="mag-heatmap-row-labels" clipPath={`url(#${uid}-rows)`}>{rows.map(y => {
        const full = rowLabels[y];
        return <text key={y} x={rowLabelX} y={camera.y + (y + .5) * CELL_H * camera.k} dominantBaseline="middle" textAnchor="end" fill="currentColor" fontSize={fontSize}>
          <title>{full}</title>{shortenChartLabel(full, rowLabelX - LEFT_PADDING, measure)}</text>;
      })}</g><g className="mag-heatmap-column-labels">{columns.map(x => {
        const px = camera.x + (x + .5) * CELL_W * camera.k, py = axisBottom + 15;
        if (px < plot.left || px > plot.left + plot.width) return null;
        const full = transposed ? magLabel(x) : data.samples[x].sampleId;
        // Account for the 45° rotation, glyph ascent/descent and the right edge.
        // Trim the string itself rather than slicing glyphs with an SVG clip.
        const available = Math.min((columnLabelBottom - py - 4) * Math.SQRT2 - columnMetrics.descent,
          (plot.left + plot.width - px - 4) * Math.SQRT2 - columnMetrics.ascent);
        const text = shortenChartLabel(full, available, columnMetrics.measure);
        if (!text) return null;
        return <text key={x} x={px} y={py} transform={`rotate(45 ${px} ${py})`} fill="currentColor" fontSize={fontSize - 1}>
          <title>{full}</title>{text}</text>;
      })}</g></>}
    </svg>
    {active && <HeatmapTooltip style={{ left: Math.max(4, Math.min(active.px + 14, dimensions.width - 365)), top: Math.max(4, Math.min(active.py + 14, dimensions.height - 190)) }}>
      <strong>{sample.sampleId} · {sample.disease} · Batch {sample.batch}</strong>
      年龄 {sample.age ?? '—'} · 性别 {sample.gender ?? '—'}<br />{id}<br />{model.features.get(id)?.taxonomyName}<br />
      原始丰度 {number(data.values[active.sample][active.mag])}{data.values[active.sample][active.mag] == null ? '' : '%'}<br />{model.z ? '按 MAG 标准化 Z-score' : 'log10(1 + 丰度%)'} {number(model.display[active.sample][active.mag])}{model.constant.has(id) && model.z ? '（无变异）' : ''}<br />点击查看该 MAG 分布与证据
    </HeatmapTooltip>}
    <HeatmapTransposeMotion view={view} surfaceRef={surfaceRef} matrixRef={matrixRef} movingRef={movingRef} />
  </>;
});

export default function MagZoomableHeatmap({ data, heatmapStyle, exportConfig, onSelect, toolbarTarget }) {
  const { status, exporting, runExport } = useChartExport();
  const exportStatus = { exporting: '正在导出完整矩阵…', success: '完整矩阵已导出', error: '导出失败，请重试或选择 SVG 格式' }[status];
  const { palette, divergingPalette, annotations, demographics, labels, borders, dendrograms, font } = { ...HEATMAP_STYLE_DEFAULTS, ...heatmapStyle };
  const transposed = Boolean(heatmapStyle?.transposed);
  const visualStyle = useMemo(() => ({ palette, divergingPalette, annotations, demographics, labels, borders, dendrograms, font }),
    [palette, divergingPalette, annotations, demographics, labels, borders, dendrograms, font]);
  const model = useMemo(() => heatmapRenderModel(data, visualStyle), [data, visualStyle]);
  const previews = useMemo(() => [createHeatmapPreview(model.fills, { transposed: true }), createHeatmapPreview(model.fills)], [model.fills]);
  const preview = previews[transposed ? 1 : 0];
  const world = useMemo(() => ({ width: (transposed ? data.magIds.length : data.samples.length) * CELL_W,
    height: (transposed ? data.samples.length : data.magIds.length) * CELL_H }), [data.samples.length, data.magIds.length, transposed]);
  const rowAxis = useMemo(() => {
    const trees = heatmapTrees(data, { ...model.style, transposed });
    const fontSize = { small: 9, standard: 11, large: 13 }[font] || 11;
    const { measure } = chartTextMetrics(fontSize);
    const rowLabels = transposed ? data.samples.map(sample => sample.sampleId) : data.magIds.map(id => {
      const taxonomy = model.features.get(id)?.taxonomyName;
      return taxonomy ? `${taxonomy} · ${shortMag(id)}` : shortMag(id);
    });
    const labelWidth = labels ? Math.min(ROW_LABEL_MAX_WIDTH, Math.max(0, ...rowLabels.map(measure))) : 0;
    const annotationWidth = transposed && model.annotations.length ? model.annotations.length * 14 + 8 : 0;
    const headingWidth = !transposed && model.annotations.length
      ? Math.max(...model.annotations.map(chartTextMetrics(9).measure)) + ROW_LABEL_GAP : 0;
    return { fontSize, labels: rowLabels, measure, annotationWidth, insets: {
      left: Math.ceil(LEFT_PADDING + Math.max(headingWidth, labelWidth + ROW_LABEL_GAP + annotationWidth + (trees.left.length ? TREE_SPACE : 0))),
      top: (transposed ? 61 : 61 + model.annotations.length * 14) + (trees.top.length ? TREE_SPACE : 0),
    } };
  }, [data, model, font, labels, transposed]);
  const actions = useMemo(() => [{ id: 'export', icon: 'export', label: exportConfig.title, disabled: exporting,
    onClick: () => runExport(() => {
      // Supply the full sample axis to the shared export size calculation, independently of the camera.
      return exportEChart({ getWidth: () => 0, getHeight: () => 0,
        getOption: () => ({ xAxis: { data: transposed ? data.magIds : data.samples.map(sample => sample.sampleId) } }) }, exportConfig);
    }) }], [exportConfig, data.samples, data.magIds, transposed, exporting, runExport]);
  useChartFrameActions(actions);
  // Keep space for the axes and navigation even with a single visible row.
  const bottomInset = labels ? 95 : 16;
  // Fit the matrix to the measured plot width before reserving vertical space.
  // Keep a small usable area for zooming into matrices with very few rows.
  const minimumHeight = rowAxis.insets.top + bottomInset + 112;
  // Short cohorts can be both narrow and shallow. Fitting to width alone overstates their height.
  const maximumHeight = Math.min(720, Math.max(420, rowAxis.insets.top + bottomInset + world.height));
  // Style edits and folding preserve the camera; a new matrix/order resets it.
  const resetKey = `${data.projectionFingerprint || ''}:${data.magIds.join('|')}:${data.samples.map(s => s.sampleId).join('|')}`;
  return <>
    {exportStatus && <p className="mag-muted" role="status">{exportStatus}</p>}
    <NumericHeatmapViewport
      viewportHeight={null} minimumViewportHeight={minimumHeight} maximumViewportHeight={maximumHeight}
      palette={model.z ? divergingPalette : palette} grid={borders}
      world={world} resetKey={resetKey} preview={preview.url} insets={rowAxis.insets} toolbarTarget={toolbarTarget}
      navigationBottomInset={bottomInset} transposed={transposed} ariaLabel="MAG 热图">
      {viewport => <HeatmapSurface {...viewport} model={model} transposed={transposed} rowAxis={rowAxis} image={preview.image} onSelect={onSelect} />}
    </NumericHeatmapViewport>
  </>;
}
