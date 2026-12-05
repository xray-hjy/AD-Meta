// Use one pixel per cell so the preview and the camera share matrix coordinates.
export function createHeatmapPreview(fills, { transposed = false } = {}) {
  const rows = fills.length, columns = fills[0]?.length || 0;
  if (!rows || !columns) return {};
  const canvas = document.createElement('canvas');
  canvas.width = transposed ? rows : columns;
  canvas.height = transposed ? columns : rows;
  const context = canvas.getContext('2d');
  if (!context) return {};
  fills.forEach((row, y) => row.forEach((fill, x) => {
    context.fillStyle = fill;
    context.fillRect(transposed ? y : x, transposed ? x : y, 1, 1);
  }));
  return { image: canvas, url: canvas.toDataURL('image/png') };
}
