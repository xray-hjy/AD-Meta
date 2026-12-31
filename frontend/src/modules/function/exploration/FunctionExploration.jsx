import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { getDitingExploration } from '../api/diting';
import { exportEChart } from '../../../shared/charts/export/chartExport';
import CartesianEChart from '../../../shared/charts/echarts/CartesianEChart';
import ChartStyleToolbar from '../../../shared/charts/appearance/ChartStyleToolbar';
import ChartExportMenu from '../../../shared/charts/export/ChartExportMenu';
import ChartDataDownloads from '../../../shared/charts/export/ChartDataDownloads';
import ChartContextBar from '../../../shared/charts/frame/ChartContextBar';
import ChartSupplement from '../../../shared/charts/frame/ChartSupplement';
import useChartStylePreferences from '../../../shared/charts/appearance/useChartStylePreferences';
import { AD_NC_PALETTE_FIELD, adNcGroupColors, resolveAdNcPalette } from '../../../shared/charts/palettes/adNcPalettes';
import ClientDataTable from '../../../shared/data-display/ClientDataTable';
import ResultDisclosure from '../../../shared/data-display/ResultDisclosure';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import ProjectionLoadingState from '../../../analysis/session/projections/ProjectionLoadingState';
import { escapeTooltipText } from '../../../shared/lib/tooltipHtml';
import './function-exploration.css';

const EMPTY = [];
const COHORT = { mode: 'cohort', groups: [], sampleCodes: [] };
const fmt = v => v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toPrecision(5);
function readScope(value) { try { const result = JSON.parse(value); return result?.mode ? result : COHORT; } catch { return COHORT; } }
function reveal(target, block = 'start') {
  target?.focus({ preventScroll: true });
  target?.scrollIntoView?.({ block, inline: 'nearest' });
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const cell = v => typeof v === 'number' || typeof v === 'boolean' ? String(v) : `"${String(v ?? '').replace(/^[-=+@]/, "'$&").replaceAll('"', '""')}"`;

export default function FunctionExploration(props) {
  const [params] = useSearchParams();
  const [open, setOpen] = useState(() => Boolean(params.get('functionObject')));
  const [hasOpened, setHasOpened] = useState(open);
  if (props.fixedCohort) return <FunctionExplorationContent {...props} />;
  return <ChartSupplement>
    <ResultDisclosure title="KO 与通路研究对象联动" summary="完整统计与样本级证据" open={open} onToggle={event => {
      const expanded = event.currentTarget.open;
      setOpen(expanded);
      if (expanded) setHasOpened(true);
    }}>
      {hasOpened && <FunctionExplorationContent {...props} />}
    </ResultDisclosure>
  </ChartSupplement>;
}

function FunctionExplorationContent({ slug, revision: sourceRevision, projection, pathwayId, fixedCohort = false }) {
  const preferences = useChartStylePreferences('function-object-distribution');
  const groupPalette = resolveAdNcPalette(preferences.values.palette);
  const revision = projection?.datasetRevision || sourceRevision;
  const chartRef = useRef(null);
  const [params, setParams] = useSearchParams();
  const evidenceRef = useRef(null);
  const selectedRow = useRef(null);
  const resultsRef = useRef(null);
  const scrollToLinkedEvidence = useRef(Boolean(params.get('functionObject')));
  const [searches, setSearches] = useState({ ko: '', pathway: '' });
  const [sort, setSort] = useState('q'), [onlySignificant, setOnlySignificant] = useState(false), [limit, setLimit] = useState(20), [log, setLog] = useState(false);
  // Scope and thresholds travel in the URL across pathway/KO selections.
  const scope = fixedCohort ? COHORT : projection?.scope || readScope(params.get('functionScope'));
  const prevalence = projection?.projection?.parameters?.prevalenceMin ?? Number(params.get('functionPrevalence') || .1);
  const qMax = projection?.projection?.parameters?.qValueMax ?? Number(params.get('functionQ') || .05);
  const request = { scope, prevalenceMin: prevalence };
  const query = useQuery({ queryKey: ['function-exploration', slug, revision, request], enabled: Boolean(slug && revision), staleTime: Infinity,
    queryFn: ({ signal }) => getDitingExploration(slug, revision, request, signal), retry: false });
  const kind = params.get('functionKind') === 'pathway' || (!params.has('functionKind') && pathwayId) ? 'pathway' : 'ko';
  const rows = query.data?.[kind === 'ko' ? 'kos' : 'pathways'] || EMPTY;
  const search = searches[kind];
  const objectId = params.get('functionObject');
  const chosen = useMemo(() => rows.find(r => r.id === objectId)
    || (kind === 'pathway' && rows.find(r => r.id === pathwayId)) || null, [rows, objectId, kind, pathwayId]);
  const choose = (nextKind, id) => {
    if (nextKind === kind && !id) return;
    if (nextKind === kind && chosen?.id === id) {
      reveal(evidenceRef.current);
      return;
    }
    scrollToLinkedEvidence.current = Boolean(id);
    setParams(current => {
      const next = new URLSearchParams(current);
      next.set('functionKind', nextKind);
      next.set('functionObject', id);
      next.set('functionScope', JSON.stringify(scope));
      next.set('functionPrevalence', String(prevalence));
      next.set('functionQ', String(qMax));
      return next;
    });
  };
  const detail = useQuery({ queryKey: ['function-detail', slug, revision, request, kind, chosen?.id], enabled: Boolean(chosen), staleTime: Infinity,
    queryFn: ({ signal }) => getDitingExploration(slug, revision, { ...request, kind, feature: chosen.id }, signal), retry: false });
  // Sort once per field change, not on every keystroke across the KO catalogue.
  const sorted = useMemo(() => [...rows].sort((a, b) => sort === 'mean' ? b.mean - a.mean
    : sort === 'effect' ? Math.abs(b.effect ?? 0) - Math.abs(a.effect ?? 0)
      : (a.qValue ?? 2) - (b.qValue ?? 2) || a.name.localeCompare(b.name)), [rows, sort]);
  const term = search.trim().toLowerCase();
  const filtered = useMemo(() => sorted.filter(r =>
    (!term || r.name.toLowerCase().includes(term) || String(r.id).toLowerCase().includes(term))
    && (!onlySignificant || (r.qValue != null && r.qValue < qMax))), [sorted, term, onlySignificant, qMax]);
  const visible = useMemo(() => filtered.slice(0, limit), [filtered, limit]);
  const data = detail.data, item = data?.item, samples = data?.record.samples || EMPTY;
  const detailReady = Boolean(item && !detail.isFetching && !detail.error);
  useLayoutEffect(() => {
    if (scrollToLinkedEvidence.current && evidenceRef.current) {
      scrollToLinkedEvidence.current = false;
      reveal(evidenceRef.current);
    }
  }, [kind, chosen?.id]);
  const option = useMemo(() => !data ? {} : ({ animation: false, grid: { left: 80, right: 25, top: 55, bottom: 55 },
    xAxis: { type: 'value', min: -.5, max: 1.5, interval: .5, axisLabel: { formatter: x => x === 0 ? 'AD' : x === 1 ? 'NC' : '' }, splitLine: { show: false } },
    yAxis: { type: 'value', name: log ? 'log10(上游原值 + 1)' : '上游标准化丰度（非百分比）', nameLocation: 'middle', nameGap: 55, nameTextStyle: { fontSize: 11 } },
    tooltip: { formatter: p => `${escapeTooltipText(p.data[2])}<br/>原值 ${fmt(p.data[3])}` },
    series: ['AD', 'NC'].map((group, g) => ({ type: 'scatter', name: group, symbolSize: 7, itemStyle: { color: groupPalette.colors[g], opacity: .7 },
      data: samples.flatMap((s, i) => s.group === group ? [[g + (((i * 17) % 23) / 23 - .5) * .3, log ? Math.log10(data.values[i] + 1) : data.values[i], s.id, data.values[i]]] : []) })) }), [data, samples, log, groupPalette]);
  const record = query.data?.record;
  const { tested, passed, minimum } = useMemo(() => {
    const tested = rows.filter(r => r.tested);
    return { tested, passed: tested.filter(r => r.qValue < qMax), minimum: Math.min(...tested.map(r => r.qValue)) };
  }, [rows, qMax]);
  const statsDownload = () => {
    const keys = ['id', 'tested', 'reason', 'pValue', 'qValue', 'effect', 'AD_n', 'AD_detected', 'AD_mean', 'AD_median', 'AD_q1', 'AD_q3', 'NC_n', 'NC_detected', 'NC_mean', 'NC_median', 'NC_q1', 'NC_q3', 'analysisKey', 'revision', 'familyCount', 'detection', 'prevalenceMin', 'qThreshold', 'method', 'unit', 'koSourceSha256', 'pathwaySourceSha256'];
    const lines = rows.map(r => [r.id, r.tested, r.reason, r.pValue, r.qValue, r.effect,
      ...['AD', 'NC'].flatMap(g => ['count', 'detected', 'mean', 'median', 'q1', 'q3'].map(k => r.groups[g][k])), record.analysisKey, revision, tested.length, '>0', kind === 'ko' ? prevalence : 'none', qMax, record.method, record.unit, record.koSourceSha256, record.pathwaySourceSha256]);
    download(`functional-${kind}-complete.csv`, '\ufeff' + [keys, ...lines].map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv');
  };
  const sampleDownload = () => download('functional-samples.csv', '\ufeff' + [
    ['Sample', 'Group', 'Object', 'RawValue', 'Revision', 'AnalysisKey'],
    ...samples.map((sample, index) => [sample.id, sample.group, item.id, data.values[index], revision, data.record.analysisKey]),
  ].map(row => row.map(cell).join(',')).join('\r\n'), 'text/csv');
  const exportRecord = () => download('functional-analysis-record.json', JSON.stringify({
    ...record, verifiedMapping: data?.mapping || null, qThreshold: qMax, kind, selected: chosen?.id,
    display: { search, sort, limit, onlySignificant, transform: log ? 'log10(x+1)' : 'raw', palette: groupPalette.value, groupColors: adNcGroupColors(groupPalette) },
  }, null, 2), 'application/json');
  const imageAction = {
    label: '导出功能对象分布图', suggestedSize: { width: 1200, height: 600 },
    onClick: ({ format, width, height, pixelRatio }) => exportEChart(chartRef, {
      fileName: `functional-${kind}-${revision.slice(0, 8)}`, format, pixelRatio, minWidth: width, maxWidth: width, minHeight: height, maxHeight: height,
      prepareOption: chartOption => ({ ...chartOption, graphic: [{ type: 'text', left: 20, bottom: 4, style: {
        text: `AD/NC · MWU + BH (${kind === 'ko' ? record.koFamilyCount : record.pathwayFamilyCount} items) · ${log ? 'log10(x+1)' : 'raw'} · ${revision.slice(0, 12)} · normalized abundance, not percent`, fontSize: 10,
      } }] }),
    }),
  };
  return <section className="function-exploration" aria-label="KO 与通路研究对象联动">
    <ChartContextBar label="检验范围与口径" summary={<>
      <strong>{kind === 'ko' ? 'KO' : '通路'}统计</strong>
      {record && <>
        <span>AD {record.samples.filter(sample => sample.group === 'AD').length} · NC {record.samples.filter(sample => sample.group === 'NC').length}</span>
        <span>源对象 {rows.length} 项 · 检验 {tested.length} 项</span>
        <span>q &lt; {qMax} 通过 <b>{passed.length} 项</b></span>
        <span>最小 q {fmt(minimum)}</span>
      </>}
    </>}>
      <p>切换对象保持样本范围。数据修订 <code>{revision?.slice(0, 12)}</code>。</p>
      {scope.mode !== 'cohort' && pathwayId && <p>本联动区使用所选子集。通路概览与图形使用全队列。</p>}
      <p>KO 预筛为合并样本非零检出率 ≥ {prevalence * 100}%。通路使用独立的 BH 校正集合。排序和展示上限只影响结果展示。</p>
      <p>统计未调整协变量，指标反映功能潜能。通路活性与因果关系需独立验证。</p>
    </ChartContextBar>
    <div className="function-exploration__controls function-exploration__settings" role="group" aria-label="功能对象筛选">
      <SegmentedControl className="function-exploration__segments" role="group" aria-label="功能对象类型">
        <button type="button" aria-pressed={kind === 'ko'} onClick={() => choose('ko', '')}>查看 KO 对象</button>
        <button type="button" aria-pressed={kind === 'pathway'} onClick={() => choose('pathway', '')}>查看通路对象</button>
      </SegmentedControl>
      <label className="function-exploration__search">搜索编号或名称<input type="search" aria-label="搜索功能对象" value={search} onChange={e => setSearches({ ...searches, [kind]: e.target.value })} /></label>
      <label>排序<StyledSelect aria-label="功能对象排序" value={sort} onChange={e => setSort(e.target.value)}><option value="q">q 值从小到大</option><option value="mean">平均丰度</option><option value="effect">绝对效应量（探索）</option></StyledSelect></label>
      <label>展示上限<StyledSelect aria-label="功能结果展示上限" value={limit} onChange={e => setLimit(Number(e.target.value))}>{[10,20,50,100].map(n => <option key={n}>{n}</option>)}</StyledSelect></label>
      <label><input type="checkbox" checked={onlySignificant} onChange={e => setOnlySignificant(e.target.checked)} />仅当前 q 阈值通过项</label>
      {record && <ChartDataDownloads label="下载功能证据" actions={[
        { label: '下载本类全部统计 CSV', onClick: statsDownload },
        { label: '下载功能分析说明 JSON', onClick: exportRecord },
        ...(detailReady ? [{ label: '下载所选对象样本原值 CSV', onClick: sampleDownload }] : []),
      ]} description={`完整统计包含本类全部 ${rows.length} 项及未纳入原因。`} />}
    </div>
    {query.isPending && <ProjectionLoadingState compact message="正在读取同一修订的 KO / 通路完整统计…" />}
    {query.error && <ErrorState title="功能联动暂不可用" message={query.error.message} onRetry={query.refetch} />}
    {chosen && <section ref={evidenceRef} tabIndex={-1} className="function-exploration__detail" aria-label="功能对象样本证据">
      <header className="function-exploration__controls function-exploration__plot-head chart-toolbar-container">
        <h4>{item?.name || chosen.name}</h4>
        {detailReady && <div className="function-exploration__controls chart-frame__action-strip--fill" role="group" aria-label="样本分布图工具栏">
          <ChartStyleToolbar fields={[AD_NC_PALETTE_FIELD, { key: 'log', label: '丰度坐标', type: 'segments',
            options: [{ value: false, label: '上游原值' }, { value: true, label: 'log10(x + 1)' }],
            description: '只改变图形坐标，统计与下载使用原值。' }]}
            values={{ palette: groupPalette.value, log }}
            onChange={(key, value) => key === 'log' ? setLog(value) : preferences.update(key, value)}
            onReset={() => { setLog(false); preferences.reset(); }} />
          <ChartExportMenu action={imageAction} storageKey="admeta:function-evidence:export" />
        </div>}
        <button type="button" className="analysis-button" onClick={() => selectedRow.current
          ? reveal(selectedRow.current, 'center')
          : reveal(resultsRef.current)}>返回列表</button>
      </header>
      <div className="function-exploration__detail-body">
        {(detail.isFetching || detail.isPending) && <ProjectionLoadingState compact message="正在读取所选对象的样本级证据…" />}
        {detail.error && <ErrorState title="样本证据读取失败" message={detail.error.message} onRetry={detail.refetch} />}
        {detailReady && <>
          <div className="chart-stat-strip chart-stat-strip--compact">
            <strong>{item.qValue != null && item.qValue < qMax ? '通过当前 q 阈值' : '探索性查看 · 未通过阈值或未纳入检验'}</strong>
            <span>p {fmt(item.pValue)}</span><span>q {fmt(item.qValue)}</span><span>秩效应 {fmt(item.effect)}</span>
            <span>{kind === 'ko' ? '按 KO 编号查询' : '上游指标名称'}</span>
          </div>
          <div className="function-exploration__canvas">
            <CartesianEChart ref={chartRef} option={option} style={{ height: 'var(--function-plot-height, 360px)' }} showDataTable={false}
              ariaLabel="功能对象 AD NC 全部样本原值分布" />
          </div>
          <ClientDataTable rows={['AD', 'NC']} ariaLabel="所选功能对象分组统计" renderRow={group => {
            const values = item.groups[group];
            return <tr key={group}><th scope="row">{group}</th><td>{values.count}</td>
              <td>{values.detected}/{values.count}（{fmt(values.detected / values.count * 100)}%）</td>
              <td>{fmt(values.mean)}</td><td>{fmt(values.median)}</td><td>{fmt(values.q1)} ～ {fmt(values.q3)}</td></tr>;
          }}><thead><tr>{['组别', '样本数', '检出', '均值', '中位数', '四分位'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead></ClientDataTable>
          <ResultDisclosure title="通路与 KO 映射" summary={data.mapping ? '已核验的数值一致性' : '待核验'}>
            {data.mapping ? <>
              <p>公式 {data.mapping.formula} 已与 {data.mapping.sampleCount} 个样本逐一比对，最大绝对差 {fmt(data.mapping.maxAbsoluteError)}。DiTing 安装版本未知，KO 数值为上游标准化丰度。</p>
              <div className="function-exploration__controls" role="group" aria-label="已核验关联对象">
                <a href={data.mapping.source} className="analysis-button" target="_blank" rel="noreferrer">公开公式 v0.3 参考</a>
                {kind === 'pathway' ? data.mapping.kos.map(ko => <button className="analysis-button" type="button" key={ko} onClick={() => choose('ko', ko)}>查看 {ko}</button>)
                  : <button className="analysis-button" type="button" onClick={() => choose('pathway', data.mapping.pathway)}>返回已核验关联通路</button>}
              </div>
            </> : <p>目前可查询原值与统计。待核验的通路与 KO 关联仅展示状态。</p>}
          </ResultDisclosure>
        </>}
      </div>
    </section>}
    {record && <>
      <div ref={resultsRef} tabIndex={-1} className="function-exploration__status" role="status">
        <span>匹配 {filtered.length} 项 · 当前展示 {Math.min(filtered.length, limit)} 项</span>
        {!visible.length && (term || onlySignificant) && <button type="button" className="analysis-button" onClick={() => {
          setSearches({ ...searches, [kind]: '' });
          setOnlySignificant(false);
        }}>清除筛选</button>}
        {!passed.length && <span>无对象达到当前 q 阈值，仍可搜索并查看样本证据。</span>}
      </div>
      <ClientDataTable rows={visible} ariaLabel="功能对象完整统计查询" renderRow={r => <tr key={r.id}><td><button className="analysis-button function-exploration__row" type="button"
        ref={r.id === chosen?.id ? selectedRow : null} aria-current={r.id === chosen?.id || undefined}
        onClick={() => choose(kind, r.id)}>{r.name}</button></td><td>{r.tested ? '已检验' : '未纳入：低检出率'}</td><td>{fmt(r.groups.AD.mean)}</td><td>{fmt(r.groups.NC.mean)}</td><td>{r.groups.AD.detected}/{r.groups.AD.count}</td><td>{r.groups.NC.detected}/{r.groups.NC.count}</td><td>{fmt(r.effect)}</td><td>{fmt(r.pValue)}</td><td>{fmt(r.qValue)}</td></tr>}><thead><tr>{['研究对象', '纳入状态', 'AD 均值', 'NC 均值', 'AD 检出', 'NC 检出', '秩效应 AD−NC', 'p', 'BH q'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead></ClientDataTable>
    </>}
  </section>;
}
