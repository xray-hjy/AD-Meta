import { color } from 'd3';
import { escapeTooltipText } from '../../shared/lib/tooltipHtml';
import { formatCorrelation } from './jointAssociationModel';

export const CORRELATION_RANK_ROW_HEIGHT = 52;
export const CORRELATION_RANK_HEADER_HEIGHT = 44;
const INSET = 14;
const COLUMN_WIDTH = 58;
const number = new Intl.NumberFormat('zh-CN');
const ticks = [-2, -1, 0, 1, 2];
const headers = ['AD ρ', 'NC ρ', 'Δρ', '共同检出'];
const compactHeaders = ['AD', 'NC', 'Δρ', '检出'];

export const correlationRankingHeight = count => CORRELATION_RANK_HEADER_HEIGHT + Math.max(1, count) * CORRELATION_RANK_ROW_HEIGHT + 4;

function chartLayout(width) {
  const compact = width < 660;
  const end = width - INSET;
  const plotLeft = compact ? INSET : Math.min(310, width * .33);
  const plotRight = compact ? end : end - 4 * COLUMN_WIDTH;
  return {
    compact, end, plotLeft, plotRight,
    x: delta => plotLeft + (delta + 2) / 4 * (plotRight - plotLeft),
    column: index => compact ? INSET + (index + .5) * (end - INSET) / 4 : plotRight + (index + .5) * COLUMN_WIDTH,
  };
}

function text(x, y, value, fill, style = {}) {
  return { type: 'text', style: { x, y, text: String(value), fill, fontSize: 11, verticalAlign: 'middle', ...style } };
}

function line(x1, y1, x2, y2, stroke) {
  return { type: 'line', shape: { x1, y1, x2, y2 }, style: { stroke } };
}

const signed = value => `${value > 0 ? '+' : ''}${formatCorrelation(value)}`;

function rankingTheme(background) {
  const rgb = color(background)?.rgb();
  const dark = rgb?.opacity > 0 && rgb.r * .213 + rgb.g * .715 + rgb.b * .072 < 128;
  return { dark, ink: dark ? '#edf2f9' : '#344259', muted: dark ? '#bfccdb' : '#5d6e81',
    grid: dark ? '#445166' : '#e3eaf1', zeroColor: dark ? '#a8b7cb' : '#8391a1' };
}

const center = { align: 'center' };

function headerSeries({ ink, muted, grid }) {
  return { type: 'custom', silent: true, tooltip: { show: false }, data: [[0, 0]], renderItem(_params, api) {
    const { compact, end, x, column } = chartLayout(api.getWidth());
    return { type: 'group', children: [
      text(compact ? x(0) : INSET, 15, compact ? 'Δρ（AD − NC）' : '配对名次', ink, { fontWeight: 'bold', ...(compact && center) }),
      ...(!compact ? [text(x(0), 12, 'Δρ（AD − NC）', ink, center),
        ...headers.map((label, index) => text(column(index), 29, label, ink, center))] : []),
      ...ticks.map(value => text(x(value), 31, value > 0 ? `+${value}` : value, muted, center)),
      line(INSET, CORRELATION_RANK_HEADER_HEIGHT - .5, end, CORRELATION_RANK_HEADER_HEIGHT - .5, grid),
    ] };
  } };
}

function chartBase(background, count, gridTop) {
  return {
    animation: false, backgroundColor: background,
    grid: { left: 0, right: 0, top: gridTop, bottom: 4, outerBoundsMode: 'none' },
    xAxis: { type: 'value', min: -2, max: 2, show: false },
    yAxis: { type: 'value', inverse: true, min: -.5, max: Math.max(1, count) - .5, show: false },
  };
}

export function correlationRankingHeaderOption(background) {
  return { ...chartBase(background, 1, 0), series: [headerSeries(rankingTheme(background))] };
}

export function correlationRankingOption(rows, groupCounts, { background, colors, selectedKey, showHeader = true }) {
  const theme = rankingTheme(background);
  const { dark, ink, muted, grid, zeroColor } = theme;

  function renderRow({ dataIndex }, api) {
    const row = rows[dataIndex];
    const { compact, end, plotLeft, x, column } = chartLayout(api.getWidth());
    const [, y] = api.coord([0, dataIndex]);
    const delta = row.groupDifference;
    const fill = delta === 0 ? zeroColor : colors[delta < 0 ? 0 : 1];
    const active = row.key === selectedKey;
    const tint = color(fill);
    if (tint) tint.opacity = dark ? .18 : .09;
    const top = y - CORRELATION_RANK_ROW_HEIGHT / 2;
    const bottom = y + CORRELATION_RANK_ROW_HEIGHT / 2;
    const labelWidth = compact ? end - INSET - 58 : plotLeft - INSET - 12;
    const truncation = { width: labelWidth, overflow: 'truncate' };
    const x0 = x(0), endX = x(delta);
    const stats = [formatCorrelation(row.ad), formatCorrelation(row.nc), signed(delta), number.format(row.coDetected)];
    return { type: 'group', children: [
      { type: 'rect', shape: { x: 0, y: top, width: api.getWidth(), height: CORRELATION_RANK_ROW_HEIGHT },
        style: { fill: active ? tint?.formatRgb() || 'transparent' : 'transparent' } },
      ...ticks.map(value => line(x(value), compact ? y - 4 : top, x(value), compact ? y + 7 : bottom, value === 0 ? zeroColor : grid)),
      { type: 'rect', shape: { x: Math.min(x0, endX), y: y - 3, width: Math.abs(endX - x0), height: 6 }, style: { fill } },
      { type: 'circle', shape: { cx: endX, cy: y, r: active ? 4 : 3 }, style: { fill } },
      text(INSET, compact ? y - 15 : y - 7, compact ? `#${number.format(row.rank)} · ${row.speciesName}` : row.speciesName, ink,
        { ...truncation, fontWeight: active ? 'bold' : 'normal' }),
      compact ? text(end, y - 15, row.koId, muted, { align: 'right' })
        : text(INSET, y + 10, `#${number.format(row.rank)} · ${row.koId}`, muted, truncation),
      ...stats.map((value, index) => text(column(index), compact ? y + 17 : y,
        compact ? `${compactHeaders[index]} ${value}` : value, index === 2 ? fill : ink, center)),
      line(INSET, bottom, end, bottom, grid),
    ] };
  }

  return {
    ...chartBase(background, rows.length, showHeader ? CORRELATION_RANK_HEADER_HEIGHT : 0),
    tooltip: { trigger: 'item', confine: true, extraCssText: 'max-width: min(320px, 86vw); white-space: normal; overflow-wrap: anywhere;',
      formatter: ({ dataIndex }) => {
        const row = rows[dataIndex];
        return row ? [`第 ${number.format(row.rank)} 名 · ${row.label}`,
          `AD ρ ${formatCorrelation(row.ad)}（n=${number.format(groupCounts.AD)}）`,
          `NC ρ ${formatCorrelation(row.nc)}（n=${number.format(groupCounts.NC)}）`,
          `Δρ（AD − NC）${signed(row.groupDifference)} · 共同检出 ${number.format(row.coDetected)} 个样本`].map(escapeTooltipText).join('<br>') : '';
      } },
    series: [
      { type: 'custom', name: '组间相关差值 Δρ', dimensions: ['位置', 'Δρ'], encode: { x: 1, y: 0 }, progressive: 0,
        data: rows.map((row, index) => ({ id: row.key, name: row.label, value: [index, row.groupDifference] })), renderItem: renderRow },
      ...(showHeader ? [headerSeries(theme)] : []),
    ],
  };
}
