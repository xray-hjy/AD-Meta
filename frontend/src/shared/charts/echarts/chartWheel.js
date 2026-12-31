// Keep the native page scroll and browser zoom shortcuts over chart canvases.
export function preservePageScroll(event) {
  event.stopPropagation();
}
