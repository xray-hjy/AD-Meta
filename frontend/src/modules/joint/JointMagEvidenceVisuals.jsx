import { useMemo, useRef } from 'react';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import { jointImageExportMenu } from './jointImageExport';
import { magPhylumPlot, magQualityPlot, magUnitPlot } from './jointMagEvidencePlots';

export const MAG_EVIDENCE_VIEWS = [
  { key: 'units', name: '单位点阵', use: '按注释基因数分档，每个点代表一个 MAG' },
  { key: 'phylum', name: 'GTDB 门级构成', use: '比较各门有注释的 MAG 占该门代表 MAG 的比例' },
  { key: 'quality', name: 'MAG 质量散点图', use: '查看有注释 MAG 的完整度与污染度' },
  { key: 'chart', name: '基因数排名', use: '按注释基因数排序，选择条形查看基因注释' },
  { key: 'table', name: 'MAG 明细', use: '查看 MAG 编号、GTDB 分类、质量指标和注释记录' },
];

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
      frameActions style={{ height: view === 'quality' ? 'clamp(410px, 45dvh, 550px)' : plot.height }}
      exportConfig={{ fileName: `joint-${koId}-mag-${view}`, format: 'svg', minHeight: plot.height,
        prepareOption: option => ({ ...option, title: { text: `${koId} · ${title}`, subtext: `MAG 发布 ${revision}`, left: 16, top: 8 },
          grid: { ...option.grid[0], top: option.grid[0].top + 62 }, legend: option.legend?.map(legend => ({ ...legend, top: legend.top + 62 })) }),
        menu: { ...jointImageExportMenu(`导出${title}`, note), label: '导出图像', text: '导出图像',
          suggestedSize: { width: 1100, height: plot.height + 62 }, minimumSize: { height: plot.height + 62 } } }} />
  </div>;
}
