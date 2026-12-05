import { format } from 'echarts/core';

const LABEL_FONT = '9px system-ui, sans-serif';

function selectionLabel(text, x, y, grid) {
  const width = Math.ceil(format.getTextRect(text, LABEL_FONT).width) + 10;
  const height = 15;
  const gap = 10;
  const left = grid.x + 2;
  const right = grid.x + grid.width - 2;
  const top = grid.y + 2;
  const bottom = grid.y + grid.height - 2;
  if (width > right - left || height > bottom - top) return [];

  let labelX = x + gap;
  let labelY = y - height / 2;
  if (labelX + width > right) {
    labelX = x - gap - width;
    if (labelX < left) {
      labelX = x - width / 2;
      labelY = y - gap - height >= top ? y - gap - height : y + gap;
    }
  }
  labelX = Math.max(left, Math.min(labelX, right - width));
  labelY = Math.max(top, Math.min(labelY, bottom - height));
  return [
    { type: 'rect', shape: { x: labelX, y: labelY, width, height, r: 3 },
      style: { fill: '#fff', stroke: '#d5dce5', lineWidth: 1 } },
    { type: 'text', style: { x: labelX + width / 2, y: labelY + height / 2, text,
      font: LABEL_FONT, fill: '#48566a', align: 'center', verticalAlign: 'middle' } },
  ];
}

export function scatterSelectionSeries(series, selected, { color, label, size = 9, outline = '#fff' } = {}) {
  if (!selected) return [series];
  const { id, markLine: _markLine, markPoint: _markPoint, markArea: _markArea, ...selectedSeries } = series;
  const layer = Math.max(3, (series.z ?? 2) + 1);
  return [
    { ...series, data: series.data.filter(point => point !== selected) },
    { ...(id && { id: `${id}-selection-halo` }), name: series.name, type: 'custom', coordinateSystem: 'cartesian2d', silent: true, clip: true, z: layer,
      tooltip: { show: false }, encode: { x: 0, y: 1 }, data: [selected.value.slice(0, 2)],
      renderItem({ coordSys }, api) {
        const [x, y] = api.coord(selected.value);
        if (!Number.isFinite(x) || !Number.isFinite(y) || x < coordSys.x - .5 || x > coordSys.x + coordSys.width + .5
          || y < coordSys.y - .5 || y > coordSys.y + coordSys.height + .5) return;
        return { type: 'group', children: [
          { type: 'circle', shape: { cx: x, cy: y, r: size / 2 + 4.5 }, style: { fill: color, fillOpacity: .19 } },
          ...(label ? selectionLabel(label, x, y, coordSys) : []),
        ] };
      } },
    { ...selectedSeries, ...(id && { id: `${id}-selection-point` }), z: layer + 1, emphasis: { scale: false },
      data: [{ ...selected, symbolSize: size, itemStyle: { ...selected.itemStyle, borderColor: outline, borderWidth: 1, opacity: 1 } }] },
  ];
}
