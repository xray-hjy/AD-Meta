import { rowViewport } from '../../shared/charts/viewport/plotHeight';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { rgb, scaleLinear } from 'd3';
import { chartTextMetrics, shortenChartLabel } from '../../shared/charts/appearance/chartLabel';
import { HEATMAP_CELL_GRID } from '../../shared/charts/heatmap/heatmapCellStyle';
import NumericHeatmapViewport from '../../shared/charts/heatmap/NumericHeatmapViewport';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import { HeatmapScale, HeatmapTooltip } from '../../shared/charts/heatmap/HeatmapSurface';
import { heatmapLabelStep, transposeCellCamera } from '../../shared/charts/heatmap/heatmapGeometry';
import { useChartFrameActions } from '../../shared/charts/frame/ChartFrameActionsContext';
import { downloadBlob } from '../../shared/lib/download';
import { formatCorrelation } from './jointAssociationModel';
import { JOINT_HEATMAP_FONT, JOINT_HEATMAP_GRID_MIN, JOINT_HEATMAP_SELECTION_STROKE,
  jointHeatmapAxisLabel, jointHeatmapCellAspect, jointHeatmapColors, jointHeatmapSelectionBox } from './jointHeatmapStyle';
import { hideEmptyHeatmapAxes, MISSING_MATRIX_VALUE } from './jointHeatmapData';

const TILE = 512;
const CELL_HEIGHT = 16;

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function createTiles(values, width, height, colors, extent, transposed) {
  const color = scaleLinear().domain(colors.map((_, index) => -extent + 2 * extent * index / (colors.length - 1)))
    .range(colors).clamp(true);
  const lookup = new Uint32Array(65536);
  function pack({ r, g, b }) { return (255 << 24) | (b << 16) | (g << 8) | r; }
  lookup[0] = pack(rgb('#d6dbe4'));
  for (let value = -extent * 10000; value <= extent * 10000; value += 1) {
    lookup[value + 32768] = pack(rgb(color(value / 10000)));
  }
  const tiles = [];
  for (let y = 0; y < height; y += TILE) {
    for (let x = 0; x < width; x += TILE) {
      const canvas = createCanvas(Math.min(TILE, width - x), Math.min(TILE, height - y));
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(canvas.width, canvas.height);
      const pixels = new Uint32Array(image.data.buffer);
      const stride = transposed ? height : 1;
      for (let row = 0; row < canvas.height; row += 1) {
        const source = transposed ? x * height + y + row : (y + row) * width + x;
        for (let column = 0; column < canvas.width; column += 1) {
          pixels[row * canvas.width + column] = lookup[values[source + column * stride] + 32768];
        }
      }
      ctx.putImageData(image, 0, 0);
      tiles.push({ x, y, canvas });
    }
  }
  return tiles;
}

function composite(tiles, width, height, scaleX, scaleY = scaleX) {
  const canvas = createCanvas(Math.ceil(width * scaleX), Math.ceil(height * scaleY));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = scaleX < 1 || scaleY < 1;
  ctx.scale(scaleX, scaleY);
  for (const tile of tiles) ctx.drawImage(tile.canvas, tile.x, tile.y);
  return canvas;
}

function RasterViewport({ tiles, axes, values, features, metric, colors, details, selectedSpecies, selectedKo,
  onPairChange, world, dimensions, camera, plot, visible, panMode, heatmapStyle }) {
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  const speciesIds = axes.species;
  const koIds = axes.ko;
  const { transposed, labels, borders, values: showValues, font } = heatmapStyle;
  const fontSize = JOINT_HEATMAP_FONT[font] || JOINT_HEATMAP_FONT.standard;
  const columnIds = transposed ? speciesIds : koIds;
  const rowIds = transposed ? koIds : speciesIds;
  const unitWidth = world.width / columnIds.length;
  const unitHeight = world.height / rowIds.length;
  const cellWidth = unitWidth * camera.k;
  const cellHeight = unitHeight * camera.k;
  const columnMetrics = useMemo(() => chartTextMetrics(fontSize - 1), [fontSize]);
  const rowMetrics = useMemo(() => chartTextMetrics(fontSize), [fontSize]);
  const firstCol = Math.floor(visible.x / unitWidth), firstRow = Math.floor(visible.y / unitHeight);
  const lastCol = Math.min(columnIds.length, Math.ceil((visible.x + visible.width) / unitWidth));
  const lastRow = Math.min(rowIds.length, Math.ceil((visible.y + visible.height) / unitHeight));
  const matrixLeft = Math.max(plot.left, camera.x);
  const matrixTop = Math.max(plot.top, camera.y);
  const axisBottom = Math.min(plot.top + plot.height, camera.y + rowIds.length * cellHeight);
  const selectedColumn = columnIds.indexOf(transposed ? selectedSpecies : selectedKo);
  const selectedRow = rowIds.indexOf(transposed ? selectedKo : selectedSpecies);
  useLayoutEffect(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = ref.current.getContext('2d');
    const width = Math.round(dimensions.width * dpr), height = Math.round(dimensions.height * dpr);
    if (ref.current.width !== width || ref.current.height !== height) {
      ref.current.width = width;
      ref.current.height = height;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, dimensions.width, dimensions.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.left, plot.top, plot.width, plot.height);
    ctx.clip();
    ctx.imageSmoothingEnabled = cellWidth < 1 && cellHeight < 1;
    for (const { x, y, canvas } of tiles) {
      if ((x + canvas.width) * unitWidth < visible.x || x * unitWidth > visible.x + visible.width
        || (y + canvas.height) * unitHeight < visible.y || y * unitHeight > visible.y + visible.height) continue;
      ctx.drawImage(canvas, camera.x + x * cellWidth, camera.y + y * cellHeight,
        canvas.width * cellWidth, canvas.height * cellHeight);
    }
    if (borders && cellWidth >= JOINT_HEATMAP_GRID_MIN && cellHeight >= JOINT_HEATMAP_GRID_MIN) {
      ctx.strokeStyle = HEATMAP_CELL_GRID.borderColor;
      ctx.lineWidth = HEATMAP_CELL_GRID.borderWidth;
      ctx.beginPath();
      for (let col = firstCol + 1; col < lastCol; col += 1) {
        const x = camera.x + col * cellWidth;
        ctx.moveTo(x, camera.y);
        ctx.lineTo(x, camera.y + rowIds.length * cellHeight);
      }
      for (let row = firstRow + 1; row < lastRow; row += 1) {
        const y = camera.y + row * cellHeight;
        ctx.moveTo(camera.x, y);
        ctx.lineTo(camera.x + columnIds.length * cellWidth, y);
      }
      ctx.stroke();
    }
    ctx.font = `${fontSize}px sans-serif`;
    ctx.textBaseline = 'middle';
    if (showValues && cellHeight >= fontSize + 6 && cellWidth >= 4 * fontSize) {
      ctx.textAlign = 'center';
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff';
      ctx.fillStyle = '#172033';
      for (let row = firstRow; row < lastRow; row += 1) {
        for (let col = firstCol; col < lastCol; col += 1) {
          const value = values[transposed ? col * koIds.length + row : row * koIds.length + col];
          const caption = value === MISSING_MATRIX_VALUE ? '—' : formatCorrelation(value / 10000);
          const x = camera.x + (col + .5) * cellWidth, y = camera.y + (row + .5) * cellHeight;
          ctx.strokeText(caption, x, y);
          ctx.fillText(caption, x, y);
        }
      }
    }
    if (selectedColumn >= firstCol && selectedColumn < lastCol && selectedRow >= firstRow && selectedRow < lastRow) {
      const x = camera.x + selectedColumn * cellWidth, y = camera.y + selectedRow * cellHeight;
      const box = jointHeatmapSelectionBox(x, y, cellWidth, cellHeight);
      ctx.strokeStyle = JOINT_HEATMAP_SELECTION_STROKE.stroke;
      ctx.lineWidth = JOINT_HEATMAP_SELECTION_STROKE.lineWidth;
      ctx.strokeRect(box.x, box.y, box.width, box.height);
    }
    ctx.restore();
  }, [borders, camera, cellHeight, cellWidth, columnIds.length, dimensions, firstCol, firstRow, fontSize, koIds.length, lastCol, lastRow,
    plot, rowIds.length, selectedColumn, selectedRow, showValues, tiles, transposed, unitHeight, unitWidth, values, visible]);

  function axisLabels(ids, first, last, step, render) {
    const result = [];
    for (let i = Math.ceil(first / step) * step; i < last; i += step) result.push(render(ids[i], i));
    return result;
  }

  function point(event) {
    const bounds = ref.current.getBoundingClientRect();
    const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
    if (x < plot.left || y < plot.top || x > plot.left + plot.width || y > plot.top + plot.height) return null;
    const col = Math.floor((x - camera.x) / cellWidth), row = Math.floor((y - camera.y) / cellHeight);
    if (col < 0 || row < 0 || col >= columnIds.length || row >= rowIds.length) return null;
    const speciesIndex = transposed ? col : row, koIndex = transposed ? row : col;
    const index = speciesIndex * koIds.length + koIndex;
    return { speciesId: speciesIds[speciesIndex], koId: koIds[koIndex], value: values[index], index, camera, x, y, transposed };
  }
  const active = hover?.camera === camera && hover.transposed === transposed && !panMode ? hover : null;
  const detail = active && details?.[active.index];
  const extent = metric.extent || 1;
  return <>
    <canvas ref={ref} className="joint-matrix-raster" role="img" aria-label={`完整关联热图 · ${jointHeatmapAxisLabel(transposed)}`}
      onPointerMove={event => setHover(event.buttons || panMode ? null : point(event))} onPointerLeave={() => setHover(null)}
      onClick={event => {
        const cell = point(event);
        if (cell && !panMode && !event.altKey) onPairChange({ speciesId: cell.speciesId, koId: cell.koId });
      }} />
    <svg className="joint-matrix-axes" aria-hidden="true">
      <HeatmapScale x={matrixLeft} y={matrixTop - 45} width={Math.min(140, plot.width * .58)} colors={colors}
        min={-extent} max={extent} center={0} minLabel={`−${extent}`} maxLabel={`+${extent}`}
        tickPlacement="side" label={plot.width >= 330 ? metric.title : ''} />
      {labels && <>
        <g className="joint-matrix-row-labels" textAnchor="end" dominantBaseline="central" fontSize={fontSize}>
          {axisLabels(rowIds, firstRow, lastRow, heatmapLabelStep(cellHeight, fontSize + 4), (id, i) => {
            const y = camera.y + (i + .5) * cellHeight;
            const full = transposed ? id : features.species.get(id)?.name || id;
            const label = shortenChartLabel(full, matrixLeft - 12, rowMetrics.measure);
            return label && y >= plot.top && y <= axisBottom
              ? <text key={id} x={matrixLeft - 8} y={y}><title>{full}</title>{label}</text> : null;
          })}
        </g>
        <g className="joint-matrix-column-labels" fontSize={fontSize - 1}>
          {axisLabels(columnIds, firstCol, lastCol, heatmapLabelStep(cellWidth, 68), (id, i) => {
            const x = camera.x + (i + .5) * cellWidth, y = axisBottom + 15;
            const full = transposed ? features.species.get(id)?.name || id : id;
            const available = Math.min((dimensions.height - y - 12) * Math.SQRT2 - columnMetrics.descent,
              (plot.left + plot.width - x - 4) * Math.SQRT2 - columnMetrics.ascent);
            const label = shortenChartLabel(full, available, columnMetrics.measure);
            return label && x >= plot.left && x <= plot.left + plot.width
              ? <text key={id} x={x} y={y} transform={`rotate(45 ${x} ${y})`}><title>{full}</title>{label}</text> : null;
          })}
        </g>
      </>}
    </svg>
    {active && <HeatmapTooltip style={{ left: Math.max(4, Math.min(active.x + 14, dimensions.width - 255)),
      top: Math.max(4, Math.min(active.y + 14, dimensions.height - 118)) }}>
      <strong>{features.species.get(active.speciesId)?.name || active.speciesId}</strong>
      <div>{active.koId}</div>
      <div>{metric.title} {active.value === MISSING_MATRIX_VALUE ? '无法计算' : formatCorrelation(detail?.value ?? active.value / 10000)}
        {detail?.count != null && ` · n=${detail.count}`}</div>
      {detail?.coDetected != null && <div>共同检出 {detail.coDetected} 个样本</div>}
    </HeatmapTooltip>}
  </>;
}

export default function JointMatrixRaster({ buffer: sourceBuffer, axes: sourceAxes, details: sourceDetails,
  features, metric, onPairChange, viewKey, heatmapStyle, palette, selectedSpecies, selectedKo, buildImageAction }) {
  const { transposed, labels, borders, hideEmpty } = heatmapStyle;
  const { axes, buffer, details } = useMemo(() => {
    const matrix = { axes: sourceAxes, buffer: sourceBuffer, details: sourceDetails };
    return hideEmpty ? hideEmptyHeatmapAxes(matrix) : matrix;
  }, [hideEmpty, sourceAxes, sourceBuffer, sourceDetails]);
  const hiddenSpecies = sourceAxes.species.length - axes.species.length;
  const hiddenKo = sourceAxes.ko.length - axes.ko.length;
  const colors = useMemo(() => jointHeatmapColors(palette.colors, heatmapStyle.contrast), [palette.colors, heatmapStyle.contrast]);
  const width = transposed ? axes.species.length : axes.ko.length;
  const height = transposed ? axes.ko.length : axes.species.length;
  const hasCells = Boolean(width && height);
  const cellAspect = jointHeatmapCellAspect(heatmapStyle.cellAspect);
  const extent = metric.extent || 1;
  const insets = useMemo(() => ({ left: labels ? transposed ? 88 : 154 : 14, top: 58 }), [labels, transposed]);
  const values = useMemo(() => new Int16Array(buffer), [buffer]);
  const tiles = useMemo(() => createTiles(values, width, height, colors, extent, transposed), [values, width, height, colors, extent, transposed]);
  const world = useMemo(() => ({
    width: width * CELL_HEIGHT * cellAspect,
    height: height * CELL_HEIGHT,
  }), [width, height, cellAspect]);
  const preview = useMemo(() => hasCells ? composite(tiles, width, height, Math.min(1, 256 / Math.max(width, height))).toDataURL() : '',
    [hasCells, tiles, width, height]);
  const actions = useMemo(() => hasCells ? [buildImageAction?.(axes) || { id: 'matrix-png', icon: 'export', label: '导出完整热图 PNG',
    onClick: () => composite(tiles, width, height, cellAspect, 1).toBlob(blob => {
      if (blob) downloadBlob(blob, 'species-ko-heatmap.png');
    }, 'image/png') }] : [], [axes, buildImageAction, cellAspect, hasCells, tiles, width, height]);
  useChartFrameActions(actions);
  if (!hasCells) return <EmptyState message="当前关联指标下没有可计算的结果。关闭「隐藏空行列」可查看完整矩阵。" />;
  return <>
    {(hiddenSpecies > 0 || hiddenKo > 0) && <p className="joint-association-note" role="status">
      热图显示 {axes.species.length.toLocaleString('zh-CN')} 个物种 × {axes.ko.length.toLocaleString('zh-CN')} 个 KO，
      已隐藏 {hiddenSpecies.toLocaleString('zh-CN')} 个物种和 {hiddenKo.toLocaleString('zh-CN')} 个 KO。
    </p>}
    <NumericHeatmapViewport palette={palette.value} grid={borders}
      navigationBottomInset={labels ? (transposed ? 120 : 78) : 16}
      transposed={transposed} remapCamera={view => transposeCellCamera(view, cellAspect)}
      world={world} resetKey={`${viewKey}:${axes.species.length}×${axes.ko.length}`} preview={preview} previewStretch insets={insets}
      viewportHeight={height === 1 ? '200px' : rowViewport(height, {
        chrome: labels ? (transposed ? 178 : 136) : 74, row: 38, min: 255, max: 800, preferred: '64dvh',
      })}
      initialNavigationOpen={false} touchPan ariaLabel="物种与 KO 关联矩阵">
      {viewport => <RasterViewport {...viewport} world={world} tiles={tiles} axes={axes} values={values} features={features}
        metric={metric} colors={colors} onPairChange={onPairChange} heatmapStyle={heatmapStyle} details={details}
        selectedSpecies={selectedSpecies} selectedKo={selectedKo} />}
    </NumericHeatmapViewport>
  </>;
}
