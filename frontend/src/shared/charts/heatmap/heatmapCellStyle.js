// A translucent divider follows the cell color underneath, including pale
// zeros and the neutral point of diverging scales.
export const HEATMAP_CELL_GRID = {
  borderColor: 'rgba(100,116,139,0.32)',
  borderWidth: 0.5,
};

const pixelEdge = value => Math.round(value + 1e-7);

export function heatmapGridPath({ x, y, width, height, xEdges, yEdges, snap = false }) {
  const edge = snap ? value => pixelEdge(value) + .5 : value => value;
  return [
    ...xEdges.map(value => `M${edge(value)} ${y}V${y + height}`),
    ...yEdges.map(value => `M${x} ${edge(value)}H${x + width}`),
  ].join('');
}

export function pixelAlignedHeatmapCell(x, y, width, height) {
  const left = width >= 1 ? pixelEdge(x) : x;
  const top = height >= 1 ? pixelEdge(y) : y;
  return {
    x: left, y: top,
    width: width >= 1 ? pixelEdge(x + width) - left : width,
    height: height >= 1 ? pixelEdge(y + height) - top : height,
  };
}

export function heatmapGridSeries(color) {
  return {
    id: 'heatmap-cell-grid', type: 'custom', silent: true, clip: true, z: 3,
    tooltip: { show: false }, data: [0], encode: { x: -1, y: -1 },
    renderItem({ coordSys: { x, y, width, height } }, api) {
      const [cellWidth, cellHeight] = api.size([1, 1]).map(Math.abs);
      // Center each 1px divider on the SVG pixel grid.
      const edges = (offset, span, cellSize) => cellSize >= 2
        ? Array.from({ length: Math.max(0, Math.round(span / cellSize) - 1) }, (_, index) => offset + (index + 1) * cellSize) : [];
      const pathData = heatmapGridPath({ x, y, width, height, xEdges: edges(x, width, cellWidth), yEdges: edges(y, height, cellHeight), snap: true });
      return pathData ? { type: 'path', shape: { pathData }, style: { fill: 'none', stroke: color, lineWidth: 1 } } : null;
    },
  };
}
