export { HEATMAP_CELL_WIDTH as CELL_W, HEATMAP_CELL_HEIGHT as CELL_H, transposeHeatmapCamera as transposeCamera } from '../../../shared/charts/heatmap/heatmapGeometry';
// Source matrices always remain Sample × MAG; only visual coordinates change.
export function sourceCell(x, y, transposed) {
  return transposed ? { sample: y, mag: x } : { sample: x, mag: y };
}
