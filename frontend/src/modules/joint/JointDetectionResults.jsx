import { WorkspaceSlot } from '../../shared/charts/frame/WorkspaceSlots';
import { useMemo, useRef, useState } from 'react';
import { interpolateRgb, rgb } from 'd3';
import ChartStyleToolbar from '../../shared/charts/appearance/ChartStyleToolbar';
import useChartStylePreferences from '../../shared/charts/appearance/useChartStylePreferences';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import useEChartContainerResize from '../../shared/charts/echarts/useEChartContainerResize';
import ChartDataDownloads from '../../shared/charts/export/ChartDataDownloads';
import ChartContextBar from '../../shared/charts/frame/ChartContextBar';
import CollapsibleResultSection from '../../shared/charts/frame/CollapsibleResultSection';
import { ResultDialog } from '../../shared/data-display/ResultAction';
import ChartTableAction from '../../shared/charts/frame/ChartTableAction';
import { researchPaletteOptions } from '../../shared/charts/palettes/researchPalettes';
import ClientDataTable from '../../shared/data-display/ClientDataTable';
import DataTableViewport from '../../shared/data-display/DataTableViewport';
import SegmentedControl from '../../shared/ui/selection/SegmentedControl';
import StyledSelect from '../../shared/ui/selection/StyledSelect';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import JointLinkedSample from './JointLinkedSample';
import JointPairScope from './JointPairScope';
import { downloadJointCsv, formatAbundance, sourceLabel } from './jointAssociationModel';
import { DETECTION_GROUPINGS, DETECTION_STATES, detectionBatchLabel, detectionPercent, detectionRows, detectionStatus,
  formatDetectionPercent } from './jointDetection';
import { jointImageExportMenu } from './jointImageExport';
import './joint-detection.css';

const PALETTES = [
  { value: 'teal', label: '青绿 / 琥珀 / 靛紫 / 灰', colors: ['#167369', '#eac779', '#695498', '#d0d5dd'] },
  { value: 'blue', label: '蓝 / 橙 / 紫 / 灰', colors: ['#26649b', '#e9ab64', '#9a4c84', '#d0d5dd'] },
  ...researchPaletteOptions('taxonomy').map(({ value, name, shortLabel, colors, source }) => ({
    value, label: name, shortLabel, source,
    colors: [...(value === 'brewer-paired' ? [colors[1], colors[7], colors[9]] : colors.slice(0, 3)), '#d0d5dd'],
  })),
].map(palette => ({ ...palette, states: DETECTION_STATES.map(({ label }, index) => ({
  label, style: { backgroundColor: palette.colors[index] },
})) }));

function labelInk(fill) {
  const { r, g, b } = rgb(fill);
  const linear = channel => {
    const value = channel / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  };
  const luminance = .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b);
  if (luminance < .179) return '#fff';
  return luminance >= .225 ? '#101b2c' : '#111';
}

const STYLE_DEFAULTS = { palette: 'teal', labels: true, grid: true };
const COMMON_STATE = DETECTION_STATES.slice(0, 1);
const COHORT_GROUPS = ['AD', 'NC'];
const STYLE_FIELDS = [
  { key: 'palette', label: '配色', type: 'palette', discrete: true, options: PALETTES, description: '色块顺序与图例一致。' },
  { key: 'labels', label: '数值标签', type: 'switch' },
  { key: 'grid', label: '坐标网格', type: 'switch', more: true },
];

function detectionOption({ rows, states, percent, composition, palette, style, picked, exporting = false }) {
  const rowLabels = new Map(rows.map(row => [row.id, `${row.label} · n=${row.points.length}`]));
  const countMax = Math.max(1, ...rows.map(row => row.points.length));
  const zeroStates = new Set(states.filter(({ key }) => rows.every(row => row.counts[key] === 0)).map(({ label }) => label));
  const showLegend = composition || zeroStates.size > 0;
  return {
    animation: false,
    grid: { left: 145, right: 28, top: (showLegend ? 36 : 14) + (exporting ? 66 : 0), bottom: 54, outerBoundsMode: 'none' },
    legend: { top: exporting ? 67 : 2, left: 'center', itemGap: 13, selectedMode: false, show: showLegend,
      formatter: name => zeroStates.has(name) ? `${name}  {zeroCount|0 个样本}` : name,
      textStyle: { rich: { zeroCount: { color: '#536176', backgroundColor: '#f1f4f8', padding: [2, 4], borderRadius: 3, fontSize: 10 } } },
    },
    xAxis: { type: 'value', min: 0, max: percent ? 100 : undefined, minInterval: percent ? undefined : 1,
      name: percent ? '占该分层的样本比例（%）' : '样本数', nameLocation: 'middle', nameGap: 30,
      axisLabel: { hideOverlap: true, formatter: value => percent ? `${value}%` : value }, splitLine: { show: style.grid } },
    yAxis: { type: 'category', inverse: true, data: rows.map(row => row.id), axisTick: { show: false },
      axisLabel: { interval: 0, width: 135, overflow: 'truncate', formatter: id => rowLabels.get(id) } },
    tooltip: { trigger: 'item', confine: true, renderMode: 'richText', formatter: ({ data, seriesName }) =>
      `${data.label} · ${seriesName}\n${data.count} / ${data.total} 个样本（${formatDetectionPercent(data.count, data.total)}）` },
    series: states.map(({ key, label }, index) => {
      const fill = palette.colors[index];
      const ink = labelInk(fill);
      const selectionBorder = { borderColor: interpolateRgb(fill, ink)(0.48), borderWidth: 1 };
      return {
        id: key, name: label, type: 'bar', stack: composition ? 'detections' : undefined,
        itemStyle: { color: fill }, barMaxWidth: 32, cursor: 'pointer',
        label: { show: style.labels, position: 'inside', color: ink, fontWeight: 'normal',
          formatter: ({ data }) => {
            const rate = detectionPercent(data.count, data.total);
            const share = percent ? rate : 100 * data.count / countMax;
            return data.count && share >= 9 ? percent ? formatDetectionPercent(data.count, data.total) : String(data.count) : '';
          } },
        labelLayout: { hideOverlap: true },
        data: rows.map(row => {
          const count = row.counts[key];
          const selected = count > 0 && picked?.key === key && (picked.rowId === row.id
            || (picked.grouping === 'group' && picked.group === row.group));
          return { id: row.id, rowId: row.id, key, label: row.label, count, total: row.points.length,
            value: percent ? detectionPercent(count, row.points.length) : count,
            itemStyle: selected ? selectionBorder : undefined };
        }),
      };
    }),
    media: [{ query: { maxWidth: 520 }, option: {
      xAxis: { splitNumber: 2, name: percent ? '样本比例（%）' : '样本数' },
      grid: { left: 100, right: 20, ...(composition && { top: exporting ? 121 : 55 }) },
      ...(showLegend && { legend: { itemGap: 8, itemWidth: 16, textStyle: { fontSize: 10 } } }),
      yAxis: { axisLabel: { width: 90, fontSize: 10 } },
    } }],
  };
}

function CohortDetectionSummary({ rows, picked, onOpen }) {
  return <div className="joint-detection__cohorts" role="group" aria-label="AD / NC 共同检出对照">
    <strong>共同检出对照</strong>
    {COHORT_GROUPS.map(group => {
      const row = rows.find(item => item.group === group);
      const total = row?.points.length ?? 0;
      const count = row?.counts.both ?? 0;
      const rate = formatDetectionPercent(count, total);
      const active = Boolean(picked?.grouping === 'group' && picked.group === group && picked.key === 'both');
      const detail = total ? `${count} / ${total}（${rate}）` : '范围内无样本';
      return <button type="button" key={group} disabled={!count} className="analysis-button joint-detection__cohort"
        data-active={active || undefined} aria-haspopup="dialog"
        aria-label={`${group} 共同检出 ${detail}${count ? '，查看样本' : ''}`} onClick={() => onOpen(row)}>
        <span>{group}</span><strong>{detail}</strong>
        {count > 0 && <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M3 13 13 3M5 3h8v8" />
        </svg>}
      </button>;
    })}
  </div>;
}

export default function JointDetectionResults({ data, context, sampleCodes, linkedSample }) {
  const [tableOpen, setTableOpen] = useState(false);
  const [grouping, setGrouping] = useState('group');
  const [scale, setScale] = useState('percent');
  const [composition, setComposition] = useState(true);
  const [selection, setSelection] = useState(null);
  const chartRef = useRef(null);
  const chartSectionRef = useRef(null);
  const resize = useEChartContainerResize();
  const preferences = useChartStylePreferences('joint-detection');
  const style = useMemo(() => ({ ...STYLE_DEFAULTS, ...preferences.values }), [preferences.values]);
  const palette = PALETTES.find(item => item.value === style.palette) ?? PALETTES[0];
  const groupRows = useMemo(() => detectionRows(data.points, 'group'), [data.points]);
  const rows = useMemo(() => grouping === 'group' ? groupRows : detectionRows(data.points, grouping), [data.points, grouping, groupRows]);
  const linkedPoint = linkedSample && data.points.find(point => point.sampleCode === linkedSample.sampleCode);
  const linkedStatus = linkedPoint && DETECTION_STATES.find(state => state.key === detectionStatus(linkedPoint));
  const percent = scale === 'percent';
  const states = composition ? DETECTION_STATES : COMMON_STATE;
  const selectedRow = selection && (selection.grouping === 'group' ? groupRows : rows).find(row => row.id === selection.rowId);
  const picked = useMemo(() => selectedRow?.counts[selection.key] > 0 ? { ...selection, group: selectedRow.group } : null,
    [selectedRow, selection]);
  const members = useMemo(() => picked ? selectedRow.points.filter(point => detectionStatus(point) === picked.key) : [], [picked, selectedRow]);
  const visibleMembers = useMemo(() => linkedPoint
    ? members.toSorted((a, b) => Number(b === linkedPoint) - Number(a === linkedPoint)) : members, [linkedPoint, members]);
  const chart = useMemo(() => ({ rows, states, percent, composition, palette, style, picked }),
    [rows, states, percent, composition, palette, style, picked]);
  const option = useMemo(() => detectionOption(chart), [chart]);
  const pairLabel = `${data.species.name || data.species.id} × ${data.ko.id}`;
  const groupingLabel = DETECTION_GROUPINGS.find(item => item.value === grouping).label;
  const selectedLabel = picked && `${selectedRow.label} · ${DETECTION_STATES.find(state => state.key === picked.key).label}`;
  const select = (rowId, key) => setSelection(current => current?.rowId === rowId && current.key === key ? null : { rowId, key, grouping });
  const changeGrouping = next => {
    setSelection(current => current?.grouping === 'group' ? current : null);
    setGrouping(next);
  };
  const openGroup = row => setSelection({ rowId: row.id, key: 'both', grouping: 'group', openDetails: true });
  const openLinkedSample = () => {
    const row = rows.find(item => item.points.includes(linkedPoint));
    if (linkedStatus.key !== 'both') setComposition(true);
    setSelection({ rowId: row.id, key: linkedStatus.key, grouping, openDetails: true });
  };
  const closeDetails = () => setSelection(current => current && { ...current, openDetails: false });
  const showBatchComparison = () => {
    closeDetails();
    changeGrouping('batchGroup');
    const fold = chartSectionRef.current?.querySelector('.result-section__toggle');
    const collapsed = fold?.getAttribute('aria-expanded') === 'false';
    if (collapsed) fold.click();
    (collapsed ? fold : chartRef.current)?.focus({ preventScroll: true });
    chartSectionRef.current?.scrollIntoView({ block: 'start' });
  };
  const plotTitle = composition ? '分层检出构成' : '分层共同检出';
  const plotHeight = Math.max(196, rows.length * 38 + 96);
  const minimumExportHeight = Math.max(420, 27 * rows.length + 156);
  const pairIds = [data.species.id, data.ko.id];
  const download = () => downloadJointCsv('joint-co-detection',
    ['species_id', 'ko_id', 'grouping', 'stratum', 'group', 'batch', 'sample_n', 'both', 'species', 'ko', 'neither', 'both_percent'],
    rows.map(row => [...pairIds, grouping, row.label, row.group, row.batch, row.points.length,
      ...DETECTION_STATES.map(state => row.counts[state.key]), detectionPercent(row.counts.both, row.points.length)]), context, sampleCodes);
  const downloadMembers = () => downloadJointCsv('joint-detection-selected-samples',
    ['species_id', 'ko_id', 'grouping', 'stratum', 'detection_state', 'sample_code', 'group', 'batch', 'species_abundance', 'ko_abundance'],
    members.map(point => [...pairIds, picked.grouping, selectedRow.label, picked.key, point.sampleCode, point.group, point.batch,
      point.speciesValue, point.koValue]), context, sampleCodes);
  return <>
    <CollapsibleResultSection primary ref={chartSectionRef} className="joint-pair-chart joint-detection sheet-plot--bounded" title={plotTitle} summary={`${rows.length} 个分层`} storageKey="admeta:joint:detection:fold"
      controls={<div className="joint-pair-tools joint-detection__controls">
        <div className="joint-pair-tool"><span>分层</span><StyledSelect aria-label="共同检出分层方式" value={grouping}
          onChange={event => changeGrouping(event.target.value)}>
          {DETECTION_GROUPINGS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </StyledSelect></div>
        <SegmentedControl compact role="group" aria-label="检出图形">
          <button type="button" aria-pressed={composition} onClick={() => setComposition(true)}>四种检出状态</button>
          <button type="button" aria-pressed={!composition} onClick={() => {
            setComposition(false);
            if (picked?.key !== 'both') setSelection(null);
          }}>共同检出</button>
        </SegmentedControl>
        <SegmentedControl compact role="group" aria-label="共同检出尺度">
          <button type="button" aria-pressed={percent} onClick={() => setScale('percent')}>比例</button>
          <button type="button" aria-pressed={!percent} onClick={() => setScale('count')}>样本数</button>
        </SegmentedControl>
      </div>}
      actions={<>
        <WorkspaceSlot name="style"><ChartStyleToolbar compact fields={STYLE_FIELDS} values={style} onChange={preferences.update} onReset={preferences.reset} /></WorkspaceSlot>
        <ChartDataDownloads label="下载检出数据" actions={[{ label: '各层检出数据 CSV', onClick: download, disabled: !rows.length }]} />
      </>}>
      <div className="joint-pair-chart-body" ref={chartRef} role="group" aria-label="共同检出图表" tabIndex={-1}>
        <JointPairScope data={data} extra={<span>共同检出 {data.detection.both} / {data.sampleCount}（{formatDetectionPercent(data.detection.both, data.sampleCount)}）</span>}>
          <p>物种和 KO 的丰度均大于零时计为共同检出。比例的分母是该层的全部配对样本，包含两者均未检出的样本。</p>
          <p>图例中的「0 个样本」表示该类别在当前分析范围的所有分层中计数均为零。</p>
          <p>可比较不同分层的检出构成。配对丰度的相关程度可在「物种–KO 关联」中查看。</p>
        </JointPairScope>
        {linkedSample && <ChartContextBar summary={<>
          <JointLinkedSample sample={linkedSample} />
          <span>{linkedStatus ? `该样本的检出状态 · ${linkedStatus.label}` : '该样本在当前分析范围外'}</span>
          {linkedStatus && <button type="button" className="analysis-button joint-pair-count" onClick={openLinkedSample}>
            查看联动样本明细
          </button>}
        </>} />}
        {rows.length > 0 && <CohortDetectionSummary rows={groupRows} picked={picked} onOpen={openGroup} />}
        {rows.length ? <CartesianEChart {...resize} option={option} notMerge ariaLabel="分层共同检出条形图" frameActions showDataTable={false}
          exportConfig={{ fileName: `joint-co-detection-${grouping}`, menu: {
            ...jointImageExportMenu('导出检出分布图', '导出当前分层、尺度和图形设置。'), text: '导出图像', minimumSize: { height: minimumExportHeight },
          },
            buildOption: () => ({ ...detectionOption({ ...chart, picked: null, exporting: true }), title: { left: 12, top: 9,
              text: `${plotTitle} · ${groupingLabel}`, subtext: [pairLabel, percent && '比例分母为各层的配对样本数'].filter(Boolean).join('\n'), textStyle: { fontSize: 16 } } }),
            minHeight: Math.max(280, 42 * rows.length + 154) }}
          onEvents={{ click: ({ data: item }) => { if (item?.count) select(item.rowId, item.key); } }}
          style={{ height: plotHeight, maxHeight: plotHeight + Math.min(220, rows.length * 96) }} /> : <EmptyState message="当前分析范围没有可分层的样本。" />}
        <div className="joint-detection__selection">
          <span role="status">{picked ? `${selectedLabel} · ${members.length} / ${selectedRow.points.length} 个样本` : '点击色块查看对应样本。'}</span>
          {picked && <><button type="button" className="analysis-button" aria-haspopup="dialog" onClick={() => setSelection({ ...selection, openDetails: true })}>查看样本明细</button><button type="button" className="analysis-button" onClick={() => setSelection(null)}>清除选择</button></>}
        </div>
      </div>
    </CollapsibleResultSection>
    {picked && selection.openDetails && <ResultDialog title={selectedLabel} summary={`${members.length} 个样本`}
      onOpenChange={closeDetails} className="result-section--table result-dialog__table">
      <div className="result-section__actions result-dialog__tools">
        {picked.grouping === 'group' && picked.key === 'both' && <button type="button" className="analysis-button"
          onClick={showBatchComparison}>查看批次分布</button>}
        <ChartDataDownloads label="下载选中样本" actions={[{ label: '选中样本 CSV', onClick: downloadMembers }]} />
      </div>
      <ClientDataTable rows={visibleMembers} ariaLabel="共同检出分类的样本" renderRow={point =>
        <tr key={point.sampleCode} className={point === linkedPoint ? 'joint-linked-sample-row' : undefined}>
        <th scope="row">{point.sampleCode}{point === linkedPoint && <span className="joint-linked-sample-label">联动样本</span>}</th>
        <td>{point.group}</td><td>{detectionBatchLabel(point.batch)}</td>
        <td>{formatAbundance(point.speciesValue)}</td><td>{formatAbundance(point.koValue)}</td>
      </tr>}>
        <thead><tr><th scope="col">样本</th><th scope="col">分组</th><th scope="col">批次</th>
          <th scope="col">{sourceLabel(context, 'species')}</th><th scope="col">{sourceLabel(context, 'ko')}</th>
        </tr></thead>
      </ClientDataTable>
    </ResultDialog>}
    <ChartTableAction title="各层检出数据" open={tableOpen} onOpenChange={setTableOpen} summary={`${rows.length} 个分层`}>
      <DataTableViewport ariaLabel="共同检出分布表" maxHeight={460}>
        <thead><tr><th scope="col">分层</th><th scope="col">样本数</th>
          {DETECTION_STATES.map(item => <th key={item.key} scope="col">{item.label} n</th>)}<th scope="col">共同检出率</th>
        </tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{row.label}</th><td>{row.points.length}</td>
          {DETECTION_STATES.map(item => <td key={item.key}><button type="button" className="analysis-button joint-pair-count"
            disabled={!row.counts[item.key]} aria-label={`查看 ${row.label} ${item.label}样本`}
            aria-pressed={picked?.rowId === row.id && picked?.key === item.key} onClick={() => {
              setTableOpen(false);
              if (item.key !== 'both') setComposition(true);
              setSelection({ rowId: row.id, key: item.key, grouping, openDetails: true });
            }}>{row.counts[item.key]}</button></td>)}
          <td>{formatDetectionPercent(row.counts.both, row.points.length)}</td>
        </tr>)}</tbody>
      </DataTableViewport>
    </ChartTableAction>
  </>;
}
