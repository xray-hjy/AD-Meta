import { constrainCamera } from '../viewport/chartCamera';

export const HEATMAP_CELL_WIDTH = 20;
export const HEATMAP_CELL_HEIGHT = 22;
export const heatmapLabelStep = (cellPixels, spacing) => Math.max(1, Math.ceil(spacing / Math.max(Number.EPSILON, cellPixels)));
const defaultAspect = HEATMAP_CELL_WIDTH / HEATMAP_CELL_HEIGHT;

// The center follows a row/column pair. Some matrices resize the column
// cells when the number of columns changes, while keeping row height fixed.
export function transposeCellCamera({ camera, previousPlot, plot, world }, previousAspect, aspect = previousAspect) {
  const x = previousPlot.left + previousPlot.width / 2 - camera.x;
  const y = previousPlot.top + previousPlot.height / 2 - camera.y;
  return constrainCamera({ k: camera.k,
    x: plot.left + plot.width / 2 - y * aspect,
    y: plot.top + plot.height / 2 - x / previousAspect,
  }, world, plot);
}

export const transposeHeatmapCamera = view => transposeCellCamera(view, defaultAspect);
