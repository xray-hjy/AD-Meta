import { useMemo, useState } from 'react';
import { useColorVision } from '../../shared/accessibility/ColorVisionContext';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import ChartDataDownloads from '../../shared/charts/export/ChartDataDownloads';
import { COLORBLIND_GROUP_COLORS, GROUP_COLORS } from '../../shared/charts/palettes/groupPalette';
import DataTableViewport from '../../shared/data-display/DataTableViewport';
import ResultDisclosure from '../../shared/data-display/ResultDisclosure';
import { associationEffectValues, downloadJointCsv, formatCorrelation, JOINT_EFFECT_COLUMNS, JOINT_METRICS } from './jointAssociationModel';

const BASELINE = '当前样本范围';

export function SensitivityPlot({ rows, includeOverall = false, fileName }) {
  const { colorBlindFriendly } = useColorVision();
  const colors = colorBlindFriendly ? COLORBLIND_GROUP_COLORS : GROUP_COLORS;
  const option = useMemo(() => ({
    animation: false,
    grid: { left: 112, right: 24, top: 54, bottom: 46 },
    legend: { top: 4, type: 'scroll', selectedMode: false },
    xAxis: { type: 'value', min: -1, max: 1, name: '相关系数', nameLocation: 'middle', nameGap: 24 },
    yAxis: { type: 'category', inverse: true, data: rows.map(row => row.label), axisLabel: { width: 94, overflow: 'truncate', interval: 0 } },
    tooltip: { trigger: 'item', renderMode: 'richText', formatter: ({ data, seriesName }) =>
      `${data.value[1]}\n${seriesName} ${formatCorrelation(data.value[0])} · n=${data.count}` },
    series: [
      ...(includeOverall ? [{ key: 'overall', name: '全范围', symbol: 'triangle', color: '#526075', count: row => row.sampleCount }] : []),
      { key: 'ad', name: 'AD 组', symbol: 'circle', color: colors.AD, count: row => row.groupCounts.AD },
      { key: 'nc', name: 'NC 组', symbol: 'diamond', color: colors.NC, count: row => row.groupCounts.NC },
      { key: 'adjusted', name: '协变量调整', symbol: 'rect', color: '#665238', count: row => row.adjustedSampleCount },
    ].map(({ key, name, symbol, color, count }, index) => ({
      name, type: 'scatter', symbol, symbolSize: 9, symbolOffset: [0, (index - 1) * 6], itemStyle: { color },
      data: rows.filter(row => Number.isFinite(row[key])).map(row => ({ value: [row[key], row.label], count: count(row) })),
      ...(index === 0 && { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: '#65728a' }, data: [{ xAxis: 0 }] } }),
    })),
  }), [colors, rows, includeOverall]);
  return <CartesianEChart option={option} ariaLabel={includeOverall ? '批次相关系数对照图' : 'AD、NC 和调整后相关系数的敏感性对照'} frameActions={Boolean(fileName)}
    exportConfig={fileName ? { fileName, menu: { label: '导出批次对照图' } } : undefined}
    showDataTable={false} style={{ height: 105 + rows.length * 31 }} />;
}

export default function JointPairDiagnostics({ data, context, sampleCodes }) {
  const [open, setOpen] = useState(false);
  const { diagnostics } = data;
  const rows = useMemo(() => [
    { ...data, coDetected: data.detection.both, key: 'all', label: BASELINE },
    { ...diagnostics.removeDoubleZeros, key: 'remove-double-zeros', label: '排除双零' },
    { ...diagnostics.bothDetectedOnly, key: 'both-detected', label: '仅共同检出' },
    ...diagnostics.leaveOneBatchOut.map(row => ({ ...row, key: `omit:${row.batch}`, label: `排除批次 ${row.batch}` })),
  ], [data, diagnostics]);
  const { bothDetectedOnly, leaveOneBatchOut, unknownBatchCount } = diagnostics;
  const download = () => downloadJointCsv('joint-pair-sensitivity',
    ['species_id', 'ko_id', 'scenario', 'omitted_batch', 'omitted_n', 'paired_n', 'ad_n', 'nc_n', 'adjusted_n', 'co_detected_n', ...JOINT_EFFECT_COLUMNS],
    rows.map(row => [data.species.id, data.ko.id, row.key, row.batch, row.omittedSampleCount ?? data.sampleCount - row.sampleCount,
      row.sampleCount, row.groupCounts.AD, row.groupCounts.NC, row.adjustedSampleCount, row.coDetected, ...associationEffectValues(row)]),
    context, sampleCodes);

  return <ResultDisclosure title="关联稳健性" summary={`共同检出 ${bothDetectedOnly.sampleCount} / ${data.sampleCount} · ${leaveOneBatchOut.length} 个登记批次`}
    open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    {open && <div className="joint-pair-chart-body">
      <div className="joint-pair-diagnostics-actions">
        <p>比较零值筛选和逐批排除下的相关系数。</p>
        <ChartDataDownloads label="下载敏感性分析" actions={[{ label: '敏感性分析 CSV', onClick: download }]} />
      </div>
      {rows.some(row => [row.ad, row.nc, row.adjusted].some(Number.isFinite)) && <SensitivityPlot rows={rows} />}
      <DataTableViewport ariaLabel="关联稳健性结果">
        <thead><tr><th scope="col">计算范围</th><th scope="col">样本数</th><th scope="col">AD / NC n</th>
          <th scope="col">共同检出 n</th><th scope="col">调整 n</th>
          {JOINT_METRICS.map(metric => <th key={metric.id} scope="col">{metric.label}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.key}>
          <th scope="row">{row.label}</th><td>{row.sampleCount}</td><td>{row.groupCounts.AD} / {row.groupCounts.NC}</td>
          <td>{row.coDetected}</td><td>{row.adjustedSampleCount}</td>
          {associationEffectValues(row).map((value, index) => <td key={JOINT_METRICS[index].id}>{formatCorrelation(value)}</td>)}
        </tr>)}</tbody>
      </DataTableViewport>
      <p className="joint-pair-footnote">每行按保留样本重新计算丰度秩。“AD − NC”为两组 ρ 的观测差值。“调整 n”为协变量完整的样本数。
        {unknownBatchCount > 0 && `逐批排除时保留 ${unknownBatchCount} 个未登记批次的样本。`}
      </p>
    </div>}
  </ResultDisclosure>;
}
