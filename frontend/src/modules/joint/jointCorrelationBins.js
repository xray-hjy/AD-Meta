export function correlationBinBounds(bin, binCount) {
  return [2 * bin / binCount - 1, 2 * (bin + 1) / binCount - 1];
}

export function formatCorrelationBin(bin, binCount) {
  const [min, max] = correlationBinBounds(bin, binCount).map(value => Number(value.toFixed(4)));
  return `[${min}, ${max}${bin === binCount - 1 ? ']' : ')'}`;
}
