import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useColorVision } from '../../../../shared/accessibility/ColorVisionContext';
import groupedPreview from './assets/grouped.webp';
import stackedPreview from './assets/stacked.webp';
import samplesPreview from './assets/samples.webp';
import heatmapPreview from './assets/heatmap.webp';
import boxPreview from './assets/box.webp';
import differencePreview from './assets/difference.webp';
import PhylumGroupedChart from './PhylumGroupedChart';
import PhylumChartCanvas from './PhylumChartCanvas';
import BoxPlot from '../../boxplot/BoxPlot';
import ChartStyleToolbar from '../../../../shared/charts/appearance/ChartStyleToolbar';
import { useChartFrameToolbarTarget } from '../../../../shared/charts/frame/ChartFrameActionsContext';
import useChartStylePreferences from '../../../../shared/charts/appearance/useChartStylePreferences';
import ChartSupplement from '../../../../shared/charts/frame/ChartSupplement';
import ChartViewGallery, { ChartViewSwitch } from '../../../../shared/charts/frame/ChartViewGallery';
import DataTableViewport from '../../../../shared/data-display/DataTableViewport';
import ResultDisclosure from '../../../../shared/data-display/ResultDisclosure';
import PaginationControls from '../../../../shared/data-display/PaginationControls';
import StyledSelect from '../../../../shared/ui/selection/StyledSelect';
import { buildPhylumOption, phylumCategoryNames, PHYLUM_VIEWS, phylumPaletteOptions, precise, shownSamples } from './phylumViews';
import { AD_NC_PALETTE_FIELD, applyAdNcPalette } from '../../../../shared/charts/palettes/adNcPalettes';
import './phylum-workspace.css';

const EMPTY = [];
const PREVIEW_IMAGES = {
  grouped: groupedPreview,
  stacked: stackedPreview,
  samples: samplesPreview,
  heatmap: heatmapPreview,
  box: boxPreview,
  difference: differencePreview,
};

const optionItem = (value, label) => ({ value, label });
const SORT_OPTIONS = [optionItem('sample', '组别、样本编号'), optionItem('abundance', '组别、指定门丰度降序')];
const SCALE_OPTIONS = [optionItem('raw', '原始丰度'), optionItem('log', 'log10(1 + 显示丰度)')];

function viewToolbarFields(view, items) {
  const stacked = view === 'stacked' || view === 'samples';
  const bySample = view === 'samples' || view === 'heatmap';
  return [
    ...(stacked ? [
      { key: 'accessible', label: '色觉友好配色', type: 'switch' },
      { key: 'showLegend', label: '图例', type: 'switch' },
    ] : []),
    { key: 'showLabels', label: '数值标签', type: 'switch' },
    ...(bySample ? [
      { key: 'sort', label: '样本排序', options: SORT_OPTIONS },
      { key: 'selectedPhylum', label: '排序门', options: items.map(item => optionItem(item.feature, item.feature)), more: true },
    ] : []),
    ...(view === 'heatmap' ? [{ key: 'heatTransform', label: '颜色尺度', options: SCALE_OPTIONS }] : []),
    { key: 'fontSize', label: '字号', ariaLabel: '图表字号', type: 'number', min: 9, max: 18, more: true },
  ];
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export function downloadCompositionCsv(rows, fileName) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  const csv = '\ufeff' + [keys.map(csvCell).join(','), ...rows.map(row => keys.map(key => typeof row[key] === 'number' ? String(row[key]) : csvCell(row[key])).join(','))].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = fileName; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
export default function PhylumChart({ data, featureKind = 'taxonomy', initialView = 'overview', projection }) {
  const [view, setView] = useState(initialView);
  const toolbarTarget = useChartFrameToolbarTarget();
  const palettePreferences = useChartStylePreferences(`phylum-${view}-palette`);
  const { colorBlindFriendly } = useColorVision();
  const [accessibleOverride, setAccessible] = useState(null);
  const accessible = accessibleOverride ?? colorBlindFriendly;
  const [showLegend, setShowLegend] = useState(true);
  const [showLabels, setShowLabels] = useState(false);
  const [fontSize, setFontSize] = useState(11);
  const [sort, setSort] = useState('sample');
  const [heatTransform, setHeatTransform] = useState('raw');
  const [chosen, setChosen] = useState('');
  const [focus, setFocus] = useState(false);
  const [focusPercent, setFocusPercent] = useState(1);
  const [tableOpen, setTableOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const legacy = Array.isArray(data);
  const series = data?.series || EMPTY;
  const items = data?.items || EMPTY;
  const samples = data?.samples || EMPTY;
  const distributions = data?.distributions;
  const relative = data?.semantics?.abundanceScale === 'relative_abundance';
  const selectedPhylum = items.some(item => item.feature === chosen) ? chosen : items[0]?.feature || '';
  const dual = series.some(item => item.key === 'AD') && series.some(item => item.key === 'NC');
  const hasSamples = samples.length > 0;
  const categoryCount = phylumCategoryNames(data).length;
  const paletteOptions = useMemo(() => phylumPaletteOptions(view, accessible, categoryCount), [view, accessible, categoryCount]);
  const palette = paletteOptions.find(item => item.value === palettePreferences.values.palette) || paletteOptions[0];
  const paletteControl = {
    field: {
      key: 'palette', label: '配色方案', options: paletteOptions, discrete: view !== 'heatmap',
      description: view === 'heatmap' ? '从低丰度到高丰度的连续色带。'
        : view === 'stacked' || view === 'samples' ? '每个门类使用独立颜色。调色板不足时补充差异较大的颜色。'
          : view === 'difference' ? '双色方案中，左色表示负差值，右色表示正差值。' : AD_NC_PALETTE_FIELD.description,
    },
    value: palette.value,
    onChange: palettePreferences.update,
    onReset: palettePreferences.reset,
  };
  const option = useMemo(() => legacy ? null : buildPhylumOption(data || {}, view,
    { accessible, showLegend, showLabels, fontSize, heatTransform, sort, selectedPhylum, palette }),
  [data, legacy, view, accessible, showLegend, showLabels, fontSize, heatTransform, sort, selectedPhylum, palette]);
  const boxData = useMemo(() => ({
    ...distributions,
    ...(view === 'box' && distributions?.series ? { series: applyAdNcPalette(distributions.series, palette) } : {}),
    items: (distributions?.items || []).filter(item => item.featureId === selectedPhylum),
  }), [distributions, palette, selectedPhylum, view]);
  const tableRows = useMemo(() => {
    if (['samples', 'heatmap'].includes(view)) return shownSamples(data || {}, sort, selectedPhylum).flatMap(sample => items.map(item => ({ sample: sample.sample, group: sample.group, feature: item.feature, value: sample.values[item.feature] })));
    if (view === 'box') return samples.map(sample => ({ sample: sample.sample, group: sample.group, feature: selectedPhylum, value: sample.values[selectedPhylum] }));
    return items.map(item => ({ feature: item.feature, ...Object.fromEntries(series.map(group => [group.key, item.values[group.key]])), ...(dual ? { difference: item.values.AD - item.values.NC } : {}) }));
  }, [data, view, sort, selectedPhylum, items, samples, series, dual]);
  const filtered = tableRows.filter(row => Object.values(row).some(value => String(value).toLowerCase().includes(query.toLowerCase())));
  const columns = Object.keys(tableRows[0] || {});
  const pageCount = Math.max(1, Math.ceil(filtered.length / 50));
  const visiblePage = Math.min(page, pageCount);
  const unit = relative ? '%' : '源丰度（单位未声明）';
  const display = value => typeof value === 'number' ? `${precise(value * (relative ? 100 : 1))}${relative ? '%' : ''}` : value;
  const availability = key => ['samples', 'heatmap', 'box'].includes(key) && !hasSamples ? '缺少逐样本数据' : key === 'difference' && !dual ? '当前范围需同时包含 AD 和 NC' : null;
  const activeUnavailable = availability(view);
  const overFocus = focus ? items.reduce((n, item) => n + Object.values(item.values).filter(value => value > focusPercent / 100).length, 0) : 0;
  const mergedPhyla = data?.merge?.members || EMPTY;
  const changeView = next => { setView(next); setPage(1); setQuery(''); setTableOpen(false); };
  const exportFull = level => {
    const provenance = { datasetRevision: projection?.datasetRevision || '', projectionKey: projection?.projectionKey || '',
      abundanceScale: data.semantics?.abundanceScale, aggregation: 'species_to_phylum_no_closure', scope: JSON.stringify(projection?.scope || {}) };
    const rows = level === 'sample' ? (data.sourceSamples || []).flatMap(sample => Object.entries(sample.values).map(([phylum, value]) => ({ ...provenance, level: 'sample', sample: sample.sample, group: sample.group, phylum, value })))
      : (data.sourceItems || items).flatMap(item => series.map(group => ({ ...provenance, level: 'group_mean_in_selected_scope', group: group.group || group.key, seriesLabel: group.label, phylum: item.feature, value: item.values[group.key] })));
    downloadCompositionCsv(rows, `phylum-complete-${level}.csv`);
  };
  if (legacy) return <PhylumGroupedChart data={data} featureKind={featureKind}
    palette={featureKind === 'taxonomy' ? palette : undefined} paletteControl={featureKind === 'taxonomy' ? paletteControl : undefined} />;
  const changeStyle = (key, value) => {
    const setters = {
      accessible: setAccessible, showLegend: setShowLegend, showLabels: setShowLabels, sort: setSort,
      selectedPhylum: setChosen, heatTransform: setHeatTransform,
      fontSize: next => setFontSize(Math.min(18, Math.max(9, Number(next) || 11))),
    };
    setters[key](value);
  };
  const toolbar = !activeUnavailable && ['stacked', 'samples', 'heatmap', 'difference'].includes(view) ? (
    <ChartStyleToolbar key={view} paletteControl={paletteControl} fields={viewToolbarFields(view, items)}
      values={{ accessible, showLegend, showLabels, sort, selectedPhylum, heatTransform, fontSize }}
      onChange={changeStyle} onReset={() => {
        if (['stacked', 'samples'].includes(view)) { setAccessible(null); setShowLegend(true); }
        if (['samples', 'heatmap'].includes(view)) { setSort('sample'); setChosen(''); }
        if (view === 'heatmap') setHeatTransform('raw');
        setShowLabels(false); setFontSize(11);
      }} />
  ) : null;
  return <div className="phylum-workspace">
    {toolbarTarget && toolbar ? createPortal(toolbar, toolbarTarget) : toolbar}
    <div className="phylum-display-bar" role="group" aria-label="门级图形与显示设置">
      <ChartViewSwitch views={PHYLUM_VIEWS} active={view} onChange={changeView} ariaLabel="门级图形切换" />
      {view === 'grouped' && relative ? <div className="phylum-display-bar__options" role="group" aria-label="分组条形图显示范围">
        <label className="analysis-button"><input type="checkbox" checked={focus} onChange={event => setFocus(event.target.checked)} />低丰度聚焦</label>
        {focus ? <>
          <label className="chart-style-select">横轴上限（%）<input type="number" aria-label="横轴上限（%）" min="0.000001" max="100" step="0.1" value={focusPercent}
            onChange={event => setFocusPercent(Math.max(0.000001, Math.min(100, Number(event.target.value) || 1)))} /></label>
          <span role="status" className="phylum-display-bar__status">当前范围 0–{focusPercent}% · {overFocus} 个组均值超出范围</span>
        </> : null}
      </div> : null}
      {view === 'box' && !activeUnavailable ? <label className="chart-style-select">选择门
        <StyledSelect aria-label="选择门" value={selectedPhylum} onChange={event => setChosen(event.target.value)}>
          {items.map(item => <option key={item.feature} value={item.feature}>{item.feature}</option>)}
        </StyledSelect>
      </label> : null}
      {focus && view !== 'grouped' && view !== 'overview' ?
        <span className="phylum-display-bar__status" role="status">低丰度聚焦仅适用于分组条形图。当前视图显示完整范围。</span> : null}
    </div>
    {view === 'overview' ? <ChartViewGallery views={PHYLUM_VIEWS} onChange={changeView}
      preview={item => <img src={PREVIEW_IMAGES[item.key]} alt="" width={768} height={320} decoding="async" />}
      status={item => `${availability(item.key) || '可用 · 点击进入'} · 缩略图仅为示意`} /> : <>
      {activeUnavailable ? <p className="chart-notice" role="status">{activeUnavailable}。可切换其他图形或调整样本范围。</p>
        : view === 'grouped' ? <PhylumGroupedChart data={data} focusMax={focus && relative ? focusPercent / 100 : null} showDataTable={false}
          palette={palette} paletteControl={paletteControl} />
          : view === 'box' ? <BoxPlot data={boxData} featureLabel="门" groupCounts={data.semantics?.groupCounts} paletteControl={paletteControl} />
            : <PhylumChartCanvas key={view} option={option} view={view} />}
      <ChartSupplement><ResultDisclosure title="当前图表数据（只读）" summary={`${PHYLUM_VIEWS.find(item => item.key === view)?.name} · ${activeUnavailable ? '当前图不可用' : `${filtered.length} 条记录 · ${unit}`}`} open={tableOpen} onToggle={event => setTableOpen(event.currentTarget.open)}>
        {tableOpen && !activeUnavailable ? <>
          <div className="phylum-view-controls"><label>图表数据搜索<input aria-label="图表数据搜索" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} /></label>
            <button type="button" onClick={() => downloadCompositionCsv(tableRows.map(row => ({ unit: relative ? 'percent' : 'source_unknown',
              ...Object.fromEntries(Object.entries(row).map(([key, value]) => [key === 'difference' && relative ? 'difference_pp' : key, typeof value === 'number' && relative ? value * 100 : value])) })), `phylum-${view}-chart-data.csv`)}>导出当前图表全部数据 CSV</button>
          </div>
          <DataTableViewport ariaLabel="门级图表只读数据" pageKey={visiblePage}>
            <thead><tr>{columns.map(key => <th key={key}>{({ sample: '样本', group: '分组', feature: '门', value: `丰度（${unit}）`, difference: relative ? 'AD − NC（pp）' : 'AD − NC（源丰度差）' })[key] || key}</th>)}</tr></thead>
            <tbody>{filtered.slice((visiblePage - 1) * 50, visiblePage * 50).map((row, index) => <tr key={index}>{columns.map(key => <td key={key}>{key === 'difference' ? `${precise(row[key] * (relative ? 100 : 1))}${relative ? ' pp' : ''}` : display(row[key])}</td>)}</tr>)}</tbody>
          </DataTableViewport>
          <PaginationControls page={visiblePage} pageCount={pageCount} onPageChange={setPage} ariaLabel="门级图表数据分页" />
        </> : activeUnavailable ? <p>{activeUnavailable}，未生成当前图表数据。</p> : null}
      </ResultDisclosure></ChartSupplement>
    </>}
    <ChartSupplement><ResultDisclosure title="门级组成口径与显示说明"
      summary={`${data.semantics?.sampleCount ?? samples.length} 个样本 · ${unit} · ${mergedPhyla.length ? `已主动合并 ${mergedPhyla.length} 个门` : '当前未发生合并，显示全部可用门'}`}>
      <p>先按样本汇总门内物种，再按组计算算术平均（含零值），沿用输入尺度。样本门级合计 {display(data.semantics?.sampleTotalMinimum ?? 0)}–{display(data.semantics?.sampleTotalMaximum ?? 0)}。缺少门注释的物种归入 Unclassified。</p>
      {mergedPhyla.length ? <p>以下门的样本平均相对丰度低于 {precise(data.merge.minimumMeanRelativeAbundance * 100)}%，已合并至 Other。完整下载保留原始门记录。<br />{mergedPhyla.join('、')}</p> : null}
      {view === 'grouped' && relative ? <p>低丰度聚焦调整横轴与图像导出范围。取消聚焦可查看全图，原始数值可在结果表查看。</p> : null}
      {view === 'difference' ? <p>均值差描述两组的丰度差幅度和方向，统计显著性需另行检验。</p> : null}
      {view === 'heatmap' ? <p>颜色表示{heatTransform === 'log' ? 'log10(1 + 显示丰度)' : '原始丰度'}，未经行标准化。悬停显示原始数值。</p> : null}
      {['samples', 'stacked'].includes(view) ? <p>柱高对应实际丰度合计，可低于 100%。</p> : null}
      {['samples', 'heatmap'].includes(view) ? <p>分组标记位于样本标签。全局预览和底部滑块支持浏览全部样本。图像导出覆盖全部当前门与样本，采用当前配色、图例选择和数值变换。</p> : null}
    </ResultDisclosure></ChartSupplement>
    {view !== 'overview' ? <ChartSupplement><ResultDisclosure title="完整门级结果下载（独立于图形与合并）" summary="当前样本范围 · 原始未合并门 · CSV">
      <p>下载包含当前范围内所有样本和全部门，不受图形、视野、颜色变换和合并设置影响；数值保留输入尺度。全数据集种级结果查询位于下方“完整结果查询与下载”。</p>
      <div className="chart-control-strip" role="group" aria-label="下载完整门级结果">
        <button className="analysis-button" type="button" onClick={() => exportFull('sample')}>下载完整样本级门丰度 CSV</button>
        <button className="analysis-button" type="button" onClick={() => exportFull('group')}>下载完整组汇总门丰度 CSV</button>
      </div>
    </ResultDisclosure></ChartSupplement> : null}
  </div>;
}
