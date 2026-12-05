export const MISSING_MATRIX_VALUE = -32768;

// The matrix is packed row-major, with species on rows and KO on columns.
export function hideEmptyHeatmapAxes(matrix) {
  const { axes, buffer, details } = matrix;
  const height = axes.species.length, width = axes.ko.length;
  const values = new Int16Array(buffer);
  const usedRows = new Uint8Array(height), usedColumns = new Uint8Array(width);
  let remainingColumns = width;
  for (let row = 0; row < height; row += 1) {
    const start = row * width;
    for (let col = 0; col < width; col += 1) {
      if (values[start + col] === MISSING_MATRIX_VALUE) continue;
      usedRows[row] = 1;
      if (remainingColumns === 0) break;
      if (!usedColumns[col]) {
        usedColumns[col] = 1;
        remainingColumns -= 1;
      }
    }
  }
  const rows = axes.species.map((_, index) => index).filter(index => usedRows[index]);
  const columns = axes.ko.map((_, index) => index).filter(index => usedColumns[index]);
  if (rows.length === height && columns.length === width) return matrix;

  const visibleValues = new Int16Array(rows.length * columns.length);
  const visibleDetails = details && new Array(visibleValues.length);
  let target = 0;
  for (const row of rows) {
    for (const col of columns) {
      const source = row * width + col;
      visibleValues[target] = values[source];
      if (visibleDetails) visibleDetails[target] = details[source];
      target += 1;
    }
  }
  return { axes: { species: rows.map(row => axes.species[row]), ko: columns.map(col => axes.ko[col]) },
    buffer: visibleValues.buffer, details: visibleDetails };
}
