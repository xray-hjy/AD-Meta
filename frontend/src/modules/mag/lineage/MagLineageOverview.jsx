import CartesianEChart from '../../../shared/charts/echarts/CartesianEChart';
import ChartContextBar from '../../../shared/charts/frame/ChartContextBar';
import { ChartStyleControl } from '../../../shared/charts/appearance/ChartStyleToolbar';
import ProjectionLoadingState from '../../../analysis/session/projections/ProjectionLoadingState';
import CollapsibleResultSection from '../../../shared/charts/frame/CollapsibleResultSection';

export function lineageSizeOption(bins, selected) {
  return {
    animation: false,
    tooltip: { trigger: 'item', renderMode: 'richText', confine: true,
      formatter: p => `${p.name} 个成员 / 簇\n${p.value} 个聚类\n点击筛选下方聚类表` },
    grid: { left: 64, right: 24, top: 36, bottom: 62 },
    xAxis: { type: 'category', data: bins.map(bin => bin.label), name: '每簇成员数', nameLocation: 'middle', nameGap: 34 },
    yAxis: { type: 'value', min: 0, minInterval: 1, name: '聚类数' },
    media: [{ query: { maxWidth: 480 }, option: {
      grid: { left: 38, right: 12, bottom: 74 },
      xAxis: { nameGap: 48, axisLabel: { rotate: 35, fontSize: 10, hideOverlap: true } },
    } }],
    series: [{ type: 'bar', barMaxWidth: 64, labelLayout: { hideOverlap: true }, label: { show: true, position: 'top' },
      data: bins.map(bin => ({ name: bin.label, value: bin.count, binId: bin.id,
        itemStyle: { color: selected === bin.id ? '#a44060' : '#658f9b', opacity: selected && selected !== bin.id ? .5 : 1 } })) }],
  };
}

export default function MagLineageOverview({ data, selected, onSelect, loading }) {
  const bins = data?.sizeDistribution || [];
  const select = id => { if (!loading) onSelect(id === selected ? '' : id); };
  return <CollapsibleResultSection primary title="聚类大小分布" storageKey="admeta:mag:lineage-overview:fold" className="mag-lineage-overview"
    summary={data ? `全部匹配 ${data.matchedTotal ?? data.total} 个聚类` : null}
    controls={data && <ChartStyleControl field={{ key: 'size', type: 'segments', label: '聚类大小分档', disabled: loading,
      options: bins.map(bin => ({ value: bin.id, label: `${bin.label} 个成员：${bin.count} 簇`, disabled: !bin.count && selected !== bin.id })) }}
      value={selected} onChange={(_key, value) => select(value)} />}
    actions={selected ? <button type="button" className="analysis-button" onClick={() => onSelect('')}>清除分档筛选</button> : null}>
    <ChartContextBar summary={<span>{selected ? '聚类表按所选分档筛选' : '聚类表显示全部分档'}</span>} label="分档口径">
      <p>直方图统计搜索、映射状态和低 ANI 条件下的全部聚类。点击柱或工具栏分档筛选下方聚类表，直方图保留各档计数。</p>
    </ChartContextBar>
    {!data ? <ProjectionLoadingState message="正在读取 dRep 聚类摘要…" compact /> : <CartesianEChart option={lineageSizeOption(bins, selected)} opts={{ renderer: 'svg' }} notMerge showDataTable={false} frameActions
      ariaLabel="dRep 聚类大小分布" style={{ height: 'clamp(280px, 29dvh, 360px)' }}
      exportConfig={{ fileName: `ADMeta-lineage-size-${data.provenance.dataFingerprint.slice(0, 12)}`, format: 'svg', minWidth: 1100, minHeight: 640, title: '导出聚类大小分布 SVG' }}
      onEvents={{ click: p => { if (p.data?.binId) select(p.data.binId); } }} />}
  </CollapsibleResultSection>;
}
