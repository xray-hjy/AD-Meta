export function exportPixelRatio(size, requested = 2) {
  return Math.min(Math.max(1, Number(requested) || 2), 16384 / size.width, 16384 / size.height,
    Math.sqrt(32000000 / (size.width * size.height)));
}
