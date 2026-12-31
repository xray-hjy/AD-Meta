import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useColorVision } from '../../shared/accessibility/ColorVisionContext';
import ChartStyleToolbar from '../../shared/charts/appearance/ChartStyleToolbar';
import useChartStylePreferences from '../../shared/charts/appearance/useChartStylePreferences';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import useEChartContainerResize from '../../shared/charts/echarts/useEChartContainerResize';
import ChartDataDownloads from '../../shared/charts/export/ChartDataDownloads';
import ChartContextBar from '../../shared/charts/frame/ChartContextBar';
import ChartSupplement from '../../shared/charts/frame/ChartSupplement';
import ResultAction from '../../shared/data-display/ResultAction';
import ChartFrame from '../../shared/charts/frame/ChartFrame';
import CollapsibleResultSection from '../../shared/charts/frame/CollapsibleResultSection';
import ChartTableAction from '../../shared/charts/frame/ChartTableAction';
import { AD_NC_PALETTE_FIELD, resolveAdNcPalette } from '../../shared/charts/palettes/adNcPalettes';
import { COLORBLIND_GROUP_COLORS, GROUP_COLORS } from '../../shared/charts/palettes/groupPalette';
import DataTableViewport from '../../shared/data-display/DataTableViewport';
import { escapeTooltipText } from '../../shared/lib/tooltipHtml';
import SegmentedControl from '../../shared/ui/selection/SegmentedControl';
import JointLinkedSample from './JointLinkedSample';
import { downloadJointCsv, sourceLabel } from './jointAssociationModel';
import { jointImageExportMenu } from './jointImageExport';
import './joint-cohorts.css';

const VIEWS = {
  layers: { label: '矩阵配对', names: ['可配对', '未配对'], columns: ['paired', 'unpaired'],
    denominator: '各丰度矩阵的样本数', denominatorId: 'source_matrix_samples',
    note: '按样本编号取物种和 KO 矩阵的交集。两条中的「可配对」是同一批样本。' },
  batches: { label: '批次构成', names: ['AD', 'NC'], columns: ['ad', 'nc'],
    denominator: '各批次的配对样本数', denominatorId: 'paired_samples_in_batch',
    note: '比较已配对样本在各批次中的 AD / NC 构成。批次未登记的样本单独列出。' },
  metadata: { label: '协变量覆盖', names: ['已登记', '缺失'], columns: ['recorded', 'missing'],
    denominator: '当前版本的全部配对样本数', denominatorId: 'paired_samples_in_run',
    note: '「三项均已登记」要求同一样本的年龄、性别和批次齐全。调整后秩相关还需满足样本量与变异条件。' },
};
const MATERIALS = [['species', '物种丰度'], ['ko', 'KO 丰度']];
const COVARIATES = [['age', '年龄'], ['sex', '性别'], ['batch', '批次']];
const COVERAGE_PALETTE = { key: 'coveragePalette', label: '配色', type: 'palette', discrete: true, options: [
  { value: 'blue', label: '深蓝 / 银灰', colors: ['#2b648a', '#a8b4c2'] },
  { value: 'teal', label: '墨青 / 银灰', colors: ['#227469', '#a8b4c2'] },
  { value: 'plum', label: '深紫 / 银灰', colors: ['#795495', '#a8b4c2'] },
] };
const LABEL_FIELD = { key: 'values', label: '条内数值', type: 'switch' };
const formatCount = count => count.toLocaleString('zh-CN');
const formatShare = (count, total) => total ? `${(100 * count / total).toFixed(1)}%` : '—';

function coverageRows({ coverage, samples }) {
  const paired = coverage.paired;
  const layers = MATERIALS.map(([id, label]) => ({ id, label, total: coverage[id], counts: [paired, coverage[id] - paired] }));
  const batches = new Map();
  for (const sample of samples) {
    const counts = batches.get(sample.batch) ?? [0, 0];
    counts[sample.group === 'AD' ? 0 : 1] += 1;
    batches.set(sample.batch, counts);
  }
  const batchRows = [...batches].sort(([a], [b]) => a == null ? 1 : b == null ? -1 : a.localeCompare(b, 'zh-CN', { numeric: true }))
    .map(([batch, counts]) => ({ id: batch, label: batch == null ? '批次未登记' : `批次 ${batch}`, total: counts[0] + counts[1], counts }));
  const metadata = [...COVARIATES, ['complete', '三项均已登记']].map(([id, label]) => {
    const recorded = samples.filter(sample => id === 'complete'
      ? COVARIATES.every(([field]) => sample[field] != null)
      : sample[id] != null).length;
    return { id, label, total: samples.length, counts: [recorded, samples.length - recorded] };
  });
  return { layers, batches: batchRows, metadata };
}

function coverageOption({ rows, view, percent, colors, values, linkedBatch, title, subtitle }) {
  return {
    animation: false,
    ...(title && { title: { text: title, subtext: subtitle, left: 'center', top: 8 } }),
    grid: { left: 102, right: 24, top: title ? 109 : 44, bottom: 48 },
    legend: { top: title ? 72 : 8, selectedMode: false },
    tooltip: { trigger: 'item', confine: true, formatter: ({ data, seriesName }) =>
      `${escapeTooltipText(data.label)} · ${seriesName}<br>${formatCount(data.count)} / ${formatCount(data.total)} 个样本（${formatShare(data.count, data.total)}）` },
    xAxis: { type: 'value', min: 0, max: percent ? 100 : undefined, minInterval: 1,
      name: percent ? '样本比例' : '样本数', nameLocation: 'middle', nameGap: 30,
      axisLabel: { hideOverlap: true, showMaxLabel: true, formatter: value => percent ? `${value}%` : value } },
    media: [{ query: { maxWidth: 360 }, option: { xAxis: { splitNumber: 2 } } }],
    yAxis: { type: 'category', inverse: true, data: rows.map(row => row.label), axisTick: { show: false },
      axisLabel: { width: 92, overflow: 'truncate',
        rich: { linkedBatch: { color: '#845b16', fontWeight: 'bold' } },
        formatter: label => label === linkedBatch ? `{linkedBatch|${label}}` : label } },
    series: view.names.map((name, index) => ({
      name, type: 'bar', stack: 'sample-coverage', barMaxWidth: title ? 27 : 42, itemStyle: { color: colors[index] },
      labelLayout: { hideOverlap: true },
      label: { show: values, position: 'inside', color: '#111827', backgroundColor: 'rgba(255,255,255,.93)',
        borderRadius: 3, padding: [2, 4], formatter: ({ data }) => data.count && data.count / data.total >= .12
          ? (percent ? formatShare(data.count, data.total) : formatCount(data.count)) : '' },
      data: rows.map(({ label, counts, total }) => ({ label, count: counts[index], total,
        value: percent && total ? 100 * counts[index] / total : counts[index] })),
    })),
  };
}

export default function JointCohorts({ context, linkedSample }) {
  const { cohortKey, cohortName, runName, runKey, sources, samples, groupCounts, covariateSource } = context;
  const [active, setActive] = useState(linkedSample ? 'batches' : 'layers');
  const [percent, setPercent] = useState(false);
  const { colorBlindFriendly } = useColorVision();
  const resize = useEChartContainerResize();
  const preferences = useChartStylePreferences('joint-cohort-coverage');
  const allRows = useMemo(() => coverageRows(context), [context]);
  const rows = allRows[active];
  const linkedBatch = linkedSample && active === 'batches' ? rows.find(row => row.id === linkedSample.batch) : undefined;
  const view = VIEWS[active];
  const global = colorBlindFriendly ? COLORBLIND_GROUP_COLORS : GROUP_COLORS;
  const groupPalettes = [{ value: 'global', label: '跟随全局', colors: [global.AD, global.NC] }, ...AD_NC_PALETTE_FIELD.options];
  const paletteField = active === 'batches' ? { ...AD_NC_PALETTE_FIELD, options: groupPalettes } : COVERAGE_PALETTE;
  const palette = resolveAdNcPalette(preferences.values[paletteField.key], paletteField.options);
  const style = { ...preferences.values, [paletteField.key]: palette.value, values: preferences.values.values !== false };
  const plotInput = { rows, view, percent, colors: palette.colors, values: style.values };
  const option = coverageOption({ ...plotInput, linkedBatch: linkedBatch?.label });
  const height = Math.max(182, 88 + rows.length * 36);
  const sourceNames = { species: context.species?.length, ko: context.kos?.length };
  const download = () => downloadJointCsv(`joint-cohort-${active}`,
    ['view', 'stratum_id', 'stratum', 'denominator', 'sample_n', ...view.columns.map(key => `${key}_n`),
      'metadata_release', 'metadata_revision'], rows.map(row => [active, row.id, row.label, view.denominatorId,
      row.total, ...row.counts, covariateSource?.release, covariateSource?.revision]), context, []);

  return <ChartFrame title="队列覆盖" subtitle={`${cohortName || cohortKey} · ${runName || runKey}`} layout="document">
    <div className="joint-cohorts">
      <CollapsibleResultSection primary title="样本覆盖" summary={`${formatCount(samples.length)} 个配对样本`} className="joint-cohorts__chart sheet-plot--bounded"
        actions={<><ChartStyleToolbar compact foldable fields={[paletteField, LABEL_FIELD]} values={style}
          onChange={preferences.update} onReset={preferences.reset} />
          <ChartDataDownloads label="下载覆盖数据" actions={[{ label: `${view.label} CSV`, onClick: download }]}
            description="导出当前视图的分层样本数、分母和数据版本。" /></>}>
        <div className="joint-cohorts__chart-body">
          <ChartContextBar label="范围与口径" summary={<><strong>{view.label}</strong>
            <span>当前分析版本</span><span>AD {formatCount(groupCounts.AD)} · NC {formatCount(groupCounts.NC)}</span>
            {linkedSample && <JointLinkedSample sample={linkedSample} />}</>}>
            <p>{view.note} 比例以{view.denominator}为分母。</p>
          </ChartContextBar>
          <div className="joint-cohorts__controls">
            <SegmentedControl compact role="group" aria-label="覆盖视图">
              {Object.entries(VIEWS).map(([key, item]) => <button key={key} type="button" aria-pressed={key === active}
                onClick={() => setActive(key)}>{item.label}</button>)}
            </SegmentedControl>
            <SegmentedControl compact role="group" aria-label="覆盖数值口径">
              <button type="button" aria-pressed={!percent} onClick={() => setPercent(false)}>样本数</button>
              <button type="button" aria-pressed={percent} onClick={() => setPercent(true)}>比例</button>
            </SegmentedControl>
          </div>
          <CartesianEChart {...resize} option={option} notMerge ariaLabel={`${view.label}条形图`} frameActions showDataTable={false}
            style={{ height, maxHeight: height + Math.min(220, rows.length * 96), width: '100%' }} exportConfig={{ fileName: `joint-cohort-${active}`,
              buildOption: () => coverageOption({ ...plotInput, title: `${cohortName || cohortKey} · ${view.label}`,
                subtitle: `${runKey} · ${percent ? `比例分母为${view.denominator}` : '单位为样本数'}` }),
              menu: { ...jointImageExportMenu('导出覆盖图', `导出当前「${view.label}」图形。`), text: '导出图像',
                suggestedSize: { width: 1000, height: Math.max(430, height + 75) }, minimumSize: { height: Math.max(420, height + 65) } },
            }} />
        </div>
      </CollapsibleResultSection>
      <ChartTableAction title={`${view.label}明细`} summary={`${rows.length} 项`}>
        <DataTableViewport ariaLabel={`${view.label}数据表`} maxHeight={440}>
          <thead><tr><th scope="col">{active === 'batches' ? '批次' : active === 'layers' ? '数据层' : '协变量'}</th>
            <th scope="col">样本数</th>{view.names.map(name => <th key={name} scope="col">{name} n（%）</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.id ?? 'unknown'} className={row === linkedBatch ? 'joint-linked-sample-row' : undefined}>
            <th scope="row">{row.label}{row === linkedBatch && <span className="joint-linked-sample-label">联动样本所在批次</span>}</th>
            <td>{formatCount(row.total)}</td>
            {row.counts.map((count, index) => <td key={view.names[index]}>{formatCount(count)}（{formatShare(count, row.total)}）</td>)}</tr>)}</tbody>
        </DataTableViewport>
      </ChartTableAction>
      <ChartSupplement><ResultAction kind="info" title="数据来源与修订" summary={runName || runKey}>
        <div className="joint-cohorts__sources">
          {MATERIALS.map(([axis, label]) => <div key={axis} className="joint-cohorts__source">
            <h4>{label}</h4>
            <dl>
              <dt>数据集</dt><dd>{sources[axis].datasetSlug}</dd>
              <dt>特征数</dt><dd>{formatCount(sourceNames[axis] ?? 0)}</dd>
              <dt>丰度口径</dt><dd>{sourceLabel(context, axis)}</dd>
              <dt>归一化</dt><dd>{sources[axis].normalization}</dd>
              <dt>产物</dt><dd><code>{sources[axis].artifactKey}</code></dd>
              <dt>修订</dt><dd><code>{sources[axis].revision}</code></dd>
            </dl>
          </div>)}
          <div className="joint-cohorts__source">
            <h4>队列样本登记</h4>
            <dl>
              <dt>队列标识</dt><dd><code>{cohortKey}</code></dd>
              <dt>分析版本</dt><dd><code>{runKey}</code></dd>
              <dt>队列发布</dt><dd><code>{covariateSource?.release || '—'}</code></dd>
              <dt>样本修订</dt><dd><code>{covariateSource?.revision || '—'}</code></dd>
            </dl>
          </div>
        </div>
      </ResultAction></ChartSupplement>
      <div className="joint-cohorts__footer">
        <Link className="analysis-button" to="/reference/gmrepo">浏览外部参考队列</Link>
        <p>跨队列对照需要具备可配对的样本和一致的特征口径。此页展示当前分析版本的队列。</p>
      </div>
    </div>
  </ChartFrame>;
}
