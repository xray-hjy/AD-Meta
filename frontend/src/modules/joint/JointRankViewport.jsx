import { useMemo, useRef, useState } from 'react';
import { color } from 'd3';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import useEChartContainerResize from '../../shared/charts/echarts/useEChartContainerResize';
import { createHeatmapPreview } from '../../shared/charts/heatmap/heatmapPreview';
import ChartViewportControls from '../../shared/charts/viewport/ChartViewportControls';
import { CHART_NAVIGATION_PANEL_HEIGHT } from '../../shared/charts/viewport/navigation/chartNavigationLayout';
import { jointImageExportMenu } from './jointImageExport';
import { jointRankWindow, resizeJointRankWindow } from './jointRankWindow';
import useJointResult from './useJointResult';

const format = number => number.toLocaleString('zh-CN');
const PLOT_HEIGHT = 556;
const densityOpacity = (count, max) => .24 + .76 * Math.log1p(count) / Math.log1p(max);
const rankSpacingPreset = { label: '行距', ariaLabel: '适应行间距', title: '缩放至当前标签行距', icon: 'height' };
const rankPercent = scale => Number((scale * 100).toFixed(scale < .01 ? 6 : 1)).toString();

function densityOption({ density, offset, span }, metric, background, colors) {
  const { bands, bins, counts } = density;
  const extent = metric.extent || 1;
  const rgb = color(background)?.rgb();
  const dark = rgb?.opacity > 0 && rgb.r * .213 + rgb.g * .715 + rgb.b * .072 < 128;
  const ink = dark ? '#e2e8f0' : '#526075';
  const data = [];
  const max = Math.max(1, ...counts);
  for (let band = 0; band < bands; band++) {
    const first = offset + Math.floor(span * band / bands);
    const last = offset + Math.floor(span * (band + 1) / bands);
    for (let bin = 0; bin < bins; bin++) {
      const count = counts[band * bins + bin];
      if (!count) continue;
      data.push({ value: [(2 * bin / bins - 1) * extent, (2 * (bin + 1) / bins - 1) * extent, first + 1, last + 1, count], first, last });
    }
  }
  return {
    animation: false, backgroundColor: background, grid: { left: 95, right: 20, top: 9, bottom: 45 },
    xAxis: { type: 'value', min: -extent, max: extent, name: metric.title, nameGap: 27, nameLocation: 'middle',
      nameTextStyle: { color: ink }, axisLabel: { color: ink } },
    yAxis: { type: 'value', inverse: true, min: offset + 1, max: offset + span + 1,
      name: '全局名次', nameLocation: 'middle', nameGap: 69, nameTextStyle: { color: ink },
      axisLine: { show: false, onZero: false }, axisTick: { show: false },
      axisLabel: { color: ink, hideOverlap: true, formatter: value => value <= offset + span ? format(value) : '' }, splitLine: { show: false } },
    tooltip: { trigger: 'item', confine: true, formatter: ({ data: { value, first, last } }) =>
      `名次 ${format(first + 1)}–${format(last)}<br>${metric.title} ${value[0].toFixed(2)} 至 ${value[1].toFixed(2)}<br>${format(value[4])} 对` },
    series: [{ type: 'custom', dimensions: ['min', 'max', 'first', 'last', 'count'], encode: { x: [0, 1], y: [2, 3] }, data,
      renderItem: (_params, api) => {
        const [x, y] = api.coord([api.value(0), api.value(2)]);
        const [right, bottom] = api.coord([api.value(1), api.value(3)]);
        return { type: 'rect', shape: { x, y, width: right - x, height: bottom - y },
          style: { fill: colors[api.value(0) < 0 ? 0 : 1], opacity: densityOpacity(api.value(4), max) } };
      } }],
  };
}

export function JointRankDensity({ data, metric, background, colors, detailRows, onChange, busy = false }) {
  const resize = useEChartContainerResize();
  const option = useMemo(() => densityOption(data, metric, background, colors), [data, metric, background, colors]);
  return <>
    <p className="joint-association-note">密度总览 · 色深表示区间内的配对数量。点击色块放大该段名次。</p>
    <CartesianEChart option={option} {...resize} style={{ height: PLOT_HEIGHT }} ariaLabel="关联配对密度图" frameActions showDataTable={false}
      exportConfig={{ fileName: 'joint-association-density', buildOption: () => option, backgroundColor: option.backgroundColor,
        menu: { ...jointImageExportMenu('导出配对密度图', '导出当前名次区间的配对密度。'), text: '导出图像', ...(busy && { disabled: true }) } }}
      onEvents={{ click: event => {
        if (busy || !event.data) return;
        const { first, last } = event.data;
        const size = Math.min(data.estimableCount, Math.max(detailRows, last - first));
        const start = Math.floor((first + last - size) / 2);
        onChange(Math.min(data.estimableCount - size, Math.max(0, start)), size === data.estimableCount ? 0 : size);
      } }} />
  </>;
}

function RankJump({ total, onLocate }) {
  return <form className="joint-rank-jump" onSubmit={event => {
    event.preventDefault();
    const rank = Number(new FormData(event.currentTarget).get('rank'));
    if (!Number.isSafeInteger(rank) || rank < 1 || rank > total) return;
    onLocate(rank - 1);
    event.currentTarget.reset();
  }}>
    <label>名次<input name="rank" type="number" className="analysis-field" aria-label="定位名次" inputMode="numeric" required min={1} max={total}
      placeholder={`1–${format(total)}`} /></label>
    <button type="submit" className="analysis-button">定位</button>
  </form>;
}

function rankPreview(data, colors, metric, background) {
  if (!data?.span) return undefined;
  const { density } = data;
  const extent = metric.extent || 1;
  const max = density ? Math.max(1, ...density.counts) : 1;
  const fills = density ? Array.from({ length: density.bands }, (_, y) =>
    Array.from({ length: density.bins }, (_, x) => {
      const count = density.counts[y * density.bins + x];
      if (!count) return background;
      const paint = color(colors[x < density.bins / 2 ? 0 : 1]);
      paint.opacity = densityOpacity(count, max);
      return paint.formatRgb();
    })) : data.cells.map(cell => {
    const score = cell[metric.id];
    const row = Array(96).fill(background);
    const column = Math.max(0, Math.min(row.length - 1, Math.floor((score + extent) / (2 * extent) * row.length)));
    row[column] = colors[score < 0 ? 0 : 1];
    return row;
  });
  return createHeatmapPreview(fills).url;
}

export function JointRankNavigation({ children, leadingControls, data, runKey, request, rankingKey, viewport, metric, background, colors,
  detailRows, onChange, onLocateRank, chartName = '关联点图', height = PLOT_HEIGHT, detailPreset = rankSpacingPreset, maxDetailRows, previewConfig }) {
  const [open, setOpen] = useState(false);
  const [panelHeight, setPanelHeight] = useState(CHART_NAVIGATION_PANEL_HEIGHT);
  const panRemainder = useRef(0);
  const total = data.estimableCount;
  const { span, offset } = jointRankWindow(viewport, total);
  const full = !previewConfig && data.offset === 0 && data.span === total;
  const snapshot = useJointResult(runKey, previewConfig?.kind ?? 'matrix-ranked', previewConfig?.request ?? { ...request, span: 0, offset: 0 },
    open && total > 1 && !full, rankingKey);
  const previewData = full ? data : snapshot.data;
  const renderPreview = previewConfig?.render;
  const preview = useMemo(() => {
    if (!open || !previewData) return undefined;
    return renderPreview ? renderPreview(previewData) : rankPreview(previewData, colors, metric, background);
  }, [open, previewData, renderPreview, colors, metric, background]);
  const navigate = (start, count) => {
    const next = jointRankWindow({ offset: Math.round(start), span: count }, total);
    if (next.offset !== offset || next.span !== span) onChange(next.offset, !maxDetailRows && next.span === total ? 0 : next.span);
  };
  const nativeRows = Math.min(total, detailRows);
  const detailLimit = Math.min(total, maxDetailRows ?? total);
  const resize = size => {
    const next = resizeJointRankWindow({ offset, span }, size, total);
    navigate(next.offset, next.span);
  };
  const changeZoom = scale => resize(Math.max(1, Math.min(detailLimit, Math.round(nativeRows / scale))));
  const locate = rank => {
    const nextSpan = span === total ? nativeRows : span;
    const target = Math.max(0, Math.min(total - 1, Math.round(rank)));
    onLocateRank?.(target + 1);
    navigate(target - (nextSpan - 1) / 2, nextSpan);
  };
  const zoom = total > 1 ? {
    scale: nativeRows / span, minScale: nativeRows / detailLimit, maxScale: nativeRows,
    fitMode: span === detailLimit ? 'fit' : span === nativeRows ? 'width' : null,
    onFit: maxDetailRows ? () => resize(detailLimit) : () => navigate(0, total),
    fitPreset: maxDetailRows ? { label: `${detailLimit} 对`, ariaLabel: `显示 ${detailLimit} 对`,
      title: `在当前名次附近显示 ${detailLimit} 对`, icon: 'fit' } : undefined,
    onWidth: nativeRows < detailLimit ? () => resize(nativeRows) : undefined,
    onZoom: changeZoom, onSlide: changeZoom, widthPreset: detailPreset, formatPercent: rankPercent, showNative: false,
    zoomStep: Math.max(1.15, 1 + 1 / span),
  } : null;
  const canPan = { left: false, right: false, up: offset > 0, down: offset + span < total };
  const navigation = total > 1 ? {
    open, onOpenChange: setOpen, onPanelHeightChange: setPanelHeight, stretch: true,
    preview, world: { width: 1, height: total }, visible: { x: 0, y: offset, width: 1, height: span },
    viewport: { width: 1, height }, canPan, ariaLabel: `${chartName}全局预览`,
    previewLabel: previewConfig?.label,
    previewShade: previewConfig?.shadeOutside,
    hint: snapshot.isError ? '预览加载失败。可收起后再次展开。' : !preview ? '正在读取完整名次范围…'
      : previewConfig?.hint ?? '点击定位名次 · 摇杆纵向平移',
    onNavigate: (_x, y) => navigate(y, span),
    onLocate: span === total && total > detailRows ? (_x, y) => locate(y) : undefined,
    onStep: (_x, y) => navigate(offset + y * Math.max(1, Math.round(span * .18)), span),
    footer: maxDetailRows ? <RankJump total={total} onLocate={locate} /> : undefined,
    onPan: (_dx, dy) => {
      panRemainder.current += dy * span / height;
      const ranks = Math.trunc(panRemainder.current);
      panRemainder.current -= ranks;
      if (ranks) navigate(offset + ranks, span);
    },
  } : null;
  return <div className="joint-rank-surface" data-detail-limit={maxDetailRows || undefined}>
    <ChartViewportControls zoom={zoom} navigation={navigation} leadingControls={leadingControls}>
      {dock => <div className="joint-rank-surface__layout" data-preview-open={open && Boolean(navigation) || undefined}
        style={{ '--joint-rank-preview-height': `${panelHeight}px` }}>
        <div className="joint-rank-surface__plot" tabIndex={total > 1 ? 0 : undefined}
          role="group" aria-label={`${chartName}视口；方向键纵向平移`}
          onKeyDown={event => {
            if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            if (event.key === 'ArrowUp' ? !canPan.up : !canPan.down) return;
            event.preventDefault();
            navigate(offset + (event.key === 'ArrowUp' ? -1 : 1) * Math.max(1, Math.round(span / 10)), span);
          }}>{children}</div>{dock}
      </div>}
    </ChartViewportControls>
  </div>;
}
