import { escapeTooltipText } from '../../../shared/lib/tooltipHtml';

const BASE_GRID = { left: 76, right: 36, top: 60, bottom: 70, outerBoundsMode: 'none' };

export function axisBounds(points, ellipses, oneDimensional) {
  const xs = [];
  const ys = [];

  points.forEach(point => {
    if (Number.isFinite(point.x)) xs.push(point.x);
    if (Number.isFinite(point.y)) ys.push(point.y);
  });

  ellipses.forEach(ellipse => {
    (ellipse.points || []).forEach(([x, y]) => {
      if (Number.isFinite(x)) xs.push(x);
      if (Number.isFinite(y)) ys.push(y);
    });
  });

  if (xs.length === 0 || ys.length === 0) {
    return { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };
  }

  const rawXMin = Math.min(...xs);
  const rawXMax = Math.max(...xs);
  const rawYMin = Math.min(...ys);
  const rawYMax = Math.max(...ys);
  const xPad = (rawXMax - rawXMin || 1) * 0.08;
  const yPad = (rawYMax - rawYMin || 1) * 0.08;

  if (oneDimensional) {
    const yExtent = (rawXMax - rawXMin || 1) * 0.12;
    return { xMin: rawXMin - xPad, xMax: rawXMax + xPad, yMin: -yExtent, yMax: yExtent };
  }

  return {
    xMin: rawXMin - xPad,
    xMax: rawXMax + xPad,
    yMin: rawYMin - yPad,
    yMax: rawYMax + yPad,
  };
}

export function equalAspectGrid(bounds, size) {
  const margin = size.width <= 520 ? { ...BASE_GRID, left: 66, right: 22 } : BASE_GRID;
  const xSpan = bounds.xMax - bounds.xMin || 1;
  const ySpan = bounds.yMax - bounds.yMin || 1;
  const availableWidth = Math.max(120, size.width - margin.left - margin.right);
  const availableHeight = Math.max(120, size.height - margin.top - margin.bottom);
  const aspect = xSpan / ySpan;
  let plotWidth = availableWidth;
  let plotHeight = plotWidth / aspect;
  if (plotHeight > availableHeight) {
    plotHeight = availableHeight;
    plotWidth = plotHeight * aspect;
  }
  return {
    outerBoundsMode: 'none',
    left: margin.left + Math.max(0, (availableWidth - plotWidth) / 2),
    top: margin.top + Math.max(0, (availableHeight - plotHeight) / 2),
    // Explicit dimensions keep the grid proportional even if ECharts paints
    // it during the renderer's transition between container sizes.
    width: plotWidth,
    height: plotHeight,
  };
}

export function ordinationOption({
  points, ellipses, bounds, surfaceSize, method, variance, axisX, axisY, featureCount, oneDimensional, style, groupColors,
}) {
  const { showEllipses, pointSize, opacity, shape, showGrid, showLegend, showLabels,
    ellipseLine, title, fontSize, legendPosition } = style;
  const groupPoints = new Map();
  for (const point of points) {
    if (!groupPoints.has(point.group)) groupPoints.set(point.group, []);
    groupPoints.get(point.group).push([point.x, point.y, point.sample, point.group]);
  }
  const groups = [...groupPoints.keys()].sort();
  const varianceValues = Array.isArray(variance) ? variance : [];
  const axisPrefix = method === 'PCA' ? 'PC' : 'Axis';
  const axisName = (axis, share) => `${axisPrefix} ${axis}${share == null ? '' : ` (${(share * 100).toFixed(1)}%)`}`;
  const grid = equalAspectGrid(bounds, surfaceSize);

  const ellipseSeries = showEllipses ? ellipses.map(ellipse => ({
    id: `ellipse:${ellipse.group}`,
    name: ellipse.group,
    type: 'line',
    data: ellipse.points,
    symbol: 'none',
    silent: true,
    z: 1,
    lineStyle: {
      color: groupColors[ellipse.group] || '#64748b',
      width: 1.5,
      type: ellipseLine,
      opacity: 0.65,
    },
    tooltip: { show: false },
  })) : [];

  const scatterSeries = groups.map(group => ({
    id: `scatter:${group}`,
    name: group,
    type: 'scatter',
    symbolSize: pointSize,
    symbol: shape,
    label: { show: showLabels, formatter: params => String(params.data[2]), position: 'top' },
    labelLayout: { hideOverlap: true },
    z: 2,
    data: groupPoints.get(group),
    itemStyle: {
      color: groupColors[group] || '#64748b',
      opacity,
    },
    emphasis: {
      itemStyle: {
        borderColor: '#0f172a',
        borderWidth: 1,
      },
    },
  }));

  return {
    animation: false,
    title: { text: title || `${method || '排序分析'} · ${points.length} 个样本 · ${featureCount ?? '—'} 个物种`,
      left: 'center', top: 0, textStyle: { fontSize: fontSize + 2, width: surfaceSize.width - 24, overflow: 'truncate' } },
    tooltip: {
      trigger: 'item',
      formatter(params) {
        const item = params.data || [];
        if (!Array.isArray(item) || item.length < 4) return '';
        return `
          <b>${escapeTooltipText(item[2])}</b><br/>
          分组: ${escapeTooltipText(item[3])}<br/>
          ${axisPrefix} ${axisX}: ${Number(item[0]).toFixed(4)}<br/>
          ${oneDimensional ? '' : `${axisPrefix} ${axisY}: ${Number(item[1]).toFixed(4)}`}
        `;
      },
      backgroundColor: 'rgba(30,41,59,0.9)',
      borderColor: 'transparent',
      textStyle: { color: '#f1f5f9', fontSize: 12 },
      extraCssText: 'border-radius:8px; padding:10px 14px;',
    },
    legend: {
      data: groups,
      formatter: group => `${group} (n=${groupPoints.get(group).length})`,
      show: showLegend,
      right: 18,
      top: legendPosition === 'top' ? 22 : 'auto',
      bottom: legendPosition === 'bottom' ? 0 : 'auto',
      orient: 'horizontal',
      textStyle: { fontSize: 13, color: '#475569' },
    },
    grid,
    dataZoom: [
      { type: 'inside', xAxisIndex: 0, yAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: 'alt', moveOnMouseMove: true, minSpan: 2 },
    ],
    xAxis: {
      type: 'value',
      name: axisName(axisX, varianceValues[0]),
      min: bounds.xMin,
      max: bounds.xMax,
      nameLocation: 'center',
      nameGap: 34,
      nameTextStyle: { fontSize, color: '#64748b' },
      axisLine: { onZero: false },
      axisLabel: { fontSize: 10, color: '#475569', showMinLabel: false, showMaxLabel: false, formatter: value => Number(value.toPrecision(3)).toString() },
      splitLine: { show: showGrid, lineStyle: { color: '#f1f5f9' } },
    },
    yAxis: {
      type: 'value',
      show: !oneDimensional,
      splitNumber: Math.max(1, Math.min(5, Math.floor(grid.height / 25))),
      name: oneDimensional ? '' : axisName(axisY, varianceValues[1]),
      min: bounds.yMin,
      max: bounds.yMax,
      nameLocation: 'center',
      nameGap: 46,
      nameTextStyle: { fontSize, color: '#64748b' },
      axisLine: { onZero: false },
      axisLabel: { fontSize: 10, color: '#475569', showMinLabel: false, showMaxLabel: false, formatter: value => Number(value.toPrecision(3)).toString() },
      splitLine: { show: showGrid && !oneDimensional, lineStyle: { color: '#f1f5f9' } },
    },
    series: [...scatterSeries, ...ellipseSeries],
  };
}
