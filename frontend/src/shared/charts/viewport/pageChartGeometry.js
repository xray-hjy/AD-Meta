const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// The page owns vertical navigation. Only a narrow screen needs horizontal
// scrolling inside the chart; no second vertical camera or transformed data.
export function pageChartGeometry(surface) {
  const rect = surface.getBoundingClientRect();
  let clip = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  let verticalScroller = window;
  for (let parent = surface.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    const box = parent.getBoundingClientRect();
    // The client area ends before the native scrollbars.
    const left = box.left + parent.clientLeft;
    const top = box.top + parent.clientTop;
    if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
      clip.left = Math.max(clip.left, left);
      clip.right = Math.min(clip.right, left + (parent.clientWidth || box.width));
    }
    if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
      clip.top = Math.max(clip.top, top);
      clip.bottom = Math.min(clip.bottom, top + (parent.clientHeight || box.height));
    }
    if (verticalScroller === window && /auto|scroll/.test(style.overflowY)
      && parent.scrollHeight > parent.clientHeight + 1) verticalScroller = parent;
  }
  const world = { width: Math.max(1, rect.width), height: Math.max(1, rect.height) };
  const x = clamp(clip.left - rect.left, 0, world.width);
  const y = clamp(clip.top - rect.top, 0, world.height);
  const visible = { x, y,
    width: Math.max(0, Math.min(rect.right, clip.right) - Math.max(rect.left, clip.left)),
    height: Math.max(0, Math.min(rect.bottom, clip.bottom) - Math.max(rect.top, clip.top)) };
  return { world, visible, clip, rect, verticalScroller };
}

export function navigatePageChart(surface, x, y) {
  const { world, clip, rect, verticalScroller } = pageChartGeometry(surface);
  const scroll = surface.closest('[data-chart-horizontal-scroll]');
  if (scroll) scroll.scrollLeft = clamp(x, 0, Math.max(0, world.width - scroll.clientWidth));
  const top = rect.top + clamp(y, 0, Math.max(0, world.height - (clip.bottom - clip.top))) - clip.top;
  verticalScroller.scrollBy({ top, behavior: 'instant' });
}
