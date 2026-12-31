import { WorkspaceSlot } from '../../../../shared/charts/frame/WorkspaceSlots';
import ChartSupplement from '../../../../shared/charts/frame/ChartSupplement';
import { useEffect, useMemo, useRef, useState } from 'react';
import ReactECharts from '../../../../shared/charts/echarts/HeatmapEChart';
import '../../../../shared/charts/echarts/CartesianEChart';
import { exportEChart } from '../../../../shared/charts/export/chartExport';
import { downloadBlob } from '../../../../shared/lib/download';
import ChartStyleToolbar from '../../../../shared/charts/appearance/ChartStyleToolbar';
import ChartDataDownloads from '../../../../shared/charts/export/ChartDataDownloads';
import ChartExportMenu from '../../../../shared/charts/export/ChartExportMenu';
import ChartContextBar from '../../../../shared/charts/frame/ChartContextBar';
import useChartStylePreferences from '../../../../shared/charts/appearance/useChartStylePreferences';
import { AD_NC_PALETTE_FIELD, adNcGroupColors, resolveAdNcPalette } from '../../../../shared/charts/palettes/adNcPalettes';
import { HEATMAP_PALETTE_OPTIONS } from '../../../../shared/charts/heatmap/heatmapPalettes';
import { NumericHeatmapSurface } from '../../../../shared/charts/heatmap/HeatmapSurface';
import { numericHeatmapOption } from '../../../../shared/charts/heatmap/heatmapPresentation';
import ClientDataTable from '../../../../shared/data-display/ClientDataTable';
import ResultDisclosure from '../../../../shared/data-display/ResultDisclosure';
import ResultAction from '../../../../shared/data-display/ResultAction';
import SegmentedControl from '../../../../shared/ui/selection/SegmentedControl';
import StyledSelect from '../../../../shared/ui/selection/StyledSelect';
import { DETECTION_SORTS, detectionRows, filterDetection, parseDetectionIds, detectionPercent as pct, detectionTooltip } from './detectionResearch';
import './detection-research.css';

const RATE_PALETTE_FIELD = {
  key: 'heatPalette', label: '色带', type: 'palette',
  options: [{ value: 'ylorrd', label: 'YlOrRd · 黄—橙—红', shortLabel: 'YlOrRd',
    colors: ['#ffffcc', '#fed976', '#fd8d3c', '#e31a1c', '#800026'] }, ...HEATMAP_PALETTE_OPTIONS],
  description: '连续色带从左到右对应检出率 0% 至 100%。',
};
const GAP_PALETTE_FIELD = {
  ...AD_NC_PALETTE_FIELD, description: '左色表示 AD 检出率较高，右色表示 NC 较高，零差值为灰色。',
};
const STYLE_FIELDS = { heatmap: RATE_PALETTE_FIELD, dumbbell: AD_NC_PALETTE_FIELD, gap: GAP_PALETTE_FIELD };
const VIEWS = { heatmap: '纵向检出率热图', dumbbell: '双组哑铃比较', gap: '检出率差值', scatter: '全量双组散点' };
const save = (name, text, type) => downloadBlob(new Blob([text], { type }), name);
export default function DetectionHeatmap({ data, projection, ranking, onInspectKO }) {
  const preferences = useChartStylePreferences('function-ko-detection');
  const groupPalette = resolveAdNcPalette(preferences.values.palette);
  const ratePalette = RATE_PALETTE_FIELD.options.find(option => option.value === preferences.values.heatPalette) || RATE_PALETTE_FIELD.options[0];
  const rows = useMemo(() => detectionRows(data), [data]);
  const top = data?.rankedDisplay?.limit ?? data?.filter?.topN ?? ranking?.limit ?? 50;
  const all = (data?.rankedDisplay?.mode ?? ranking?.mode) === 'all';
  const [view, setView] = useState('heatmap'), [sort, setSort] = useState('gap'), [search, setSearch] = useState(''), [field, setField] = useState('overall');
  const styleField = STYLE_FIELDS[view];
  const [minimum, setMinimum] = useState(0), [maximum, setMaximum] = useState(100), [manual, setManual] = useState(null), [batch, setBatch] = useState(''), [message, setMessage] = useState(null), [page, setPage] = useState(0), [pageSize, setPageSize] = useState(25), [focused, setFocused] = useState('');
  const rankKey = projection?.projectionKey ?? `${all}:${top}`;
  const pool = manual?.key === rankKey ? manual.ids : null;
  const setPool = next => {
    setMessage(null);
    setManual(previous => ({
      key: rankKey, ids: typeof next === 'function' ? next(previous?.key === rankKey ? previous.ids : null) : next,
    }));
  };
  const chartRef = useRef(null), host = useRef(null);
  const [tableOpen, setTableOpen] = useState(false);
  const [plotWidth, setPlotWidth] = useState(0);
  const filters = { search, field, minimum, maximum, sort };
  const filtered = useMemo(() => filterDetection(rows, { search, field, minimum, maximum, sort }), [rows, search, field, minimum, maximum, sort]);
  const defaultIds = useMemo(() => {
    if (!data?.rankedDisplay) return (data?.items ?? []).map(row => row.koId);
    return rows.filter(row => row.chartRank > 0 && row.chartRank <= data.rankedDisplay.selectedCount)
      .sort((a, b) => a.chartRank - b.chartRank).map(row => row.koId);
  }, [data, rows]);
  const ids = pool ?? defaultIds;
  const byId = useMemo(() => new Map(rows.map(row => [row.koId, row])), [rows]);
  const selected = useMemo(() => ids.map(id => byId.get(id)).filter(Boolean), [ids, byId]);
  const ordered = useMemo(() => pool == null && sort === 'gap' ? selected : filterDetection(selected, { sort, minimum: -100, maximum: 100 }), [selected, sort, pool]);
  const pages = Math.max(1, Math.ceil(ordered.length / pageSize));
  const currentPage = Math.min(page?.key === rankKey ? page.index : 0, pages - 1);
  const selectPage = index => setPage({ key: rankKey, index });
  const shown = useMemo(() => ordered.slice(currentPage * pageSize, (currentPage + 1) * pageSize), [ordered, currentPage, pageSize]);
  const add = more => setPool(current => { const before = current ?? defaultIds; const next = [...new Set([...before, ...more])]; return current && next.length === before.length ? current : next; });
  const focus = byId.get(focused);
  const option = useMemo(() => {
    const colors = adNcGroupColors(groupPalette);
    const tooltip = { confine: true, trigger: 'item', formatter: p => p.data?.row ? detectionTooltip(p.data.row) : '' };
    const common = { animation: false, tooltip, grid: { left: view === 'scatter' ? 60 : 90, right: 40, top: 45, bottom: 70 }, ...(view === 'dumbbell' ? { legend: { data: ['AD', 'NC'], top: 5 } } : {}) };
    if (view === 'scatter') return { ...common, brush: { toolbox: ['rect', 'clear'], xAxisIndex: 0, yAxisIndex: 0 },
      xAxis: { type: 'value', min: 0, max: 100, name: 'NC 检出率 %', nameLocation: 'middle', nameGap: 30 }, yAxis: { type: 'value', min: 0, max: 100, name: 'AD 检出率 %' },
      series: [{ type: 'scatter', symbolSize: 5, itemStyle: { color: '#0072b2', opacity: .3 }, large: false,
        data: filtered.map(r => ({ value: [r.ncDetectionRate * 100, r.adDetectionRate * 100], row: r, itemStyle: search && r.koId.toLowerCase().includes(search.toLowerCase()) ? { color: '#d55e00', opacity: 1 } : undefined })),
        markLine: { silent: true, symbol: 'none', data: [[{ coord: [0,0] }, { coord: [100,100] }]] } }] };
    const yAxis = { type: 'category', inverse: true, data: shown.map(r => r.koId), axisLabel: { interval: 0, fontSize: 11 } };
    if (view === 'heatmap') return numericHeatmapOption({ ...common, grid: { ...common.grid, top: 62, bottom: 48 },
      xAxis: { type: 'category', data: ['AD', 'NC'] }, yAxis,
      visualMap: { min: 0, max: 1, dimension: 2, calculable: false, left: 'center', top: 12, itemHeight: Math.min(140, Math.max(60, plotWidth - 130)),
        text: ['100% 检出率', '0%'], inRange: { color: ratePalette.colors } },
      series: [{ type: 'heatmap', data: shown.flatMap((r,i) => [{ value: [0,i,r.adDetectionRate], row: r }, { value: [1,i,r.ncDetectionRate], row: r }]),
        label: { show: shown.length <= 25 && plotWidth >= 600, color: '#111827', textBorderColor: '#fff', textBorderWidth: 2,
          formatter: p => { const r = p.data.row, ad = p.data.value[0] === 0; return `${ad ? r.adDetectedSamples : r.ncDetectedSamples}/${ad ? r.adSampleCount : r.ncSampleCount} (${pct(p.data.value[2])})`; } } }] });
    if (view === 'gap') return { ...common, xAxis: { type: 'value', min: -100, max: 100, name: 'AD − NC（百分点）', nameLocation: 'middle', nameGap: 35 }, yAxis,
      series: [{ type: 'bar', data: shown.map(r => ({ value: r.rateGap * 100, row: r, itemStyle: { color: r.rateGap === 0 ? '#64748b' : colors[r.rateGap > 0 ? 'AD' : 'NC'] } })), markLine: { silent: true, data: [{ xAxis: 0 }] } }] };
    return { ...common, xAxis: { type: 'value', min: 0, max: 100, name: '组内检出率 %', nameLocation: 'middle', nameGap: 35 }, yAxis,
      series: [...shown.map((r,i) => ({ type: 'line', silent: true, symbol: 'none', lineStyle: { color: '#94a3b8' }, data: [[r.adDetectionRate * 100, i], [r.ncDetectionRate * 100, i]] })),
        ...['AD','NC'].map((g,i) => ({ name: g, type: 'scatter', symbolSize: 9, itemStyle: { color: colors[g] }, data: shown.map((r,j) => ({ value: [(i ? r.ncDetectionRate : r.adDetectionRate) * 100,j], row: r })) }))] };
  }, [view, filtered, shown, search, plotWidth, groupPalette, ratePalette]);
  const rowHeight = view === 'gap' ? 24 : 30;
  const height = view === 'scatter' ? 520 : Math.max(360, shown.length * rowHeight + 125);
  const screenHeight = view === 'scatter' ? 'clamp(520px, 56dvh, 680px)'
    : `clamp(${height}px, 56dvh, ${Math.max(height, Math.min(700, shown.length * (rowHeight + 10) + 145))}px)`;
  useEffect(() => {
    const element = host.current; if (!element) return undefined;
    let frame; const resize = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { setPlotWidth(element.clientWidth); const c = chartRef.current?.getEchartsInstance?.(); if (c && !c.isDisposed()) c.resize({ width: element.clientWidth, height: element.clientHeight }); }); };
    const observer = new ResizeObserver(resize); observer.observe(element); resize(); return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [height]);
  const record = { datasetRevision: projection?.datasetRevision, projectionKey: projection?.projectionKey, scope: projection?.scope, groups: data?.groups, samples: data?.samples,
    methodVersion: 'ko-detection-descriptive-v2', detectionRule: data?.detectionRule || 'abundance > 0', filters, selectionMode: pool == null ? (all ? 'all' : 'ranked_top_n') : 'manual_pool', topN: all ? null : top, poolIds: ids, currentIds: shown.map(r => r.koId), view, page: currentPage + 1, pageSize, colorDomain: [0,1],
    ...(view === 'heatmap' ? { palette: ratePalette.value } : styleField ? { palette: groupPalette.value, groupColors: adNcGroupColors(groupPalette) } : {}),
    interpretation: 'descriptive; no significance test' };
  const exportRows = (scope, list) => {
    const columns = ['KO','AD_detected','AD_n','AD_rate','NC_detected','NC_n','NC_rate','AD_minus_NC_percentage_points','overall_rate','revision','rule','scope'];
    const csv = [columns, ...list.map(r => [r.koId,r.adDetectedSamples,r.adSampleCount,r.adDetectionRate,r.ncDetectedSamples,r.ncSampleCount,r.ncDetectionRate,r.rateGap*100,r.overallDetectionRate,projection?.datasetRevision,data?.detectionRule,scope])];
    save(`ko-detection-${scope}.csv`, '\ufeff'+csv.map(r => r.map(v => `"${String(v ?? '').replaceAll('"','""')}"`).join(',')).join('\r\n'), 'text/csv');
  };
  if (!rows.length) return <p>暂无 KO 检出率数据</p>;
  const rule = data.detectionRule || 'abundance > 0';
  const dataActions = [
    { label: '下载当前页 CSV', onClick: () => exportRows('current-page', shown) },
    { label: '下载对象池 CSV', onClick: () => exportRows('selected-pool', ordered) },
    { label: '下载全部源 KO 检出统计 CSV', onClick: () => exportRows('all-source', rows) },
    { label: '下载检出分析说明 JSON', onClick: () => save('ko-detection-analysis.json', JSON.stringify(record, null, 2), 'application/json') },
  ];
  const imageAction = {
    label: '导出检出率图形', suggestedSize: { width: 1200, height: height + 50 },
    onClick: ({ format, width, height: exportHeight, pixelRatio }) => exportEChart(chartRef, {
      fileName: `ko-detection-${view}-page${currentPage + 1}`, format, pixelRatio,
      minWidth: width, maxWidth: width, minHeight: exportHeight, maxHeight: exportHeight,
      prepareOption: currentOption => ({
        ...currentOption,
        graphic: [{ type: 'text', left: 20, bottom: 5, style: {
          text: `${rule} · AD n=${rows[0].adSampleCount} / NC n=${rows[0].ncSampleCount} · ${view === 'scatter' ? filtered.length : shown.length} KO · descriptive · revision ${projection?.datasetRevision?.slice(0, 12) || 'direct'}`,
          fontSize: 10,
        } }],
      }),
    }),
  };
  const chart = <ReactECharts ref={chartRef} option={option} notMerge style={{ width: '100%', height: screenHeight }} ariaLabel="KO 检出率比较图" showDataTable={false}
    onEvents={{ click: p => { if (p.data?.row) setFocused(p.data.row.koId); }, brushSelected: e => {
      const indices = e.batch?.[0]?.selected?.[0]?.dataIndex || [];
      if (indices.length) add(indices.map(index => filtered[index].koId));
      setMessage({ key: rankKey, brush: `已框选 ${indices.length} 项` });
    } }} />;
  return <section className="detection-research" aria-label="KO 检出率研究工作区">
    <ChartContextBar label="检出口径与读图说明" summary={<>
      <span>{all ? '快捷全部匹配' : `快捷 Top ${top} KO`}</span><span>源对象 {rows.length}</span><span>对象池 {selected.length}</span>
      <span>AD {data.groups?.find(g => g.group === 'AD')?.sampleCount ?? 0} · NC {data.groups?.find(g => g.group === 'NC')?.sampleCount ?? 0} 个样本</span>
      <span>检出 <b>{rule}</b></span><span>描述性比较</span>
    </>}>
      <p>检出率分母为本组全部参与样本。差值单位为百分点，仅用于描述性比较。</p>
      <p>散点显示全部筛选匹配对象，坐标固定为 0–100%。同值点可能重叠，可用搜索与完整检出统计核对。框选后可加入对象池。</p>
      <p>已核验通路关联可在 KO 详情中查看。对象池仅使用明确选取的编号。</p>
      <p>统计明细记录快捷排名首批。对象池、排序和翻页后的结果可在图表工具栏下载。</p>
    </ChartContextBar>
    <div className="detection-tools">
      <label className="detection-search">搜索 KO
        <input type="search" aria-label="搜索检出 KO" placeholder="输入 KO 编号" value={search} onChange={e => setSearch(e.target.value)} />
      </label>
      <ResultDisclosure title="筛选与排序" summary={`匹配 ${filtered.length} 项 · ${DETECTION_SORTS[sort]}`}>
        <div className="detection-controls detection-controls--settings" role="group" aria-label="检出候选筛选与选取">
          <label>筛选指标<StyledSelect aria-label="检出率筛选指标" value={field} onChange={e => { setField(e.target.value); setMinimum(e.target.value === 'gap' ? -100 : 0); }}>
            {[['overall', '总体检出率 %'], ['ad', 'AD 检出率 %'], ['nc', 'NC 检出率 %'], ['gap', 'AD−NC 百分点']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </StyledSelect></label>
          <label>排序<StyledSelect aria-label="检出对象排序" value={sort} onChange={e => setSort(e.target.value)}>
            {Object.entries(DETECTION_SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </StyledSelect></label>
          <label>下限<input aria-label="检出率下限" type="number" min={-100} max={100} value={minimum} onChange={e => setMinimum(Number(e.target.value))} /></label>
          <label>上限<input aria-label="检出率上限" type="number" min={-100} max={100} value={maximum} onChange={e => setMaximum(Number(e.target.value))} /></label>
          <button type="button" className="analysis-button" onClick={() => { setPool(filtered.slice(0, all ? filtered.length : top).map(row => row.koId)); selectPage(0); }}>
            {all ? '选取全部筛选匹配' : `按筛选与排序选取 Top ${top}`}
          </button>
          <button type="button" className="analysis-button" onClick={() => { setPool(null); selectPage(0); }}>{all ? '恢复快捷全部匹配' : '恢复快捷 Top N'}</button>
          {manual?.ids && manual.key !== rankKey && <button type="button" className="analysis-button"
            onClick={() => { setPool(manual.ids); selectPage(0); }}>恢复手动对象池</button>}
        </div>
      </ResultDisclosure>
      <ResultDisclosure title="手动对象池与批量编号" summary={`已选 ${selected.length} 项`}>
        <div className="detection-controls">
          <label>批量输入 KO 编号<textarea rows={1} aria-label="批量检出 KO 编号" value={batch} onChange={e => { setBatch(e.target.value); setMessage(null); }} /></label>
          <button type="button" className="analysis-button" disabled={!batch.trim()} onClick={() => {
            const parsed = parseDetectionIds(batch, rows);
            const current = new Set(ids);
            const additions = parsed.valid.filter(id => !current.has(id));
            const duplicates = parsed.valid.length - additions.length;
            if (additions.length) add(additions);
            setMessage({ key: rankKey, batch: `已加入 ${additions.length} 项${duplicates ? `，已在池中 ${duplicates} 项` : ''}；未知编号 ${parsed.unknown.join('、') || '无'}` });
          }}>加入对象池</button>
          <button type="button" className="analysis-button" disabled={!selected.length} onClick={() => setPool([])}>清空对象池</button>
        </div>
        {message?.key === rankKey && message.batch && <p className="detection-batch-note" role="status">{message.batch}</p>}
        <div className="detection-pool">
          {(selected.length > 50 ? shown : selected).map(row => <button type="button" className="analysis-button" key={row.koId} onClick={() => setPool(ids.filter(id => id !== row.koId))}>
            移除 {row.koId} {row.chartRank > 0 && <span className="ranked-result-badge" aria-label={`全局排名 ${row.chartRank}`}>Top {row.chartRank}</span>}
          </button>)}
        </div>
      </ResultDisclosure>
    </div>
    {search && view !== 'scatter' && <p className="detection-search-note" role="status">
      匹配 {filtered.length} 项。打开「筛选与排序」选取候选后更新对象池。
    </p>}
    <div className="detection-plot">
      <div className="detection-plot__header chart-toolbar-line">
        <SegmentedControl className="detection-segments" role="group" aria-label="检出率图形类型">
          {Object.entries(VIEWS).map(([value, label]) => <button type="button" key={value} aria-pressed={view === value} onClick={() => setView(value)}>{label}</button>)}
        </SegmentedControl>
        <WorkspaceSlot name="style">
          {styleField && <ChartStyleToolbar fields={[styleField]} values={{ palette: groupPalette.value, heatPalette: ratePalette.value }}
            onChange={preferences.update} onReset={() => preferences.update(styleField.key, styleField.options[0].value)} />}
        </WorkspaceSlot>
        <WorkspaceSlot name="tools"><div className="sheet-actions" role="group" aria-label="检出率图表工具">
          <ChartExportMenu action={imageAction} storageKey="admeta:ko-detection:export" />
          <ChartDataDownloads actions={dataActions} label="下载检出数据" description="当前页、对象池与全部源 KO 使用不同范围。工作区下方的完整结果查询仍为样本级原始记录。" />
        </div></WorkspaceSlot>
      </div>
      <div className="detection-plot__controls">
        {view === 'scatter' ? <>
          <span>总览匹配 {filtered.length} · 散点独立于对象池</span>
          <button type="button" className="analysis-button" onClick={() => chartRef.current?.getEchartsInstance?.().dispatchAction({
            type: 'takeGlobalCursor', key: 'brush', brushOption: { brushType: 'rect', brushMode: 'single' },
          })}>启用矩形框选加入对象池</button>
        </> : <nav className="detection-controls" aria-label="检出对象分页">
          <label>每页对象<StyledSelect aria-label="每页检出对象" value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); selectPage(0); }}>
            {[10, 25, 50].map(n => <option key={n}>{n}</option>)}
          </StyledSelect></label>
          <button type="button" className="analysis-button" disabled={currentPage === 0} onClick={() => selectPage(currentPage - 1)}>上一页</button>
          <span>第 {currentPage + 1}/{pages} 页{shown.length > 0 && ` · 显示 ${currentPage * pageSize + 1}–${currentPage * pageSize + shown.length}`}</span>
          <button type="button" className="analysis-button" disabled={currentPage === pages - 1} onClick={() => selectPage(currentPage + 1)}>下一页</button>
        </nav>}
        {view === 'scatter' && message?.key === rankKey && message.brush && <span role="status">{message.brush}</span>}
      </div>
      <div ref={host} className="detection-plot__canvas">
        {view === 'heatmap' ? <NumericHeatmapSurface>{chart}</NumericHeatmapSurface> : chart}
      </div>
      {focus && <div className="detection-plot__controls" role="group" aria-label="聚焦 KO">
        <span role="status"><strong>{focus.koId}</strong> · AD {focus.adDetectedSamples}/{focus.adSampleCount}（{pct(focus.adDetectionRate)}），NC {focus.ncDetectedSamples}/{focus.ncSampleCount}（{pct(focus.ncDetectionRate)}） · 差值 {(focus.rateGap * 100).toFixed(2)} 个百分点</span>
        {onInspectKO && <button type="button" className="analysis-button" onClick={() => onInspectKO(focus.koId)}>查看 {focus.koId} 样本原值与统计证据</button>}
      </div>}
    </div>
    <ChartSupplement><ResultAction open={tableOpen} onOpenChange={setTableOpen} title="完整检出统计查询" summary={`当前匹配 ${filtered.length} 项`}>
      <ClientDataTable rows={filtered} ariaLabel="完整 KO 检出统计" renderRow={row => <tr key={row.koId}>
        <td><button className="analysis-button" type="button" onClick={() => { setFocused(row.koId); setTableOpen(false); }}>{row.koId}</button>
          {row.chartRank > 0 && row.chartRank <= data.rankedDisplay?.selectedCount &&
            <span className="ranked-result-badge" title="快捷排名的全局名次">Top {row.chartRank.toLocaleString()}</span>}</td>
        <td>{row.adDetectedSamples}/{row.adSampleCount}（{pct(row.adDetectionRate)}）</td>
        <td>{row.ncDetectedSamples}/{row.ncSampleCount}（{pct(row.ncDetectionRate)}）</td>
        <td>{(row.rateGap * 100).toFixed(2)}</td>
        <td><div className="detection-controls">
          <button className="analysis-button" type="button" onClick={() => add([row.koId])}>添加 {row.koId}</button>
          {onInspectKO && <button className="analysis-button" type="button" onClick={() => { setTableOpen(false); onInspectKO(row.koId); }}>详情 {row.koId}</button>}
        </div></td>
      </tr>}><thead><tr>{['KO', 'AD 检出/分母（率）', 'NC 检出/分母（率）', 'AD−NC 百分点', '对象操作'].map(label => <th key={label}>{label}</th>)}</tr></thead></ClientDataTable>
    </ResultAction></ChartSupplement>
  </section>;
}
