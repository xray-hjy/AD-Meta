import { WorkspaceSlot } from '../../shared/charts/frame/WorkspaceSlots';
import { useMemo, useState } from 'react';
import { color, tickStep } from 'd3';
import { useColorVision } from '../../shared/accessibility/ColorVisionContext';
import ChartStyleToolbar from '../../shared/charts/appearance/ChartStyleToolbar';
import useChartStylePreferences from '../../shared/charts/appearance/useChartStylePreferences';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import { scatterSelectionSeries } from '../../shared/charts/echarts/scatterSelection';
import useEChartContainerResize from '../../shared/charts/echarts/useEChartContainerResize';
import ChartDataDownloads from '../../shared/charts/export/ChartDataDownloads';
import ChartContextBar from '../../shared/charts/frame/ChartContextBar';
import ChartFrame from '../../shared/charts/frame/ChartFrame';
import CollapsibleResultSection from '../../shared/charts/frame/CollapsibleResultSection';
import ChartTableAction from '../../shared/charts/frame/ChartTableAction';
import DataTableViewport from '../../shared/data-display/DataTableViewport';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import SegmentedControl from '../../shared/ui/selection/SegmentedControl';
import StyledSelect from '../../shared/ui/selection/StyledSelect';
import JointLinkedSample from './JointLinkedSample';
import JointPairScope from './JointPairScope';
import { associationEffectValues, downloadJointCsv, formatCorrelation, JOINT_EFFECT_COLUMNS, JOINT_METRICS, metricValue } from './jointAssociationModel';
import { JOINT_CHART_BACKGROUND_FIELD, jointDotBackground, jointDotPalettes } from './jointDotStyle';
import { jointImageExportMenu } from './jointImageExport';
import './joint-batch-comparison.css';

const BASELINE = '当前样本范围';
const BASELINE_KEY = 'scope';
const MODES = [
  { id: 'within', label: '批次内相关', description: '仅用该登记批次的样本，重新计算丰度秩与相关系数。' },
  { id: 'omit', label: '逐批排除', description: '每次排除一个登记批次，用剩余样本重新计算丰度秩与相关系数。' },
];
const DEFAULT_STYLE = {
  palette: 'auto', backgroundPaint: { mode: 'paper', color: '#fff' }, counts: true, values: false, reference: true, grid: true,
  axisRange: 'full',
};
const formatChange = value => value > 0 ? `+${formatCorrelation(value)}` : formatCorrelation(value);

function metricSamples(row, metric) {
  if (metric === 'groupDifference') return `AD n=${row.groupCounts.AD} · NC n=${row.groupCounts.NC}`;
  const count = { overall: row.sampleCount, ad: row.groupCounts.AD, nc: row.groupCounts.NC, adjusted: row.adjustedSampleCount }[metric];
  return `n=${count}`;
}

function scatterOption({ rows, metric, palette, style, selected, linkedBatchKey, title, subtitle }) {
  const fullExtent = metric.extent ?? 1;
  const padded = Math.max(.05, ...rows.map(row => Math.abs(row.estimate ?? 0) * 1.12));
  const step = tickStep(0, padded, 2);
  const extent = style.axisRange === 'fit' ? Math.min(fullExtent, Math.ceil(padded / step) * step) : fullExtent;
  const backgroundColor = jointDotBackground(style);
  const rgb = color(backgroundColor)?.rgb();
  const dark = rgb?.opacity > 0 && rgb.r * .213 + rgb.g * .715 + rgb.b * .072 < 128;
  const ink = dark ? '#edf1f7' : '#38465a';
  const baseline = rows[0].estimate;
  const points = rows.filter(row => row.estimate != null).map(row => ({
    row, value: [row.estimate, row.key], symbol: row.batch == null ? 'diamond' : 'circle',
    itemStyle: { color: row.batch == null || row.estimate === 0 ? ink : palette.colors[row.estimate > 0 ? 1 : 0] },
  }));
  const selectedPoint = points.find(point => point.row.key === selected);
  const rowsByKey = new Map(rows.map(row => [row.key, row]));
  const showReference = style.reference && baseline != null && Math.abs(baseline) > 1e-8;
  return {
    animation: false, backgroundColor,
    ...(title && { title: { text: title, subtext: subtitle, left: 12, top: 6, textStyle: { color: ink }, subtextStyle: { color: ink } } }),
    grid: { left: 158, right: 57, top: title ? 70 : 12, bottom: 48, outerBoundsMode: 'none' },
    media: [{ query: { maxWidth: 490 }, option: { grid: { left: 112, right: 39 }, yAxis: { axisLabel: { width: 100 } } } }],
    xAxis: { type: 'value', min: -extent, max: extent, splitNumber: 4, name: metric.title, nameLocation: 'middle', nameGap: 28,
      nameTextStyle: { color: ink }, axisLabel: { color: ink }, axisLine: { show: false },
      splitLine: { show: style.grid, lineStyle: { color: dark ? '#586477' : '#e5eaf0' } } },
    yAxis: { type: 'category', inverse: true, triggerEvent: true, data: rows.map(row => row.key), axisTick: { show: false }, axisLine: { show: false },
      axisLabel: { width: 145, color: ink, overflow: 'truncate', interval: 0, lineHeight: 15,
        rich: { linkedBatch: { color: dark ? '#f1cb91' : '#845b16', fontWeight: 'bold' } },
        formatter: key => {
          const row = rowsByKey.get(key);
          const label = key === linkedBatchKey ? `{linkedBatch|${row.label}}` : row.label;
          return `${label}${row.estimate == null ? '\n无法估计' : style.counts ? `\n${metricSamples(row, metric.id)}` : ''}`;
        } } },
    tooltip: { trigger: 'item', confine: true, renderMode: 'richText', formatter: ({ data: { row } }) => [
      row.label, `${metric.title} ${formatCorrelation(row.estimate)} · ${metricSamples(row, metric.id)}`,
      `共同检出 ${row.coDetected} / ${row.sampleCount}`, ...(row.omittedSampleCount != null ? [`已排除 ${row.omittedSampleCount} 个样本`] : []),
      ...(row.batch != null && row.change != null ? [`相对当前范围 ${formatChange(row.change)}`] : []),
    ].join('\n') },
    series: scatterSelectionSeries({ id: 'batch-association', type: 'scatter', cursor: 'pointer', symbolSize: 10, data: points,
      label: { show: style.values, formatter: ({ data }) => formatCorrelation(data.row.estimate), position: 'right', color: ink },
      markLine: { silent: true, symbol: 'none', label: { show: false }, data: [
        { xAxis: 0, lineStyle: { type: 'solid', color: dark ? '#8e9bac' : '#8a97a8' } },
        ...(showReference ? [{ xAxis: baseline, lineStyle: { color: dark ? '#f1cb91' : '#9b711f', type: 'dashed' } }] : []),
      ] },
    }, selectedPoint, { color: selectedPoint?.itemStyle.color, size: 10, outline: dark ? backgroundColor : '#fff' }),
  };
}

export default function JointBatchComparison({ data, context, sampleCodes, linkedSample }) {
  const [tableOpen, setTableOpen] = useState(false);
  const [mode, setMode] = useState('within');
  const [selectedMetric, setSelectedMetric] = useState('overall');
  const [order, setOrder] = useState('batch');
  const [picked, setPicked] = useState(null);
  const resize = useEChartContainerResize();
  const { colorBlindFriendly } = useColorVision();
  const preferences = useChartStylePreferences('joint-batch-comparison');
  const style = useMemo(() => ({ ...DEFAULT_STYLE, ...preferences.values }), [preferences.values]);
  const palettes = useMemo(() => jointDotPalettes(colorBlindFriendly), [colorBlindFriendly]);
  const palette = palettes.find(item => item.value === style.palette) ?? palettes[0];
  const fields = useMemo(() => [
    { key: 'palette', type: 'palette', label: '配色', discrete: true, options: palettes, description: '从左到右对应负值和正值。' },
    JOINT_CHART_BACKGROUND_FIELD,
    { key: 'counts', type: 'switch', label: '样本数' },
    { key: 'values', type: 'switch', label: '系数标签' },
    { key: 'axisRange', label: '横轴范围', options: [{ value: 'full', label: '完整范围' }, { value: 'fit', label: '贴合数据（含零）' }], more: true },
    { key: 'reference', type: 'switch', label: '基准线', more: true },
    { key: 'grid', type: 'switch', label: '网格线', more: true },
  ], [palettes]);
  const currentMode = MODES.find(item => item.id === mode);
  const metric = JOINT_METRICS.find(item => item.id === selectedMetric);
  const { withinBatch, leaveOneBatchOut, unknownBatchCount } = data.diagnostics;
  const baseline = metricValue(data, selectedMetric);
  const rows = useMemo(() => {
    const batches = (mode === 'within' ? withinBatch : leaveOneBatchOut).map(row => {
      const estimate = metricValue(row, selectedMetric);
      return { ...row, key: `batch:${row.batch}`, label: `${mode === 'omit' ? '排除' : ''}批次 ${row.batch}`, estimate,
        change: estimate != null && baseline != null ? estimate - baseline : null };
    });
    batches.sort((a, b) => {
      if (order === 'change') {
        const byChange = (Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0)) || Number(a.change == null) - Number(b.change == null);
        if (byChange) return byChange;
      }
      return a.batch.localeCompare(b.batch, 'zh', { numeric: true });
    });
    const { groupCounts, sampleCount, adjustedSampleCount, detection } = data;
    const effects = Object.fromEntries(JOINT_METRICS.map(item => [item.id, metricValue(data, item.id)]));
    return [{ ...effects, groupCounts, sampleCount, adjustedSampleCount, key: BASELINE_KEY, label: BASELINE,
      coDetected: detection.both, estimate: baseline, change: null }, ...batches];
  }, [baseline, data, leaveOneBatchOut, mode, order, selectedMetric, withinBatch]);
  const selected = rows.find(row => row.key === picked);
  const linkedInScope = linkedSample && data.points.some(point => point.sampleCode === linkedSample.sampleCode);
  const linkedBatchKey = linkedInScope && linkedSample.batch != null ? `batch:${linkedSample.batch}` : undefined;
  const selection = key => setPicked(current => current === key ? null : key);
  const estimableCount = rows.slice(1).filter(row => row.estimate != null).length;
  const coverageLabel = mode === 'within' ? '可估计批次' : '可估计排除方案';
  const coverage = `${coverageLabel} ${estimableCount} / ${rows.length - 1}`;
  const hasEstimates = baseline != null || estimableCount > 0;
  const chartHeight = 2 * Math.max(230, rows.length * 36 + 72);
  const option = useMemo(() => scatterOption({ rows, metric, palette, style, selected: picked, linkedBatchKey }),
    [rows, metric, palette, style, picked, linkedBatchKey]);
  const pairLabel = `${data.species.name || data.species.id} × ${data.ko.id}`;
  const caption = `基准 ${formatCorrelation(baseline)} · ${metricSamples(rows[0], selectedMetric)}`;
  const download = () => downloadJointCsv(`joint-batch-${mode}`, [
    'species_id', 'ko_id', 'comparison', 'batch', 'omitted_n', 'sample_n', 'ad_n', 'nc_n', 'co_detected_n', 'adjusted_n',
    ...JOINT_EFFECT_COLUMNS, 'displayed_metric', 'displayed_estimate', 'change_from_scope_estimate',
  ], rows.map(row => [data.species.id, data.ko.id, row.batch == null ? 'current_scope' : mode, row.batch, row.omittedSampleCount,
    row.sampleCount, row.groupCounts.AD, row.groupCounts.NC, row.coDetected, row.adjustedSampleCount,
    ...associationEffectValues(row), selectedMetric, row.estimate, row.change]), context, sampleCodes);

  return <ChartFrame layout="document" title="批次关联对照" subtitle={pairLabel}>
    <CollapsibleResultSection primary className="joint-pair-chart joint-batch-chart sheet-plot--bounded" title="批次相关系数" storageKey="admeta:joint:batch:fold"
      controls={<SegmentedControl compact role="group" aria-label="批次分析方式">
        {MODES.map(item => <button key={item.id} type="button" aria-pressed={mode === item.id} onClick={() => {
          if (mode !== item.id) { setPicked(null); setMode(item.id); }
        }}>{item.label}</button>)}
      </SegmentedControl>}
      actions={<ChartDataDownloads label="下载批次数据" actions={[{ label: '批次关联 CSV', onClick: download }]} />}>
      <div className="joint-pair-chart-body">
        <JointPairScope data={data} extra={<><span>{withinBatch.length} 个登记批次</span><span role="status">{coverage}</span></>}>
          <p>{currentMode.description}逐批排除用于查看结果对单个批次的敏感性。各次计算可能共享样本，变化幅度仅作描述。</p>
          <p>{metric.description}{context.methods?.estimability && ` ${context.methods.estimability}`} 表中保留无法估计的范围。{unknownBatchCount > 0 && ` ${unknownBatchCount} 个未登记批次的样本纳入基准，也保留在每次逐批排除中。`}</p>
        </JointPairScope>
        {linkedSample && <ChartContextBar summary={<>
          <JointLinkedSample sample={linkedSample} />
          <span>{linkedInScope ? '按当前分析范围计算各批次对照' : '该样本在当前分析范围外'}</span>
        </>} />}
        <div className="joint-batch-toolbar chart-frame__action-strip--fill">
          <div className="joint-pair-tool"><span>关联指标</span><StyledSelect aria-label="批次关联指标" value={selectedMetric} onChange={event => setSelectedMetric(event.target.value)}>
            {JOINT_METRICS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </StyledSelect></div>
          <div className="joint-pair-tool"><span>排序</span><StyledSelect aria-label="批次排序" value={order} onChange={event => setOrder(event.target.value)}>
            <option value="batch">按批次</option><option value="change" disabled={baseline == null}>按偏离基准幅度</option>
          </StyledSelect></div>
          <WorkspaceSlot name="style"><ChartStyleToolbar compact fields={fields} values={style} onChange={preferences.update} onReset={preferences.reset} /></WorkspaceSlot>
        </div>
        {hasEstimates ? <>
          {estimableCount === 0 && <p className="joint-batch-coverage-note" role="status">
            <strong>当前仅有基准值。</strong>{rows.length === 1
              ? '当前样本范围没有登记批次。'
              : '各项对照均无法估计当前指标。可切换关联指标，或在「批次关联数据」中核对各行样本数。'}
          </p>}
          <CartesianEChart {...resize} option={option} notMerge ariaLabel={`${currentMode.label} · ${metric.title} · ${coverage}`} frameActions showDataTable={false}
            style={{ height: chartHeight, maxHeight: chartHeight + 180 }}
            exportConfig={{ fileName: `joint-batch-${mode}-${selectedMetric}`, backgroundColor: option.backgroundColor,
              buildOption: () => scatterOption({ rows, metric, palette, style, title: `${currentMode.label} · ${metric.title}`,
                subtitle: `${pairLabel}  |  ${caption}  |  ${coverage}${style.axisRange === 'fit' ? '  |  横轴贴合数据（含零）' : ''}` }),
              menu: { ...jointImageExportMenu('导出批次对照图', `导出${currentMode.label} · ${metric.title}`), text: '导出图像' } }}
            onEvents={{ click: event => {
              const key = event.data?.row?.key ?? (event.componentType === 'yAxis' ? event.value : undefined);
              if (key != null) selection(key);
            } }} />
          <div className="joint-batch-legend" aria-label="批次对照图例">
            <span>◆ {BASELINE} · {caption}</span>
            {style.reference && baseline != null && Math.abs(baseline) > 1e-8 && <span><i aria-hidden="true" />虚线表示基准值</span>}
            {style.axisRange === 'fit' && <span>横轴贴合当前数据并包含零点</span>}
          </div>
        </> : <EmptyState message="当前指标在这些范围内无法估计。请切换指标，或在下表核对各范围的样本数。" />}
        {selected && <div className="joint-batch-selected" role="group" aria-label="选中计算范围" onKeyDown={event => {
          if (event.key === 'Escape') setPicked(null);
        }}>
          <strong>{selected.label}</strong><span>{metric.title} {formatCorrelation(selected.estimate)} · {metricSamples(selected, selectedMetric)}</span>
          <span>共同检出 {selected.coDetected} / {selected.sampleCount}</span>
          {selected.omittedSampleCount != null && <span>已排除 {selected.omittedSampleCount} 个样本</span>}
          {selected.change != null && <span>相对基准 {formatChange(selected.change)}</span>}
          <button type="button" className="analysis-button" onClick={() => setPicked(null)}>清除选中</button>
        </div>}
      </div>
    </CollapsibleResultSection>
    <ChartTableAction title="批次关联数据" open={tableOpen} onOpenChange={setTableOpen} summary={`${rows.length} 个计算范围`}>
      <DataTableViewport ariaLabel="批次关联对照表">
        <thead><tr><th scope="col">计算范围</th><th scope="col">样本数</th><th scope="col">AD / NC n</th><th scope="col">共同检出 n</th>
          <th scope="col">调整 n</th>{mode === 'omit' && <th scope="col">排除 n</th>}
          {JOINT_METRICS.map(item => <th key={item.id} scope="col" className={item.id === selectedMetric ? 'joint-association-active-metric' : undefined}>{item.label}</th>)}
          <th scope="col" title={`${metric.title}减去当前样本范围的同指标估计值`}>相对基准</th>
        </tr></thead>
        <tbody>{rows.map(row => <tr key={row.key} className={row.key === picked ? 'joint-batch-row--selected'
          : row.key === linkedBatchKey ? 'joint-linked-sample-row' : undefined}>
          <th scope="row"><button className="analysis-button joint-pair-count" type="button" aria-pressed={row.key === picked} onClick={() => { selection(row.key); setTableOpen(false); }}>{row.label}</button>
            {row.key === linkedBatchKey && <span className="joint-linked-sample-label">联动样本所在批次</span>}</th>
          <td>{row.sampleCount}</td><td>{row.groupCounts.AD} / {row.groupCounts.NC}</td><td>{row.coDetected}</td><td>{row.adjustedSampleCount}</td>
          {mode === 'omit' && <td>{row.omittedSampleCount ?? '—'}</td>}
          {JOINT_METRICS.map(item => <td key={item.id} className={item.id === selectedMetric ? 'joint-association-active-metric' : undefined}>
            {formatCorrelation(metricValue(row, item.id))}</td>)}
          <td>{formatChange(row.change)}</td>
        </tr>)}</tbody>
      </DataTableViewport>
      <p className="joint-pair-footnote">调整 n 为协变量信息完整的样本数。相对基准为每行估计值减去当前样本范围的同指标估计值。— 表示无法估计或不适用。</p>
    </ChartTableAction>
  </ChartFrame>;
}
