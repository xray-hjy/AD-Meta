export const TAXONOMY_VIEWPORT_POLICY = Object.freeze({
  sunburst: { minHeight: 820, maxHeight: 1320 },
  treemap: { minHeight: 760, maxHeight: 1500 },
  sankey: {
    minHeight: 640,
    maxHeight: 1320,
    verticalHeight: 1440,
    maxVerticalHeight: 2000,
    maxVerticalWidth: 14400,
    recommendedVerticalWidth: 8100,
    minCanvasWidth: 640,
    maxCanvasHeight: 14440,
    maxCanvasWidth: 8192,
    maxMinimumWidth: 2800,
    maxBackingPixels: 27_000_000,
    maxBackingDimension: 16_384,
    maxDevicePixelRatio: 1.5,
    leftInset: 112,
    rightInset: 216,
    verticalInset: 40,
    minimumColumnSpan: 300,
  },
  radialtree: { minHeight: 920, maxHeight: 1280 },
});

export function getTaxonomyViewportPolicy(mode) {
  return TAXONOMY_VIEWPORT_POLICY[mode] || TAXONOMY_VIEWPORT_POLICY.sunburst;
}

export function autoTaxonomyHeight(mode, { width, height }) {
  if (!height || mode === 'sankey') return height;
  const { minHeight, maxHeight } = getTaxonomyViewportPolicy(mode);
  // A round plot gains no detail beyond its width. The treemap can use
  // a landscape frame, while the radial tree needs space for leaf labels.
  const limit = mode === 'treemap' ? Math.min(width * .64, 960)
    : mode === 'radialtree' ? Math.min(width, 1060) : Math.min(width, 980);
  return Math.max(minHeight, Math.floor(Math.min(height - (mode === 'sunburst' ? 72 : 136), limit, maxHeight)));
}

export const SUNBURST_LABEL_DISTANCE = 10;
export const RADIAL_TREE_LABEL_FONT_SIZE = 12;

export function resolveSunburstLayout({ width, height, sizePercent, labelsVisible }) {
  const size = Math.max(1, Math.floor(Math.min(width, height)));
  const labelWidth = Math.max(0, Math.min(140, Math.floor(size * 0.2), Math.floor(size / 2) - SUNBURST_LABEL_DISTANCE - 12));
  // Outside labels extend radially from the ring edge. Reserve their full
  // truncated width, the radial gap, and room for line height and ring stroke.
  const labelMargin = labelsVisible && labelWidth > 0 ? labelWidth + SUNBURST_LABEL_DISTANCE + 12 : 4;
  const maxRadius = Math.max(0, Math.floor(size / 2 - labelMargin));
  const outerRadius = Math.floor(maxRadius * sizePercent / 100);
  return { size, labelWidth, innerRadius: Math.round(outerRadius * 0.12), outerRadius };
}

const RADIAL_TREE_MAX_LABEL_WIDTH = 168;
const RADIAL_TREE_LABEL_GAP = 4;
const RADIAL_TREE_EDGE_GAP = 4;
export const RADIAL_TREE_LABEL_LINE_HEIGHT = 14;

export function resolveRadialTreeLayout({ width, height, sizePercent, labelsVisible }) {
  // The same radius fits both axes. Reserve a small margin for the slanted
  // pole labels, whose lengths are bounded by the available edge space.
  const worldHeight = Math.max(1, Math.floor(height));
  const worldWidth = Math.max(1, Math.floor(Math.min(width, height + 2 * RADIAL_TREE_MAX_LABEL_WIDTH)));
  const horizontalRoom = worldWidth / 2 - (labelsVisible ? 26 : 6);
  const verticalRoom = worldHeight / 2 - (labelsVisible ? 32 : 6);
  const radius = Math.max(0, Math.min(horizontalRoom, verticalRoom)) * sizePercent / 100;
  return {
    width: worldWidth,
    height: worldHeight,
    horizontalPadding: worldWidth / 2 - radius,
    verticalPadding: worldHeight / 2 - radius,
  };
}

export function radialTreeLabelLayout({ rect }, { width, height }) {
  const nodeX = rect.x + rect.width / 2;
  const nodeY = rect.y + rect.height / 2;
  const dx = nodeX - width / 2;
  const dy = nodeY - height / 2;
  const radius = Math.hypot(dx, dy);
  const ux = radius ? dx / radius : 1;
  const uy = radius ? dy / radius : 0;
  const gap = Math.max(rect.width, rect.height) / 2 + RADIAL_TREE_LABEL_GAP + Math.abs(uy) * 2;
  const outwardX = nodeX + ux * gap;
  const outwardSpace = ux < 0 ? outwardX : width - outwardX;
  const direction = outwardSpace - RADIAL_TREE_EDGE_GAP >= 48 ? 1 : -1;
  const x = nodeX + direction * ux * gap;
  const y = nodeY + direction * uy * gap;
  const side = direction * (ux < 0 ? -1 : 1) < 0 ? 'right' : 'left';
  const horizontalSpace = (side === 'right' ? x : width - x) - RADIAL_TREE_EDGE_GAP;
  const halfLine = RADIAL_TREE_LABEL_LINE_HEIGHT / 2 + 1;
  const verticalSpace = Math.max(0, Math.min(y, height - y) - halfLine - RADIAL_TREE_EDGE_GAP);
  // The anchor stays on the node's ray, independently of the text angle.
  // Flatten the text near the edges without sliding it across other nodes.
  const angle = Math.min(Math.atan2(Math.abs(dy), Math.abs(dx)), Math.PI / 7,
    Math.asin(Math.min(1, verticalSpace / 54)));
  const sin = Math.sin(angle);
  const horizontalLimit = (horizontalSpace - halfLine * sin) / Math.cos(angle);
  const verticalLimit = sin > 0 ? verticalSpace / sin : Infinity;
  const rotate = (side === 'left' ? -1 : 1) * direction * Math.sign(dy) * angle * 180 / Math.PI;
  return { x, y, align: side, verticalAlign: 'middle', rotate,
    width: Math.max(0, Math.floor(Math.min(RADIAL_TREE_MAX_LABEL_WIDTH, horizontalLimit, verticalLimit))), hideOverlap: true };
}

export function resolveTreemapCanvasSize({ width, height }) {
  const policy = TAXONOMY_VIEWPORT_POLICY.treemap;
  const safeWidth = Math.max(0, Number(width) || 0);
  const safeHeight = Math.max(policy.minHeight, Number(height) || policy.minHeight);

  return {
    width: safeWidth,
    height: safeHeight,
  };
}

export function resolveSankeyCanvasConstraints({ naturalWidth, containerWidth, maxDepth, spacing = 1, vertical = false, manualWidth = 0 }) {
  const policy = TAXONOMY_VIEWPORT_POLICY.sankey;
  // In vertical flow the branch stack runs across the scrollable width.
  if (vertical) {
    const maxWidth = policy.maxVerticalWidth;
    const minWidth = Math.min(maxWidth, Math.max(policy.minCanvasWidth, Math.ceil(containerWidth || 0)));
    const preferredWidth = manualWidth || (Number(naturalWidth) || minWidth) * spacing;
    return {
      minWidth,
      maxWidth,
      width: Math.min(maxWidth, Math.max(minWidth, Math.round(preferredWidth))),
    };
  }

  const depthCount = Math.max(1, Number(maxDepth) || 1);
  const readableWidth = Math.min(policy.maxMinimumWidth,
    (policy.leftInset + policy.rightInset + depthCount * policy.minimumColumnSpan) * spacing);
  // Natural layout size is only an initial fallback, not a width ceiling. Page
  // zoom changes the available CSS width, so re-layout into the measured box.
  const measuredWidth = Number(containerWidth) > 0 ? Number(containerWidth)
    : (Number(naturalWidth) || readableWidth) * spacing;

  return {
    minWidth: readableWidth,
    maxWidth: policy.maxCanvasWidth,
    width: Math.min(policy.maxCanvasWidth, Math.max(readableWidth, measuredWidth)),
  };
}

export function resolveSankeyCanvasHeight({ naturalHeight, viewportHeight, manualHeight, spacing = 1 }) {
  const policy = TAXONOMY_VIEWPORT_POLICY.sankey;
  if (manualHeight > 0) {
    return Math.min(policy.maxCanvasHeight, Math.max(policy.minHeight, Math.round(manualHeight)));
  }
  const visibleHeight = Math.max(policy.minHeight, Number(viewportHeight) || 0);
  return Math.min(policy.maxCanvasHeight, Math.max(visibleHeight, (Number(naturalHeight) || 0) * spacing));
}

export function resolveSankeyDevicePixelRatio(devicePixelRatio, { width = 1, height = 1 } = {}) {
  const policy = TAXONOMY_VIEWPORT_POLICY.sankey;
  const ratio = Number(devicePixelRatio);
  const preferred = Math.min(policy.maxDevicePixelRatio, Number.isFinite(ratio) && ratio > 0 ? ratio : 1);
  const limit = Math.min(policy.maxBackingDimension / Math.max(width, height),
    Math.sqrt(policy.maxBackingPixels / (width * height)));
  // ECharts recreates its canvas when this ratio changes. Round down in steps
  // once constrained so dragging a size slider doesn't recreate it every pixel.
  return preferred <= limit ? preferred : Math.floor(limit * 10) / 10;
}
