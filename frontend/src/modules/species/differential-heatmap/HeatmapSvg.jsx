import { memo, useId, useMemo } from 'react';
import { HeatmapScale } from '../../../shared/charts/heatmap/HeatmapSurface';
import { HEATMAP_CELL_GRID, heatmapGridPath } from '../../../shared/charts/heatmap/heatmapCellStyle';

function buildCells(fills, layout) {
  const cells = new Map();
  const width = layout.L.cellW;
  const height = layout.ch;
  fills.forEach((row, i) => {
    row.forEach((fill, j) => {
      if (!cells.has(fill)) cells.set(fill, []);
      cells.get(fill).push(`M${j * layout.L.cellW} ${i * layout.ch}h${width}v${height}h-${width}Z`);
    });
  });
  return [...cells].map(([fill, commands]) => <path key={fill} fill={fill} d={commands.join('')} />);
}

function dendrogramPath(merges, order, start, span, step, vertical) {
  if (!merges.length) return '';
  const maxDistance = Math.max(1e-12, ...merges.map(merge => Number(merge[2]) || 0));
  const nodes = new Map(order.map((leaf, index) => [leaf, { depth: 0, center: (index + 0.5) * step }]));
  const point = (depth, center) => vertical ? `${start + depth} ${center}` : `${center} ${start + depth}`;
  const branches = [];
  merges.forEach(([first, second, distance], index) => {
    const a = nodes.get(Number(first));
    const b = nodes.get(Number(second));
    if (!a || !b) return;
    const depth = Math.max(0, Number(distance) || 0) * span / maxDistance;
    branches.push(`M${point(a.depth, a.center)}L${point(depth, a.center)}L${point(depth, b.center)}L${point(b.depth, b.center)}`);
    nodes.set(order.length + index, { depth, center: (a.center + b.center) / 2 });
  });
  return branches.join('');
}

function formatTick(value, range) {
  if (value !== 0 && (Math.abs(value) < 0.001 || Math.abs(value) >= 1000)) return value.toExponential(1);
  const decimals = Math.max(0, Math.min(5, 1 - Math.floor(Math.log10(range || 1))));
  return Number(value.toFixed(decimals)).toString();
}

function AxisLabels({ labels, fontSize, minimumSpace, spacing, labelScale, limit, fill, textAnchor, labelPosition, range, offsetX = 0, offsetY = 0 }) {
  const snapshotStep = Math.max(1, Math.ceil(minimumSpace / spacing));
  const liveStep = Math.max(1, Math.ceil(minimumSpace * labelScale / spacing));
  return <g data-heatmap-camera-label="" fontSize={fontSize}
    style={{ fontSize: fontSize * labelScale, transform: offsetX || offsetY ? `translate(${offsetX}px, ${offsetY}px)` : undefined }}
    textAnchor={textAnchor} dominantBaseline="central" fill={fill}>
    {labels.map((label, index) => {
      const snapshot = index % snapshotStep === 0;
      const center = (index + 0.5) * spacing;
      const live = (index % liveStep === 0 || index === labels.length - 1)
        && (!range || (center >= range[0] && center <= range[1]));
      if (!snapshot && !live) return null;
      const name = String(label);
      return <text key={index} {...labelPosition(index)} data-heatmap-camera-label=""
        display={snapshot ? 'inline' : 'none'} style={{ display: live ? 'inline' : 'none' }}>
        <title>{name}</title>{name.length <= limit ? name : `${name.slice(0, limit - 1)}…`}
      </text>;
    })}
  </g>;
}

export default memo(function HeatmapSvg({
  svgRef, title, description, layout, fills, rowLabels, colLabels, mode, min, max, diverging,
  rowGroups, columnGroups, groupColors, rowDendrogram, columnDendrogram, rowLeafOrder, columnLeafOrder,
  colorBlindFriendly, style, colors, cameraScale = 1, visible, onMouseMove, onMouseLeave,
}) {
  const { L, totalW, totalH, gridW, gridH, ch, rowTree, columnTree, legendY } = layout;
  const clipId = useId();
  const difference = mode === 'diff';
  const cells = useMemo(() => buildCells(fills, layout), [fills, layout]);
  const rowBranches = useMemo(() => rowTree && dendrogramPath(rowDendrogram.merges, rowLeafOrder,
    rowTree.start, rowTree.extent, ch, true), [rowTree, rowDendrogram, rowLeafOrder, ch]);
  const columnBranches = useMemo(() => columnTree && dendrogramPath(columnDendrogram.merges, columnLeafOrder,
    columnTree.start, columnTree.extent, L.cellW, false), [columnTree, columnDendrogram, columnLeafOrder, L.cellW]);
  const dividers = useMemo(() => style.showGrid ? heatmapGridPath({
    x: 0,
    y: 0,
    width: gridW,
    height: gridH,
    xEdges: colLabels.slice(1).map((_, index) => (index + 1) * L.cellW),
    yEdges: rowLabels.slice(1).map((_, index) => (index + 1) * ch),
  }) : '', [colLabels, rowLabels, L.cellW, ch, gridW, gridH, style.showGrid]);
  const inverseScale = 1 / cameraScale;
  const labelScale = 1 / Math.max(.65, cameraScale);
  const columnY = gridH + 10;
  const rowLabelX = style.showGroups && rowGroups ? -18 : -6;
  const rowLabelLimit = Math.max(3, Math.floor((L.left + rowLabelX - 6) / (L.rowFont * .9)));
  const columnLabelLimit = Math.max(4, Math.floor((totalH - L.top - columnY) / (L.colFont * .64)));
  const showRowLabels = style.transposed ? style.showColumns : style.showRows;
  const rowRange = visible ? [visible.y, visible.y + visible.height] : null;
  const columnRange = visible ? [visible.x, visible.x + visible.width] : null;
  const rowTransform = rowTree && visible
    ? `translateX(${columnRange[1] + 6 * inverseScale - rowTree.start * inverseScale}px) scaleX(${inverseScale})` : undefined;
  const columnTransform = columnTree && visible
    ? `translateY(${visible.y - 2 * inverseScale}px) scaleY(${inverseScale})` : undefined;
  const clipStyle = name => visible ? { clipPath: `url(#${clipId}-${name})` } : undefined;
  return <svg ref={svgRef} className="heatmap-svg" role="img" aria-label={title}
    style={visible ? { overflow: 'visible' } : undefined}
    xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${totalW} ${totalH}`} width={totalW} height={totalH}
    data-row-dendrogram={rowTree ? 'true' : undefined} data-column-dendrogram={columnTree ? 'true' : undefined}
    data-row-dendrogram-position={rowTree ? 'right' : undefined} data-column-dendrogram-position={columnTree ? 'top' : undefined}
    data-transposed={style.transposed} data-row-groups={rowGroups?.join(',')} data-column-groups={columnGroups?.join(',')}
    data-colorblind-friendly={colorBlindFriendly}
    onMouseMove={onMouseMove} onMouseLeave={onMouseLeave}>
    <title>{title}</title>
    <desc>{description}</desc>
    {visible && <defs data-heatmap-camera-decoration="">
      <clipPath id={`${clipId}-matrix`}><rect x={visible.x} y={visible.y} width={visible.width} height={visible.height} /></clipPath>
      <clipPath id={`${clipId}-rows`}><rect x={visible.x - L.left * inverseScale} y={visible.y}
        width={visible.width + (L.left + (rowTree?.extent ?? 0) + 12) * inverseScale} height={visible.height} /></clipPath>
      <clipPath id={`${clipId}-columns`}><rect x={visible.x} y={visible.y - L.top * inverseScale}
        width={visible.width} height={L.top * inverseScale} /></clipPath>
    </defs>}
    <rect data-heatmap-camera-label="" width={totalW} height={totalH} fill="#fff"
      style={visible ? { visibility: 'hidden' } : undefined} />
    <g transform={`translate(${L.left} ${L.top})`} fontFamily="system-ui, sans-serif">
      <g data-heatmap-camera-label="" style={clipStyle('matrix')}>
        <g data-heatmap-cells="" shapeRendering="crispEdges">{cells}</g>
        {dividers && <path data-heatmap-grid="" d={dividers} fill="none" stroke={HEATMAP_CELL_GRID.borderColor}
          strokeWidth={HEATMAP_CELL_GRID.borderWidth} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
      </g>
      {style.showGroups && columnGroups && <g data-heatmap-camera-label="" style={clipStyle('columns')}>
        <g data-heatmap-camera-label="" style={visible ? { transform: `translateY(${visible.y}px) scaleY(${inverseScale})` } : undefined}>
          {columnGroups.map((group, index) => <rect key={index} x={index * L.cellW} y="-12"
            width={L.cellW - 0.4} height="7" fill={groupColors[group] || '#64748b'} />)}
        </g>
      </g>}
      <g fill="none" stroke="#64748b" strokeWidth="0.8">
        {rowTree && <g data-heatmap-camera-label="" style={clipStyle('rows')}>
          <path data-heatmap-row-tree="" data-heatmap-camera-label="" style={{ transform: rowTransform }} vectorEffect="non-scaling-stroke"
            d={rowBranches} />
        </g>}
        {columnTree && <g data-heatmap-camera-label="" style={clipStyle('columns')}>
          <path data-heatmap-column-tree="" data-heatmap-camera-label="" style={{ transform: columnTransform }} vectorEffect="non-scaling-stroke"
            d={columnBranches} />
        </g>}
      </g>
      <g data-heatmap-camera-label="" style={clipStyle('rows')}>
        {style.showGroups && rowGroups && <g data-heatmap-camera-label=""
          style={visible ? { transform: `translateX(${visible.x}px) scaleX(${inverseScale})` } : undefined}>
          {rowGroups.map((group, index) => <rect key={index} x="-12" y={index * ch}
            width="7" height={ch - 0.4} fill={groupColors[group] || '#64748b'} />)}
        </g>}
        {showRowLabels && <AxisLabels labels={rowLabels} fontSize={L.rowFont} minimumSpace={L.rowFont + 3}
          spacing={ch} labelScale={labelScale} limit={rowLabelLimit} fill="#475569" textAnchor="end"
          range={rowRange} offsetX={visible ? visible.x + rowLabelX * (inverseScale - 1) : 0}
          labelPosition={index => ({ x: rowLabelX, y: (index + 0.5) * ch })} />}
      </g>
      {(style.transposed ? style.showRows : style.showColumns) && <AxisLabels labels={colLabels}
        fontSize={L.colFont} minimumSpace={L.colFont + 4} spacing={L.cellW} labelScale={labelScale}
        limit={columnLabelLimit} fill="#334155" range={columnRange}
        offsetY={visible ? rowRange[1] + 12 * inverseScale - columnY : 0}
        labelPosition={index => ({ transform: `translate(${(index + 0.5) * L.cellW} ${columnY}) rotate(45)` })} />}
      {style.showLegend && <g data-heatmap-camera-label="" transform={`translate(0 ${legendY - L.top})`}
        style={visible ? { transform: `translate(${visible.x}px, ${visible.y - (L.top - legendY - 9) * inverseScale}px) scale(${inverseScale})` } : undefined}>
          <HeatmapScale width={Math.min(140, totalW - L.left - 8)}
            colors={colors} min={min} max={max} center={diverging ? 0 : undefined}
            format={value => formatTick(value, max - min)}
            minLabel={difference ? `NC↑ ${formatTick(min, max - min)}` : undefined}
            maxLabel={difference ? `AD↑ ${formatTick(max, max - min)}` : undefined} />
      </g>}
    </g>
  </svg>;
});
