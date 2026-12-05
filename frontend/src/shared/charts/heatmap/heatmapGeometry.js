import { constrainCamera } from '../viewport/chartCamera';

export const HEATMAP_CELL_WIDTH = 20;
export const HEATMAP_CELL_HEIGHT = 22;
export const heatmapLabelStep = (cellPixels, spacing) => Math.max(1, Math.ceil(spacing / Math.max(Number.EPSILON, cellPixels)));
export function transposeHeatmapCamera({ camera, previousPlot, plot, world }) {
  const x = (previousPlot.left + previousPlot.width / 2 - camera.x) / camera.k / HEATMAP_CELL_WIDTH;
  const y = (previousPlot.top + previousPlot.height / 2 - camera.y) / camera.k / HEATMAP_CELL_HEIGHT;
  return constrainCamera({ k: camera.k,
    x: plot.left + plot.width / 2 - y * HEATMAP_CELL_WIDTH * camera.k,
    y: plot.top + plot.height / 2 - x * HEATMAP_CELL_HEIGHT * camera.k,
  }, world, plot);
}
