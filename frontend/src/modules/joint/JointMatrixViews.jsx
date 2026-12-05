import { useMemo, useState } from 'react';
import { color } from 'd3';
import { useColorVision } from '../../shared/accessibility/ColorVisionContext';
import { chartTextMetrics, shortenChartLabel } from '../../shared/charts/appearance/chartLabel';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import { scatterSelectionSeries } from '../../shared/charts/echarts/scatterSelection';
import useEChartContainerResize from '../../shared/charts/echarts/useEChartContainerResize';
import { escapeTooltipText } from '../../shared/lib/tooltipHtml';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import { JointMatrixPlot } from './JointAssociationPlots';
import { associationPairKey, formatAssociationProbability, formatCorrelation } from './jointAssociationModel';
import { JOINT_DOT_DEFAULTS, jointDotBackground, jointDotPalettes } from './jointDotStyle';
import { jointImageExportMenu } from './jointImageExport';

function rankedCells(data) {
  const species = new Map(data.species.map(feature => [feature.id, feature.name || feature.id]));
  return data.cells.map(cell => ({ ...cell, speciesName: species.get(cell.speciesId) || cell.speciesId }));
}

const ROW_HEIGHT = { standard: 30, compact: 24, dense: 16 };
const DOT_WINDOW_HEIGHT = 556;
const DOT_WINDOW_PLOT_HEIGHT = DOT_WINDOW_HEIGHT - 52;
const dotRowHeight = style => ROW_HEIGHT[style.rowSpacing] ?? ROW_HEIGHT.standard;
export const readableDotRows = style => Math.floor(DOT_WINDOW_PLOT_HEIGHT / dotRowHeight(style));

function dotLayout(rows, measure, labelWidth, ticks, dense) {
  const labels = rows.map(cell => {
    const suffix = ` × ${cell.koId}`;
    if (dense) {
      const shortened = shortenChartLabel(cell.speciesName, labelWidth - 4 - measure(suffix), measure);
      return shortened ? `${shortened}${suffix}` : cell.koId;
    }
    const species = shortenChartLabel(cell.speciesName, labelWidth - 4, measure) ?? '';
    return `{species|${species}}\n{ko|${cell.koId}}`;
  });
  return {
    grid: { left: labelWidth + 22 },
    xAxis: { splitNumber: ticks },
    yAxis: { axisLabel: { margin: labelWidth + 12, formatter: index => labels[Number(index)] } },
  };
}

function dotOption(rows, metric, [negative, positive], isSelected, sampleCount, style, compressed) {
  const extent = metric.extent || 1;
  const dense = style.rowSpacing === 'dense';
  const { measure } = chartTextMetrics(dense ? 10 : 12);
  const wide = dotLayout(rows, measure, 202, 4, dense);
  const background = jointDotBackground(style);
  const channels = color(background)?.rgb();
  const dark = channels?.opacity > 0 && channels.r * 0.213 + channels.g * 0.715 + channels.b * 0.072 < 128;
  const axisText = dark ? '#e2e8f0' : '#526075';
  const foreground = dark ? '#f4f7fb' : '#27354a';
  const axisStroke = dark ? '#596779' : '#d4dce6';
  const rowTint = color(style.rowGuideColor) ?? color(JOINT_DOT_DEFAULTS.rowGuideColor);
  rowTint.opacity = style.rowGuides === 'bands' ? 0.12 : 0.25;
  const compact = style.rowSpacing === 'compact';
  const requestedInterval = Math.max(0, (Number(style.labelInterval) || 1) - 1);
  const maxSymbolSize = compressed ? Math.max(1.6, DOT_WINDOW_PLOT_HEIGHT / rows.length * 0.78)
    : dense ? 12 : Infinity;
  const automaticInterval = compressed ? Math.max(0, Math.ceil(rows.length / readableDotRows(style)) - 1) : 0;
  const pointColor = value => value === 0 ? axisText : value < 0 ? negative : positive;
  const symbolSize = datum => Math.min(maxSymbolSize, (style.sizeByDetection
    ? 6 + 11 * Math.sqrt(datum[2] / Math.max(1, sampleCount)) : 11) * style.pointSize / 100);
  const points = rows.map((cell, index) => {
    const value = cell[metric.id];
    const symbol = value < 0 ? style.negativeSymbol : value > 0 ? style.positiveSymbol : 'circle';
    return { id: associationPairKey(cell), cell, value: [value, index, cell.coDetected], symbol,
      itemStyle: { color: pointColor(value), opacity: style.pointOpacity / 100,
        ...(dark && { borderColor: foreground, borderWidth: .8 }) } };
  });
  const selected = points.find(point => isSelected(point.cell));
  const zeroLine = { xAxis: 0, lineStyle: { color: dark ? '#a8b7cb' : '#7b889a', width: 1 } };
  const stems = style.stems ? rows.flatMap((cell, index) => {
    const value = cell[metric.id];
    if (value === 0) return [];
    const stroke = style.stemPaint.mode === 'sign' ? pointColor(value)
      : style.stemPaint.mode === 'custom' ? style.stemPaint.color : JOINT_DOT_DEFAULTS.stemPaint.color;
    // Category IDs are strings to match the y-axis data, including in the SVG renderer.
    return [[{ coord: [0, String(index)] }, { coord: [value, String(index)] },
      { lineStyle: { color: stroke, width: style.stemWidth, opacity: style.stemOpacity / 100, cap: 'round' } }]];
  }) : [];
  return {
    animation: false,
    backgroundColor: background,
    grid: { ...wide.grid, right: 18, top: 9, bottom: 43, outerBoundsMode: 'none' },
    xAxis: { ...wide.xAxis, type: 'value', min: -extent, max: extent, name: metric.title, nameLocation: 'middle', nameGap: 26,
      nameTextStyle: { color: axisText }, axisLine: { show: true, onZero: false, lineStyle: { color: axisStroke } },
      axisTick: { show: false }, axisLabel: { color: axisText, fontSize: 11 },
      splitLine: { show: style.gridLines, lineStyle: { color: axisStroke, opacity: 0.65, type: [3, 4] } } },
    yAxis: { type: 'category', inverse: true, data: rows.map((_, index) => String(index)), triggerEvent: true,
      axisLine: { show: false }, axisTick: { show: false },
      splitArea: { show: style.rowGuides === 'bands', areaStyle: { color: ['transparent', rowTint.formatRgb()] } },
      splitLine: { show: style.rowGuides === 'rules', interval: 0, lineStyle: { color: rowTint.formatRgb(), width: 0.75 } },
      axisLabel: { ...wide.yAxis.axisLabel, align: 'left', color: foreground, fontSize: dense ? 10 : 12,
        interval: Math.max(automaticInterval, requestedInterval), hideOverlap: true,
        rich: {
          species: { fontSize: 12, lineHeight: compact ? 13 : 15, color: foreground },
          ko: { fontSize: 10, lineHeight: compact ? 11 : 12, color: axisText },
        } } },
    tooltip: { trigger: 'item', confine: true, renderMode: 'html', enterable: false,
      extraCssText: 'max-width: min(320px, 86vw); white-space: normal; overflow-wrap: anywhere;',
      formatter: ({ data: { cell } }) => [cell.speciesName, `${cell.koId} · ${metric.title} ${formatCorrelation(cell[metric.id])}`,
        `共同检出 ${cell.coDetected} 个样本`, ...(metric.id === 'coefficient' ? [
          `主分析 q ${formatAssociationProbability(cell.qValue)} · 敏感性 q ${formatAssociationProbability(cell.sensitivityQ)}`,
        ] : [])].map(escapeTooltipText).join('<br>') },
    series: scatterSelectionSeries({ id: 'association-points', type: 'scatter', cursor: 'pointer', z: 6, symbolSize, data: points,
      markLine: { z: 5, symbol: 'none', silent: true, label: { show: false }, lineStyle: { type: 'solid' }, data: [zeroLine, ...stems] } },
    selected, { color: selected?.itemStyle.color, size: selected && Math.max(8, symbolSize(selected.value)), outline: dark ? '#f4f7fb' : '#fff' }),
    media: [
      { query: { maxWidth: 440 }, option: dotLayout(rows, measure, 92, 2, dense) },
      { query: { minWidth: 441, maxWidth: 680 }, option: dotLayout(rows, measure, 144, 4, dense) },
      { option: wide },
    ],
  };
}

export default function JointMatrixViews({ data, metric, view, selectedSpecies, selectedKo, onPairChange, viewKey, heatmapStyle, heatmapPalette,
  ranked = false, dotRows, dotStyle = JOINT_DOT_DEFAULTS, dotPalette, busy = false }) {
  const { colorBlindFriendly } = useColorVision();
  const [clearedPair, setClearedPair] = useState(null);
  const heatmapActive = view === 'heatmap';
  const chartResize = useEChartContainerResize(!heatmapActive);
  const rows = useMemo(() => dotRows ?? (heatmapActive ? [] : rankedCells(data)), [data, dotRows, heatmapActive]);
  const fullHeight = Math.max(185, rows.length * dotRowHeight(dotStyle) + 52);
  const compressed = ranked && fullHeight > DOT_WINDOW_HEIGHT;
  const displayHeight = ranked && data.estimableCount > readableDotRows(dotStyle) ? DOT_WINDOW_HEIGHT : fullHeight;
  const pairKey = associationPairKey({ speciesId: selectedSpecies, koId: selectedKo });
  const activePair = clearedPair === pairKey ? null : pairKey;
  const selectedRow = rows.find(row => associationPairKey(row) === activePair);
  const fullDotOption = useMemo(() => {
    if (!rows.length) return null;
    const { colors } = dotPalette ?? jointDotPalettes(colorBlindFriendly)[0];
    const isSelected = cell => associationPairKey(cell) === activePair;
    return dotOption(rows, metric, colors, isSelected, data.sampleCount, dotStyle, false);
  }, [rows, metric, colorBlindFriendly, activePair, data.sampleCount, dotStyle, dotPalette]);
  const alternative = useMemo(() => {
    if (!compressed || !rows.length) return fullDotOption;
    const isSelected = cell => associationPairKey(cell) === activePair;
    const { colors } = dotPalette ?? jointDotPalettes(colorBlindFriendly)[0];
    return dotOption(rows, metric, colors, isSelected, data.sampleCount, dotStyle, true);
  }, [metric, rows, activePair, colorBlindFriendly, data.sampleCount, dotStyle, dotPalette, compressed, fullDotOption]);
  const alternativeName = dotRows ? '显著配对点图' : '关联点图';
  return <>
    {heatmapActive && <JointMatrixPlot data={data} metric={metric} selectedSpecies={selectedSpecies} selectedKo={selectedKo}
      onPairChange={onPairChange} viewKey={viewKey} heatmapStyle={heatmapStyle} palette={heatmapPalette} />}
    {!heatmapActive && (alternative ?
      <div className="joint-association-content" onKeyDown={event => {
        if (event.key === 'Escape' && !event.defaultPrevented && selectedRow) setClearedPair(pairKey);
      }}>
        <CartesianEChart key={view} option={alternative} notMerge ariaLabel={alternativeName} showDataTable={false} frameActions
          opts={dotRows ? { renderer: 'svg' } : undefined}
          {...chartResize}
          exportConfig={{ fileName: dotRows ? 'joint-significant-pairs' : `joint-association-${view}`,
            buildOption: () => fullDotOption, backgroundColor: alternative.backgroundColor, menu: {
              ...jointImageExportMenu(`导出${alternativeName}`, '导出当前视图中的物种与 KO 配对。'),
              ...(compressed && { suggestedSize: { width: 1200, height: fullHeight } }), ...(busy && { disabled: true }), text: '导出图像',
            } }}
          onEvents={{ click: event => {
            const cell = event.data?.cell ?? (event.componentType === 'yAxis' ? rows[Number(event.value)] : null);
            if (busy || !cell) return;
            const clicked = associationPairKey(cell);
            if (clicked === activePair) setClearedPair(pairKey);
            else {
              setClearedPair(null);
              if (clicked !== pairKey) onPairChange(cell);
            }
          } }}
          style={{ height: displayHeight }} />
        {selectedRow && <div className="joint-correlation-comparison__selection" role="group" aria-label="当前高亮配对">
          <span>{selectedRow.speciesName} × {selectedRow.koId}</span>
          <button type="button" className="analysis-button" onClick={() => setClearedPair(pairKey)}>取消高亮</button>
        </div>}
      </div> :
      <EmptyState message="当前范围没有可绘制的对象对。" />)}
  </>;
}
