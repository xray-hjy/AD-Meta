import { useMemo } from 'react';
import { color } from 'd3';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import useEChartContainerResize from '../../shared/charts/echarts/useEChartContainerResize';
import { formatCorrelationBin } from './jointCorrelationBins';
import { correlationCountScale } from './jointCorrelationOverviewStyle';
import { jointDotBackground } from './jointDotStyle';
import { jointImageExportMenu } from './jointImageExport';

const TITLE = 'AD / NC 相关系数分布';
const countText = value => value.toLocaleString('zh-CN');
const EQUAL_LABEL = '两组 ρ 相等';
const EQUAL_NOTE = '对角线两侧：上方 NC ρ 较高，下方 AD ρ 较高。';
const SIGN_NOTE = '左上与右下象限的相关系数异号，近零处请核对配对数值。';

function overviewOption({ bins, cells }, paint, activeBin, style) {
  const width = 2 / bins;
  const backgroundColor = jointDotBackground(style);
  const rgb = color(backgroundColor)?.rgb();
  const dark = rgb?.opacity > 0 && rgb.r * .213 + rgb.g * .715 + rgb.b * .072 < 128;
  const foreground = dark ? '#eef3f9' : '#344259';
  const muted = dark ? '#d6e2ef' : '#516077';
  const gridColor = dark ? '#536277' : '#e8edf3';
  const identity = dark ? '#dde8f5' : '#384964';
  const correlationAxis = name => ({
    type: 'value', min: -1, max: 1, interval: .5, name, nameLocation: 'middle', nameGap: 31,
    nameTextStyle: { color: foreground, fontWeight: 600 }, axisLabel: { color: muted },
    axisLine: { show: true, onZero: false, lineStyle: { color: '#a8b3c4' } },
    splitLine: { show: style.grid, lineStyle: { color: gridColor } },
  });
  const guide = (data, type, lineStyle) => ({
    type: 'line', data, showSymbol: false, silent: true, tooltip: { show: false },
    lineStyle: { color: identity, type, width: 1, opacity: .55, ...lineStyle }, z: 4,
  });
  const diagonal = [[-1, -1], [1, 1]];
  return {
    animation: false, backgroundColor,
    grid: { left: 62, right: 22, top: 20, bottom: 64, outerBoundsMode: 'none' },
    xAxis: correlationAxis('AD 组 Spearman ρ'),
    yAxis: correlationAxis('NC 组 Spearman ρ'),
    tooltip: { trigger: 'item', confine: true, formatter: ({ dataIndex }) => {
      const cell = cells[dataIndex];
      return cell ? [
        `${countText(cell.count)} 对`, `AD ρ ${formatCorrelationBin(cell.adBin, bins)}`,
        `NC ρ ${formatCorrelationBin(cell.ncBin, bins)}`, '点击查看这个色格内的全部配对',
      ].join('<br>') : '';
    } },
    series: [
      { type: 'custom', name: '每格配对数', dimensions: ['AD ρ', 'NC ρ', '配对数'], encode: { x: 0, y: 1 },
        data: cells.map(({ adBin, ncBin, count }) => [-1 + (adBin + .5) * width, -1 + (ncBin + .5) * width, count]),
        renderItem: (params, api) => {
          const [x, y] = api.coord([api.value(0), api.value(1)]);
          const [w, h] = api.size([width, width]);
          const cell = cells[params.dataIndex];
          const selected = activeBin?.adBin === cell.adBin && activeBin.ncBin === cell.ncBin;
          return { type: 'rect', shape: { x: x - w / 2, y: y - h / 2, width: w, height: h },
            style: { fill: paint(api.value(2)), ...(style.cellBorders && { stroke: dark ? '#ffffff55' : '#1e344745', lineWidth: .6 }),
              ...(selected && { stroke: '#ae7315', lineWidth: 2 }) }, z2: selected ? 1 : 0 };
        } },
      ...(style.zeroLines ? [guide([[0, -1], [0, 1]], 'dotted'), guide([[-1, 0], [1, 0]], 'dotted')] : []),
      ...(style.identity ? [guide(diagonal, 'dashed', { color: dark ? '#172033' : '#fff', width: 3.2, opacity: .92 }),
        guide(diagonal, 'dashed', { width: 1.4, opacity: 1 })] : []),
    ],
  };
}

export default function JointCorrelationOverview({ overview, groups, activeBin, onSelectBin, style }) {
  const resize = useEChartContainerResize();
  const { paint, legend, label } = useMemo(() => correlationCountScale(Math.max(1, ...overview.cells.map(cell => cell.count)), style),
    [overview.cells, style]);
  const option = useMemo(() => overviewOption(overview, paint, activeBin, style), [overview, paint, activeBin, style]);
  const noteText = [style.identity && EQUAL_NOTE, SIGN_NOTE].filter(Boolean).join(' ');
  const buildExport = ({ size }) => {
    const top = style.legend ? 95 : 59;
    const bottom = style.notes ? 80 : 58;
    const plotSize = Math.min(size.width - 84, size.height - top - bottom);
    const ink = option.xAxis.nameTextStyle.color;
    const legendItems = legend.flatMap((count, index) => [
      { type: 'rect', shape: { x: index * 82, y: 1, width: 14, height: 10 }, style: { fill: paint(count) } },
      { type: 'text', style: { x: index * 82 + 18, y: 0, text: countText(count), fill: ink, fontSize: 11 } },
    ]);
    if (style.identity) {
      const x = legend.length * 82;
      legendItems.push(
        { type: 'line', shape: { x1: x, x2: x + 20, y1: 6, y2: 6 },
          style: { stroke: ink, lineWidth: 1.4, lineDash: [4, 3] } },
        { type: 'text', style: { x: x + 25, y: 0, text: EQUAL_LABEL, fill: ink, fontSize: 11 } },
      );
    }
    return {
      ...overviewOption(overview, paint, null, style),
      grid: { left: (size.width - plotSize + 40) / 2, top, width: plotSize, height: plotSize },
      title: { left: 'center', top: 5, text: TITLE, textStyle: { color: ink }, subtextStyle: { color: ink },
        subtext: `AD n = ${groups.AD} · NC n = ${groups.NC} · ${countText(overview.estimableCount)} 对${style.legend ? `\n${label}` : ''}` },
      graphic: { elements: [
        ...(style.legend ? [{ type: 'group', top: 74, left: 'center', silent: true, children: legendItems }] : []),
        ...(style.notes ? [{ type: 'text', left: 16, bottom: 12, silent: true,
          style: { text: noteText, width: size.width - 32, overflow: 'break', fill: ink, fontSize: 11 } }] : []),
      ] },
    };
  };
  return <div className="joint-correlation-overview">
    {style.legend && <div className="joint-correlation-overview__legend" role="group" aria-label="相关分布图例">
      <strong>{label}</strong>
      <div className="joint-correlation-overview__swatches" aria-label="计数色阶">
        {legend.map(count => <span key={count}><i style={{ backgroundColor: paint(count) }} />{countText(count)}</span>)}
      </div>
      <span className="joint-correlation-overview__identity" data-visible={style.identity}><i aria-hidden="true" />{EQUAL_LABEL}</span>
    </div>}
    <div className="joint-correlation-figure">
      <CartesianEChart {...resize} option={option} notMerge style={{ height: '100%' }} ariaLabel={TITLE} showDataTable={false}
        frameActions onEvents={{ click: ({ seriesIndex, dataIndex }) => {
          if (seriesIndex === 0 && overview.cells[dataIndex]) onSelectBin({ ...overview.cells[dataIndex], bins: overview.bins });
        } }} exportConfig={{ fileName: 'joint-ad-nc-correlation-distribution', backgroundColor: option.backgroundColor, buildOption: buildExport,
          menu: { ...jointImageExportMenu(`导出${TITLE}`, '导出当前候选范围内所有可计算配对的相关系数分布。'), text: '导出图像' } }} />
    </div>
    {style.notes && <div className="joint-correlation-overview__notes" role="note" aria-label="相关分布读图说明">
      {style.identity && <span>{EQUAL_NOTE}</span>}
      <span>{SIGN_NOTE}</span>
      <span>点击色格，按 |Δρ| 浏览格内配对。</span>
    </div>}
  </div>;
}
