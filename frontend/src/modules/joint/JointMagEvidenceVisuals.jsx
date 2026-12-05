import { useMemo, useRef } from 'react';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import { jointImageExportMenu } from './jointImageExport';
import { MAG_TIER_COLORS, magPhylumPlot, magQualityPlot, magUnitPlot } from './jointMagEvidencePlots';

export const MAG_EVIDENCE_VIEWS = [
  { key: 'units', name: '单位点阵', use: '每个点代表一个有注释的 MAG，按注释基因数分档。' },
  { key: 'phylum', name: 'GTDB 门级构成', use: '比较各门的注释分布，分母为该门的全部代表 MAG。' },
  { key: 'quality', name: 'MAG 质量散点图', use: '检查有注释 MAG 的完整度和污染度，按基因数区分。' },
  { key: 'chart', name: '基因数排名', use: '按注释基因数逐个浏览 MAG，点击条形打开基因注释。' },
  { key: 'table', name: 'MAG 明细', use: '查看 MAG 编号、GTDB 分类、质量指标和注释记录。' },
];

const gridStroke = '#dce5ef';
const [, teal, darkTeal, ochre] = MAG_TIER_COLORS;

export function MagEvidencePreview({ view }) {
  return <svg viewBox="0 0 288 108" fill="none" aria-hidden="true">
    {view === 'units' ? <>
      {[36, 64].map(y => <path key={y} d={`M22 ${y}H268`} stroke={gridStroke} />)}
      {[2, 14, 37].map((size, i) => Array.from({ length: size }, (_, j) => (
        <circle key={`${i}-${j}`} cx={36 + 10 * (j % 21)} cy={[23, 50, 77][i] + Math.floor(j / 21) * 10}
          r="2.7" fill={[ochre, darkTeal, teal][i]} />
      )))}
    </> : view === 'phylum' ? <>
      {[36, 88, 140, 192, 244].map(x => <path key={x} d={`M${x} 12V92`} stroke={gridStroke} />)}
      {[.22, .42, .13, .56, .06].map((positive, i) => {
        const widths = [208 * (1 - positive), 208 * positive * .66, 208 * positive * .34];
        return <g key={positive}>{widths.map((width, k) => <rect key={k} x={36 + widths.slice(0, k).reduce((a, b) => a + b, 0)}
          y={15 + 16 * i} width={width} height="9" fill={MAG_TIER_COLORS[k]} />)}</g>;
      })}
    </> : view === 'quality' ? <>
      {[22, 46, 70, 94].map(y => <path key={y} d={`M34 ${y}H262`} stroke={gridStroke} />)}
      <path d="M34 15v79h228" stroke="#98a8bb" />
      {[[67,40],[86,82],[129,60],[154,75],[177,35],[190,62],[196,82],[207,52],[209,85],[216,73],[226,85],[240,27],[243,78],[252,61],[253,84]].map(([x,y], i) => (
        <circle key={x} cx={x} cy={y} r={i % 3 ? 3.6 : 4.4} fill={i % 3 ? teal : darkTeal} fillOpacity=".77" />
      ))}
      <path d="m63 54 5 5-5 5-5-5zM224 69l5 5-5 5-5-5z" fill={ochre} />
    </> : view === 'chart' ? <>
      {[43, 116, 189, 262].map(x => <path key={x} d={`M${x} 12V96`} stroke={gridStroke} />)}
      {[215, 175, 175, 113, 113, 113].map((width, i) => <rect key={i} x="43" y={14 + i * 14} width={width} height="7" rx="3.5" fill={darkTeal} />)}
    </> : <>
      <rect x="27" y="14" width="234" height="79" rx="5" stroke={gridStroke} />
      <rect x="28" y="15" width="232" height="16" fill="#f5edde" />
      {[31, 46, 61, 76].map(y => <path key={y} d={`M28 ${y}H260`} stroke={gridStroke} />)}
      {[23,39,54,69,84].flatMap(y => [[38,67],[122,44],[190,22],[227,18]].map(([x,width]) =>
        <rect key={`${x}-${y}`} x={x} y={y - 2} width={width} height="4" rx="2" fill={y === 23 ? '#a48b65' : '#a7b6c6'} />))}
    </>}
  </svg>;
}

export default function JointMagEvidenceVisuals({ view, items, composition, selectedId, onMag, onSegment, koId, revision }) {
  const focusOrigin = useRef(null);
  const plot = useMemo(() => {
    if (view === 'units') return magUnitPlot(items, selectedId);
    if (view === 'quality') return magQualityPlot(items, selectedId);
    return composition ? magPhylumPlot(composition) : null;
  }, [view, items, composition, selectedId]);
  const events = useMemo(() => ({ click: event => {
    if (event.componentType !== 'series') return;
    if (event.data?.row) onMag(event.data.row, focusOrigin.current);
    else if (view === 'phylum' && event.data?.value > 0) onSegment({ phylum: event.data.name, geneCount: event.data.geneCount });
  } }), [view, onMag, onSegment]);
  if (!plot) return null;
  if (view === 'units' && !items.length) return <EmptyState message="此 MAG 发布中未检到该 KO 的基因注释。" />;
  if (view === 'quality' && !plot.observedCount) return <EmptyState message="当前有该 KO 注释的 MAG 暂无完整度和污染度可供绘图。" />;
  if (view === 'phylum' && !composition.rows.length) return <EmptyState message="此发布的代表 MAG 目录为空。" />;

  const title = MAG_EVIDENCE_VIEWS.find(item => item.key === view).name;
  const note = view === 'phylum' ? '右侧为有注释数 / 该门总数。0 条表示该发布无该 KO 的注释记录。点击色段筛选明细。'
    : view === 'quality' ? `有注释的 ${items.length} 个 MAG 中，${plot.observedCount} 个同时有完整度和污染度。点击散点查看基因注释。`
      : `${items.length} 个有注释的代表 MAG。点击点阵中的任一点查看基因注释。`;
  return <div ref={focusOrigin} tabIndex={-1} role="group" aria-label={title}>
    <p className="joint-aux-note joint-mag-evidence__plot-note">{note}</p>
    <CartesianEChart option={plot.option} onEvents={events} notMerge ariaLabel={`${koId} · ${title}`} showDataTable={false}
      frameActions style={{ height: plot.height }}
      exportConfig={{ fileName: `joint-${koId}-mag-${view}`, format: 'svg', minHeight: plot.height,
        prepareOption: option => ({ ...option, title: { text: `${koId} · ${title}`, subtext: `MAG 发布 ${revision}`, left: 16, top: 8 },
          grid: { ...option.grid[0], top: option.grid[0].top + 62 }, legend: option.legend?.map(legend => ({ ...legend, top: legend.top + 62 })) }),
        menu: { ...jointImageExportMenu(`导出${title}`, note), label: '导出图像', text: '导出图像',
          suggestedSize: { width: 1100, height: plot.height + 62 }, minimumSize: { height: plot.height + 62 } } }} />
  </div>;
}
