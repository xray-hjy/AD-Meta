// ECharts prevents the native scroll before checking dataZoom's modifier.
// Keep ordinary wheel events away from its canvas handler, without cancelling
// browser scrolling, scroll chaining or Ctrl/Command + wheel zoom.
export function preservePageScroll(event) {
  if (!event.altKey || event.ctrlKey || event.metaKey) event.stopPropagation();
}
