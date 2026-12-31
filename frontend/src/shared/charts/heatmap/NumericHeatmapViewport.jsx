import { NumericHeatmapSurface } from './HeatmapSurface';
import ZoomableChartViewport from '../viewport/ZoomableChartViewport';
import { transposeHeatmapCamera } from './heatmapGeometry';

export default function NumericHeatmapViewport({ palette, grid, transposed = false, viewportHeight = 'clamp(480px, 65vh, 720px)', ...viewportProps }) {
  return <NumericHeatmapSurface palette={palette} grid={grid}>
    <ZoomableChartViewport viewportHeight={viewportHeight} coordinateKey={transposed} remapCamera={transposeHeatmapCamera} previewStretch {...viewportProps} />
  </NumericHeatmapSurface>;
}
