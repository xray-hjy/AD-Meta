// Only bound the visible plot. The zoom world, manual canvas and export sizes
// retain all rows. 'chrome' reserves room for axes, labels and navigation.
export function rowViewport(rows, { chrome, row, min, max, preferred }) {
  const limit = Math.min(max, Math.max(min, chrome + rows * row));
  return `clamp(${min}px, ${preferred}, ${limit}px)`;
}

export function comparisonHeight({ count, vertical, series, line }) {
  if (vertical) {
    // The category axis runs horizontally. Leave room for rotated labels
    // without letting a narrow canvas become a tall column.
    return line
      ? 'clamp(430px, min(70cqw, 58dvh), 680px)'
      : 'clamp(430px, min(76cqw, 65dvh), 820px)';
  }
  return rowViewport(count, {
    chrome: 142, row: series > 1 ? 43 : 32, min: 360, max: 860, preferred: '66dvh',
  });
}

export function pathwayHeight(view, count) {
  switch (view) {
    case 'heatmap':
      return rowViewport(count, { chrome: 200, row: 32, min: 330, max: 760, preferred: '62dvh' });
    case 'forest':
    case 'dumbbell':
      return rowViewport(count, { chrome: 130, row: 38, min: 370, max: 740, preferred: '60dvh' });
    case 'ridge':
      return rowViewport(count, { chrome: 100, row: 106, min: 360, max: 790, preferred: '64dvh' });
    case 'coverage':
    case 'significance':
      return 'clamp(440px, 57dvh, 680px)';
    default:
      // Multi-panel distributions use their own facet geometry.
      return 'clamp(400px, 53dvh, 580px)';
  }
}
