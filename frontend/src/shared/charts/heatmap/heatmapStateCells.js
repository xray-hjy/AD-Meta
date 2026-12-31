import { pixelAlignedHeatmapCell } from './heatmapCellStyle';

export const PRESENCE_GEOMETRY = { width: 64, height: 21, stripeWidth: 2.8, stripeStep: 9.5 };
export const PRESENCE_BACKGROUND = { zero: '#FCFCFD', missing: '#DCE1E6' };
export const PRESENCE_STATES = [1, 0, null];

export function presenceKind(raw) {
  if (raw == null) return 'missing';
  return raw > 0 ? 'hit' : 'zero';
}

export function presenceState(raw) {
  switch (presenceKind(raw)) {
    case 'hit': return '1 命中';
    case 'zero': return '0 本次未命中';
    default: return '不可评价';
  }
}

export function presenceFill(raw, palette) {
  switch (presenceKind(raw)) {
    case 'hit': return palette.hit;
    case 'zero': return palette.zeroStroke;
    default: return PRESENCE_BACKGROUND.missing;
  }
}

export function presenceZeroCenter({ x, y, width, height }) {
  const side = Math.min(width, height);
  const edge = Math.min(side / 4, Math.max(1.25, Math.min(3, side * .16)));
  return { x: x + edge, y: y + edge, width: width - 2 * edge, height: height - 2 * edge };
}

// Zero retains its distinct outline even when the surrounding matrix grid is off.
export function presenceCell(shape, raw, palette, interactive = false) {
  const { x, y, width, height } = shape;
  if (!(width > 0 && height > 0)) return { type: 'group', children: [] };
  const edges = PRESENCE_GEOMETRY;
  const scale = Math.min(width / edges.width, height / edges.height);
  const kind = presenceKind(raw);
  const children = [{ type: 'rect', shape, style: { fill: presenceFill(raw, palette) } }];
  if (kind === 'zero') {
    children.push({ type: 'rect', shape: presenceZeroCenter(shape), style: { fill: PRESENCE_BACKGROUND.zero } });
  } else if (kind === 'missing') {
    const step = edges.stripeStep * scale;
    for (let offset = -height; offset < width; offset += step) children.push({ type: 'line',
      shape: { x1: x + offset, y1: y + height, x2: x + offset + height, y2: y },
      style: { stroke: palette.stripe, lineWidth: edges.stripeWidth * scale } });
  }
  if (interactive) children.push({ type: 'rect', shape: { x: x + .5, y: y + .5, width: Math.max(0, width - 1), height: Math.max(0, height - 1) },
    style: { fill: 'transparent', stroke: 'transparent', lineWidth: 0 },
    emphasis: { style: { stroke: '#e45756', lineWidth: 2.5 } }, select: { style: { stroke: '#e45756', lineWidth: 2.5 } } });
  return { type: 'group', ...(kind === 'missing' && { clipPath: { type: 'rect', shape } }), children };
}

export function presenceSeries(id, data, palette, { values, fontSize = 11 } = {}) {
  return { id, type: 'custom', clip: true, selectedMode: 'single', data, encode: { x: 0, y: 1 }, renderItem: (params, api) => {
    const [cx, cy] = api.coord([api.value(0), api.value(1)]);
    const [width, height] = api.size([1, 1]).map(Math.abs);
    const raw = data[params.dataIndex].rawCount;
    const shape = pixelAlignedHeatmapCell(cx - width / 2, cy - height / 2, width, height);
    const cell = presenceCell(shape, raw, palette, true);
    if (values && data.length <= 1500) cell.children.push({ type: 'text', x: cx, y: cy, silent: true,
      style: { text: raw == null ? '—' : String(raw), align: 'center', verticalAlign: 'middle', font: `${fontSize}px sans-serif`,
        fill: raw > 0 ? palette.hitLabelColor : '#334155' } });
    return cell;
  }, label: { show: false } };
}

export function presenceLegend(palette, { horizontal = false } = {}) {
  return [{ type: 'group', right: 4, top: 4, silent: true, children: PRESENCE_STATES.flatMap((raw, index) => {
    const x = horizontal ? [0, 82, 198][index] : 0;
    const y = horizontal ? 0 : index * 25;
    return [presenceCell({ x, y, width: 30, height: 16 }, raw, palette),
      { type: 'text', x: x + 36, y: y + 3, style: { text: presenceState(raw), font: '11px sans-serif', fill: '#526075' } }];
  }) }];
}
