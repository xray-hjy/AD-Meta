import {
  autoTaxonomyHeight,
  getTaxonomyViewportPolicy,
  resolveSankeyCanvasConstraints,
  resolveSankeyCanvasHeight,
  resolveSankeyDevicePixelRatio,
  radialTreeLabelLayout,
  resolveRadialTreeLayout,
  resolveSunburstLayout,
  resolveTreemapCanvasSize,
  SUNBURST_LABEL_DISTANCE,
} from './taxonomyViewportPolicy';

test('bounds automatic sizing by available width and label needs without limiting Sankey rows', () => {
  const large = { width: 2400, height: 1600 };
  expect(autoTaxonomyHeight('sunburst', large)).toBe(980);
  expect(autoTaxonomyHeight('treemap', large)).toBe(960);
  expect(autoTaxonomyHeight('radialtree', large)).toBe(1060);
  expect(autoTaxonomyHeight('treemap', { width: 1250, height: 1600 })).toBe(800);
  expect(autoTaxonomyHeight('sunburst', { width: 1200, height: 940 })).toBe(868);
  expect(autoTaxonomyHeight('radialtree', { width: 360, height: 650 })).toBe(920);
  expect(autoTaxonomyHeight('sankey', large)).toBe(1600);
});

test('uses a taller hierarchy viewport for large circular charts', () => {
  expect(getTaxonomyViewportPolicy('sunburst').maxHeight).toBe(1320);
  expect(getTaxonomyViewportPolicy('treemap').maxHeight).toBe(1500);
  expect(getTaxonomyViewportPolicy('sankey').maxHeight).toBe(1320);
  expect(getTaxonomyViewportPolicy('radialtree').minHeight).toBe(920);
  expect(getTaxonomyViewportPolicy('radialtree').maxHeight).toBe(1280);
});

test('uses the full measured treemap width and preserves its own layout', () => {
  expect(resolveTreemapCanvasSize({ width: 2200, height: 900 })).toEqual({
    width: 2200,
    height: 900,
  });
  expect(resolveTreemapCanvasSize({ width: 1100, height: 700 }).width).toBe(1100);
});

test.each([{ width: 1600, height: 760 }, { width: 286, height: 2400 }])(
  'fits the largest sunburst with outside labels inside a $width by $height canvas',
  ({ width, height }) => {
    const canvas = { width, height, labelsVisible: true };
    const full = resolveSunburstLayout({ ...canvas, sizePercent: 100 });
    const compact = resolveSunburstLayout({ ...canvas, sizePercent: 40 });
    const unlabelled = resolveSunburstLayout({ ...canvas, sizePercent: 100, labelsVisible: false });
    expect(full.size).toBe(Math.min(width, height));
    expect(2 * (full.outerRadius + full.labelWidth + SUNBURST_LABEL_DISTANCE + 6)).toBeLessThanOrEqual(full.size);
    expect(compact.outerRadius).toBeLessThan(full.outerRadius);
    expect(unlabelled.outerRadius).toBeGreaterThan(full.outerRadius);
  },
);

test('describes sankey width limits without guessing the browser content box', () => {
  expect(resolveSankeyCanvasConstraints({ naturalWidth: 2200, maxDepth: 3 })).toEqual({
    minWidth: 1228,
    maxWidth: 8192,
    width: 2200,
  });
});

test('radial tree uses almost the full short side for branches and nodes', () => {
  const canvas = { width: 2160, height: 756, sizePercent: 100, labelsVisible: true };
  const full = resolveRadialTreeLayout(canvas);
  const compact = resolveRadialTreeLayout({ ...canvas, sizePercent: 40 });
  const unlabelled = resolveRadialTreeLayout({ ...canvas, labelsVisible: false });
  const narrow = resolveRadialTreeLayout({ ...canvas, width: 260 });
  const diameter = layout => layout.height - 2 * layout.verticalPadding;
  expect(diameter(full)).toBeGreaterThan(full.height * .91);
  expect(diameter(unlabelled)).toBeGreaterThan(diameter(full));
  expect(diameter(compact)).toBeCloseTo(diameter(full) * .4);
  expect(diameter(narrow)).toBe(208);
});

test('radial labels use side room and turn inward at a narrow edge', () => {
  const edgeNode = { rect: { x: 240, y: 36, width: 8, height: 8 } };
  const inward = radialTreeLabelLayout(edgeNode, { width: 260, height: 80 });
  expect(inward).toMatchObject({ x: 236, y: 40, align: 'right' });
  expect(inward.rotate).toBeCloseTo(0);
  expect(radialTreeLabelLayout(edgeNode, { width: 450, height: 80 })).toMatchObject({ x: 252, y: 40, align: 'left' });
  expect(radialTreeLabelLayout(edgeNode, { width: 760, height: 80 })).toMatchObject({ x: 236, y: 40, align: 'right' });
});

test.each([32, 724])('radial labels at y=%i stay beside their own node on the ray', y => {
  const layout = { width: 1080, height: 756 };
  const left = radialTreeLabelLayout({ rect: { x: 506, y: y - 5, width: 10, height: 10 } }, layout);
  const right = radialTreeLabelLayout({ rect: { x: 564, y: y - 5, width: 10, height: 10 } }, layout);
  expect(right.rotate).toBeCloseTo(-left.rotate);
  expect(Math.sign(right.rotate)).toBe(Math.sign(layout.height / 2 - y));
  expect(Math.abs(right.rotate)).toBeGreaterThan(8);
  expect(Math.abs(right.y - y)).toBeGreaterThan(10);
  expect(Math.abs(right.x - 569)).toBeLessThan(1);
  expect((right.x - 569) / (right.y - y)).toBeCloseTo((569 - layout.width / 2) / (y - layout.height / 2));
  expect(right.width).toBeGreaterThan(40);
  expect(right.width * Math.sin(Math.abs(right.rotate) * Math.PI / 180) + 8)
    .toBeLessThan(Math.min(right.y, layout.height - right.y));
});

test('sankey canvas fills the card before it grows for dense data', () => {
  expect(resolveSankeyCanvasHeight({ naturalHeight: 900, viewportHeight: 1180 })).toBe(1180);
  expect(resolveSankeyCanvasHeight({ naturalHeight: 6000, viewportHeight: 1180 })).toBe(6000);
  expect(resolveSankeyCanvasHeight({ naturalHeight: 20_000, viewportHeight: 1180 })).toBe(14_440);
  expect(resolveSankeyCanvasHeight({ naturalHeight: 900, viewportHeight: 14_440 })).toBe(14_440);
});

test('manual sankey height can shrink a dense canvas below its automatic layout height', () => {
  const layout = { naturalHeight: 20_000, viewportHeight: 1320, spacing: 1.6 };
  expect(resolveSankeyCanvasHeight({ ...layout, manualHeight: 1286 })).toBe(1286);
  expect(resolveSankeyCanvasHeight({ ...layout, manualHeight: 20_000 })).toBe(14_440);
  expect(resolveSankeyCanvasHeight({ ...layout, manualHeight: 0 })).toBe(14_440);
});

test('expanded dense canvas retains its logical dimensions while limiting backing pixels', () => {
  const width = resolveSankeyCanvasConstraints({ naturalWidth: 9000, maxDepth: 30, spacing: 1.6 });
  expect(width.maxWidth).toBe(8192);
  expect(width.minWidth).toBe(2800);
  expect(width.minWidth).toBeLessThanOrEqual(width.maxWidth);
  const height = resolveSankeyCanvasHeight({ naturalHeight: 9000, viewportHeight: 14_440, spacing: 1.6 });
  expect(height).toBe(14_440);
  const scale = resolveSankeyDevicePixelRatio(2, { width: width.width, height });
  expect(height * width.width * scale ** 2).toBeLessThanOrEqual(27_000_000);
});

test('sankey follows an expanded browser container instead of its natural width', () => {
  expect(resolveSankeyCanvasConstraints({ naturalWidth: 2200, containerWidth: 5422, maxDepth: 3 }).width).toBe(5422);
  expect(resolveSankeyCanvasConstraints({ naturalWidth: 2200, containerWidth: 1149, maxDepth: 3 }).width).toBe(1228);
});

test('vertical sankey sizes its horizontal scroll area for the spread of branches', () => {
  expect(resolveSankeyCanvasConstraints({ naturalWidth: 6046, containerWidth: 1600, vertical: true }).width).toBe(6046);
  expect(resolveSankeyCanvasConstraints({ naturalWidth: 30_000, containerWidth: 1600, vertical: true }).width).toBe(14_400);
  expect(resolveSankeyCanvasConstraints({ naturalWidth: 1180, containerWidth: 1600, vertical: true }).width).toBe(1600);
  expect(resolveSankeyCanvasConstraints({ naturalWidth: 6046, containerWidth: 1600, vertical: true, manualWidth: 2400 }))
    .toEqual({ width: 2400, minWidth: 1600, maxWidth: 14_400 });
  expect(resolveSankeyCanvasConstraints({ naturalWidth: 6046, containerWidth: 1600, vertical: true, manualWidth: 1200 }).width).toBe(1600);
});

test('caps sankey device pixel ratio without reducing standard displays', () => {
  expect(resolveSankeyDevicePixelRatio(2)).toBe(1.5);
  expect(resolveSankeyDevicePixelRatio(1)).toBe(1);
  expect(resolveSankeyDevicePixelRatio(0)).toBe(1);
  expect(resolveSankeyDevicePixelRatio(.33)).toBe(.33);
  expect(resolveSankeyDevicePixelRatio(1, { width: 2400, height: 4000 })).toBe(1);
  const tall = { width: 628, height: 14_440 };
  expect(tall.height * resolveSankeyDevicePixelRatio(2, tall)).toBeLessThanOrEqual(16_384);
});
