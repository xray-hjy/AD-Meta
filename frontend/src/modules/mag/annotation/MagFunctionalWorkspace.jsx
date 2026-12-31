import { WorkspaceSlot } from '../../../shared/charts/frame/WorkspaceSlots';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getMagFunctions, magFunctionDownloadUrl } from '../api/mag';
import ChartFrame from '../../../shared/charts/frame/ChartFrame';
import ChartContextBar from '../../../shared/charts/frame/ChartContextBar';
import { ChartStyleControl } from '../../../shared/charts/appearance/ChartStyleToolbar';
import CollapsibleResultSection from '../../../shared/charts/frame/CollapsibleResultSection';
import ChartSupplement from '../../../shared/charts/frame/ChartSupplement';
import ChartTableAction from '../../../shared/charts/frame/ChartTableAction';
import ResultDisclosure from '../../../shared/data-display/ResultDisclosure';
import ResultAction from '../../../shared/data-display/ResultAction';
import DataTableViewport from '../../../shared/data-display/DataTableViewport';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import SlidingTabs from '../../../shared/ui/selection/SlidingTabs';
import LoadingState from '../../../shared/ui/feedback/LoadingState';
import ProjectionLoadingState from '../../../analysis/session/projections/ProjectionLoadingState';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import CountControl from '../charts/MagCountControl';
import MagFunctionalDownload from './MagFunctionalDownload';
import MagFunctionalChart from './MagFunctionalChart';
import MagFunctionalSources from './MagFunctionalSources';
import { functionMatrixOption, functionOverviewOption, functionBarOption, signalOption, themeEvidenceOption, comparisonDistributionOption } from './magFunctionOptions';
import './mag-functional.css';

const DEFAULTS = { namespace: 'kofam_ko', query: '', magQuery: '', magLimit: 40, featureLimit: 30, featureIds: '', magIds: '',
  valueKind: 'presence', rowOrder: 'taxonomy', columnOrder: 'rank', minCompleteness: '', maxContamination: '' };
const fmt = value => value == null ? '—' : Number(value).toLocaleString('en-US', { maximumSignificantDigits: 4 });
const names = { kofam_ko: 'KO', kofam_ec: 'EC', dbcan_family: 'CAZyme 家族', dbcan_subfamily: 'CAZyme 亚家族',
  dbcan_substrate: '底物预测', merops_family: 'MEROPS 家族', merops_id: 'MEROPS 命中', dram_db: 'DRAM HMM' };
function load(key, initialMagId, hasDram) {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { /* Optional state. */ }
  try {
    const shared = JSON.parse(new URLSearchParams(window.location.search).get('magFn') || 'null');
    if (shared?.release && key.endsWith(shared.release)) saved = shared.state;
  } catch { /* Invalid links do not replace saved selections. */ }
  const applied = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) {
    if (typeof saved?.applied?.[key] === typeof DEFAULTS[key]) applied[key] = saved.applied[key];
  }
  if (!names[applied.namespace]) applied.namespace = DEFAULTS.namespace;
  for (const name of ['magLimit', 'featureLimit']) {
    if (!Number.isInteger(applied[name]) || applied[name] < 1 || applied[name] > 1000) applied[name] = DEFAULTS[name];
  }
  const maxFeatures = Math.max(1, Math.floor(100_000 / applied.magLimit));
  const notice = applied.featureLimit > maxFeatures ? `恢复的选择超出展示预算，功能数量已调整至 ${maxFeatures} 项；完整数据仍可下载。` : '';
  if (notice) applied.featureLimit = maxFeatures;
  return { applied, tab: ['matrix', 'overview', 'themes', 'arg', 'bgc', 'signals'].includes(saved?.tab) ? saved.tab : hasDram ? 'matrix' : 'arg',
    notice,
    feature: typeof saved?.feature === 'string' ? saved.feature : '', comparison: Array.isArray(saved?.comparison) ? saved.comparison.filter(v => typeof v === 'string') : [],
    focusedMag: initialMagId || (typeof saved?.focusedMag === 'string' ? saved.focusedMag : ''), page: Number.isInteger(saved?.page) && saved.page > 0 ? saved.page : 1,
    carrierPage: Number.isInteger(saved?.carrierPage) && saved.carrierPage > 0 ? saved.carrierPage : 1 };
}

function QueryState({ query, children, loading }) {
  if (query.error) return <ErrorState message={query.error.message} onRetry={query.refetch} />;
  if (query.isPending) return loading || <LoadingState />;
  return children;
}

function CopyViewLink({ createUrl }) {
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 3600);
    return () => clearTimeout(timer);
  }, [notice]);
  const copy = async () => {
    const url = createUrl();
    if (url.length > 16000) {
      setNotice('选择清单过长，请下载配置与溯源保存完整条件。');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice('当前功能视图链接已复制');
    } catch {
      setNotice('复制不可用，请通过配置与溯源保存选择。');
    }
  };
  return <div className="mag-functional-copy">
    <button className="analysis-button" type="button" onClick={copy}>复制视图链接</button>
    <span role="status">{notice}</span>
  </div>;
}

function SignalPanel({ revision, namespace, scope, featureId, search = '' }) {
  const [signalsOpen, setSignalsOpen] = useState(false);
  const [kind, setKind] = useState('carriers'), [page, setPage] = useState(1), [selected, setSelected] = useState(featureId || '');
  const params = { revision, ...scope, namespace, kind, featureId: selected, query: search, offset: (page - 1) * 25, limit: 25 };
  const query = useQuery({ queryKey: ['mag', 'functional-signals', params], queryFn: ({ signal }) => getMagFunctions('signals', params, { signal }) });
  const chartData = query.data && { ...query.data, samples: query.data.samples };
  const signalControl = <label className="mag-inline-field">派生量<StyledSelect value={kind} onChange={e => setKind(e.target.value)}><option value="carriers">携带功能的 MAG 丰度和</option><option value="copies">MAG 丰度加权基因计数</option></StyledSelect></label>;
  return <>
    {selected && <CollapsibleResultSection title={`${selected} · 样本代理量分布`} storageKey="admeta:mag:signals:fold">
      <QueryState query={query} loading={<ProjectionLoadingState message="正在读取样本代理量…" />}>
        {chartData && <MagFunctionalChart kind="signals" data={chartData} buildOption={signalOption} />}
      </QueryState>
    </CollapsibleResultSection>}
    <ChartTableAction open={signalsOpen} onOpenChange={setSignalsOpen} title="派生信号结果" summary={chartData && `${chartData.total} 项 · 检验族 ${chartData.testFamily}`} controls={signalControl}
      actions={<a className="analysis-button" href={magFunctionDownloadUrl('signals', { revision, ...scope, namespace, signalKind: kind, query: search })}>完整匹配 CSV</a>}>
        <ChartContextBar summary={<span>沿用工作区样本范围 · 代表 MAG 丰度加权代理量</span>}>
          <p>以样本为检验单位，对所选功能库内全部功能作 BH 校正。原始群落 KO 使用独立数据与计量单位。</p>
        </ChartContextBar>
        <QueryState query={query}>{chartData && <DataTableViewport ariaLabel="功能派生信号" pagination={<PaginationControls page={page} pageCount={Math.ceil(query.data.total / 25)} onPageChange={setPage} ariaLabel="派生信号分页" />}>
          <thead><tr><th>功能</th><th>AD 均值</th><th>NC 均值</th><th>秩效应量</th><th>BH q</th></tr></thead><tbody>{query.data.items.map(r => <tr key={r.featureId}><td><button type="button" className="mag-functional-link" onClick={() => { setSelected(r.featureId); setSignalsOpen(false); }}>{r.featureId}</button></td><td>{fmt(r.adMean)}</td><td>{fmt(r.ncMean)}</td><td>{fmt(r.effect)}</td><td>{fmt(r.qValue)}</td></tr>)}</tbody>
        </DataTableViewport>}</QueryState>
    </ChartTableAction>
  </>;
}

function CommunityPanel({ revision, featureId }) {
  const query = useQuery({ queryKey: ['mag', 'functional-community', revision, featureId],
    queryFn: ({ signal }) => getMagFunctions('community', { revision, featureId }, { signal }) });
  const build = (data, style) => signalOption({ ...data, samples: data.items }, style);
  return <CollapsibleResultSection title={`${featureId} · 原始群落 KO 对照`} summary="关联修订 · DiTing 单位" storageKey="admeta:mag:community-ko:fold">
    <QueryState query={query}>{query.data?.available ? <>
      <ChartContextBar summary={<span>按 KO ID 对照</span>} label="来源与口径">
        <p>{query.data.meaning}</p><p>群落修订 <code>{query.data.communityRevision}</code></p>
      </ChartContextBar>
      <MagFunctionalChart kind="community-ko" data={query.data} buildOption={build} />
    </> : <p className="mag-muted">该 KO 在关联群落结果中暂无记录。</p>}</QueryState>
  </CollapsibleResultSection>;
}

function CandidateDistributions({ revision, scope, comparison, onDetail }) {
  const [page, setPage] = useState(1);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(comparison.length / 6)));
  const params = { revision, ...scope, magIds: comparison.join(','), limit: 6, offset: (currentPage - 1) * 6 };
  const query = useQuery({ queryKey: ['mag', 'functional-comparison-distributions', params],
    queryFn: ({ signal }) => getMagFunctions('distributions', params, { signal }) });
  return <CollapsibleResultSection title="候选 MAG 样本分布" summary={`当前分面 ${currentPage} / ${Math.ceil(comparison.length / 6)} · 每页 6 项`} storageKey="admeta:mag:compare-distributions:fold"
    actions={<MagFunctionalDownload kind="distributions" params={{ revision, ...scope, magIds: comparison.join(',') }}>全部候选样本 CSV</MagFunctionalDownload>}>
    <QueryState query={query}>{query.data && <MagFunctionalChart kind="comparison-distribution" data={query.data} buildOption={comparisonDistributionOption}
      onSelect={row => { if (row?.magId) onDetail(row.magId); }} label="当前分面的候选 MAG 箱线及全样本散点" />}</QueryState>
    <PaginationControls page={currentPage} pageCount={Math.ceil(comparison.length / 6)} onPageChange={setPage} ariaLabel="候选分布分面分页" />
    <ChartContextBar summary={<span>分面各自使用原始丰度百分比坐标</span>} label="分面读法">
      <p>箱体与须使用后端统计，样本包含零值。图像导出当前分面，样本 CSV 覆盖全部候选。</p>
    </ChartContextBar>
  </CollapsibleResultSection>;
}

export default function MagFunctionalWorkspace({ overview, scope, initialMagId = '', onDetail, onNavigate, scopeControls }) {
  const revision = overview.provenance.dataFingerprint, hasDram = Boolean(overview.capabilities.metabolism);
  const key = `admeta:mag:functional:${revision}`;
  const [saved] = useState(() => load(key, initialMagId, hasDram));
  const [applied, setApplied] = useState(saved.applied), [draft, setDraft] = useState(saved.applied), [tab, setTab] = useState(saved.tab);
  const [feature, setFeature] = useState(saved.feature), [focusedMag, setFocusedMag] = useState(saved.focusedMag);
  const [page, setPage] = useState(saved.page), [carrierPage, setCarrierPage] = useState(saved.carrierPage), [carrierSort, setCarrierSort] = useState('geneCount');
  const [comparison, setComparison] = useState(saved.comparison), [brush, setBrush] = useState([]), [theme, setTheme] = useState('butyrate');
  const [themeMag, setThemeMag] = useState(0);
  const [selectionError, setSelectionError] = useState(saved.notice);
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify({ applied, tab, feature, comparison, focusedMag, page, carrierPage })); } catch { /* Optional state. */ } }, [key, applied, tab, feature, comparison, focusedMag, page, carrierPage]);
  const params = { revision, ...applied };
  const functional = useQuery({ queryKey: ['mag', 'functional-overview', revision], enabled: hasDram,
    queryFn: ({ signal }) => getMagFunctions('overview', { revision }, { signal }), staleTime: Infinity });
  const matrix = useQuery({ queryKey: ['mag', 'functional-matrix', params], enabled: hasDram && tab === 'matrix',
    queryFn: ({ signal }) => getMagFunctions('matrix', params, { signal }), placeholderData: previous => previous });
  const directoryParams = { revision, namespace: applied.namespace, query: applied.query, limit: 25, offset: (page - 1) * 25 };
  const directory = useQuery({ queryKey: ['mag', 'functional-directory', directoryParams], enabled: hasDram && ['matrix', 'overview'].includes(tab),
    queryFn: ({ signal }) => getMagFunctions('features', directoryParams, { signal }) });
  const ranking = useQuery({ queryKey: ['mag', 'functional-ranking', revision, applied.namespace, applied.query, applied.featureLimit], enabled: hasDram && tab === 'overview',
    queryFn: ({ signal }) => getMagFunctions('features', { revision, namespace: applied.namespace, query: applied.query, limit: applied.featureLimit }, { signal }) });
  const carrierParams = { revision, ...scope, namespace: applied.namespace, featureId: feature, limit: 25, offset: (carrierPage - 1) * 25, sortBy: carrierSort };
  const carriers = useQuery({ queryKey: ['mag', 'functional-carriers', carrierParams], enabled: hasDram && Boolean(feature),
    queryFn: ({ signal }) => getMagFunctions('carriers', carrierParams, { signal }) });
  const themeQuery = useQuery({ queryKey: ['mag', 'functional-theme', revision, theme, applied], enabled: hasDram && tab === 'themes',
    queryFn: ({ signal }) => getMagFunctions(`themes/${theme}`, { revision, ...applied }, { signal }) });
  const compareParams = { revision, ...scope, magIds: comparison.join(',') };
  const compare = useQuery({ queryKey: ['mag', 'functional-compare', compareParams], enabled: hasDram && comparison.length > 0,
    queryFn: ({ signal }) => getMagFunctions('compare', compareParams, { signal }) });
  const tabs = [hasDram && ['matrix', '功能谱'], hasDram && ['overview', '功能总览'], hasDram && ['themes', '代谢专题'],
    overview.capabilities.arg && ['arg', 'ARG'], overview.capabilities.bgc && ['bgc', 'BGC'], hasDram && ['signals', '样本代理量']].filter(Boolean);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [carriersOpen, setCarriersOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const chooseFeature = id => { setFeature(id); setCarrierPage(1); };
  const openCell = item => { if (item?.magId) { setFocusedMag(item.magId); onDetail?.(item.magId, { tab: item.role === 'annotation' ? 'quality' : 'function', featureId: item.featureId || '', namespace: item.namespace || applied.namespace }); } };
  const add = ids => setComparison(current => [...new Set([...current, ...ids])]);
  const apply = e => {
    e.preventDefault();
    const ids = [...new Set(draft.magIds.split(/[,;\s]+/).filter(Boolean))];
    const unknown = functional.data && ids.filter(id => !functional.data.items.some(r => r.magId === id));
    if (unknown?.length) { setSelectionError(`固定清单包含当前发布中不存在的 MAG：${unknown.slice(0, 3).join('、')}`); return; }
    const count = Math.min(draft.magLimit, ids.length || overview.provenance.magCount);
    const matrixMags = Math.min(count, matrixCounts?.matchedMags ?? count);
    const matrixFeatures = Math.min(draft.featureLimit, matrixCounts?.matchedFeatures ?? draft.featureLimit);
    if (['matrix', 'arg', 'bgc'].includes(tab) && matrixMags * matrixFeatures > 100_000) {
      setSelectionError(`${matrixMags} 个 MAG × ${matrixFeatures} 项功能超过 100,000 个单元格。请将功能数量调至 ${Math.floor(100_000 / Math.max(1, matrixMags))} 项以内，或减少 MAG。完整匹配矩阵可下载。`); return;
    }
    const next = { ...draft, magLimit: count, magIds: ids.join(',') };
    setSelectionError(''); setDraft(next); setApplied(next); setPage(1); setFeature('');
  };
  const field = name => ({ value: draft[name], onChange: e => setDraft(current => ({ ...current, [name]: e.target.value })) });
  const activeNamespace = names[applied.namespace];
  const chartLoading = <ProjectionLoadingState message="正在读取 MAG 功能图表…" />;
  const overviewData = useMemo(() => {
    if (!functional.data) return null;
    const manual = applied.magIds.split(/[,;\s]+/).filter(Boolean);
    const ordered = manual.length ? manual.map(id => functional.data.items.find(r => r.magId === id)).filter(Boolean) : functional.data.items;
    return { ...functional.data, items: ordered.filter(r =>
      (!manual.length || manual.includes(r.magId)) && (!applied.magQuery || `${r.magId} ${Object.values(r.taxonomy).join(' ')}`.toLowerCase().includes(applied.magQuery.toLowerCase())) &&
      (applied.minCompleteness === '' || (r.quality.completenessPercent != null && r.quality.completenessPercent >= Number(applied.minCompleteness))) &&
      (applied.maxContamination === '' || (r.quality.contaminationPercent != null && r.quality.contaminationPercent <= Number(applied.maxContamination)))).slice(0, applied.magLimit) };
  }, [functional.data, applied]);
  const dirty = JSON.stringify(applied) !== JSON.stringify(draft);
  const sameMatrixFilters = !matrix.isFetching && ['namespace', 'query', 'magQuery', 'featureIds', 'magIds', 'minCompleteness', 'maxContamination']
    .every(key => draft[key] === applied[key]);
  const matrixCounts = tab === 'matrix' && sameMatrixFilters ? matrix.data?.selection : null;
  const availableMags = matrixCounts?.matchedMags ?? overview.provenance.magCount;
  const availableFeatures = matrixCounts?.matchedFeatures ?? functional.data?.report.namespaces?.[draft.namespace]?.featureCount ?? 1000;
  const hasMatrixBudget = ['matrix', 'arg', 'bgc'].includes(tab);
  const availableMatrixFeatures = ['arg', 'bgc'].includes(tab) ? draft.featureLimit : availableFeatures;
  const magCapacity = hasMatrixBudget ? Math.min(1000, Math.floor(100_000 / Math.max(1, Math.min(draft.featureLimit, availableMatrixFeatures)))) : 1000;
  const featureCapacity = hasMatrixBudget ? Math.min(1000, Math.floor(100_000 / Math.max(1, Math.min(draft.magLimit, availableMags)))) : 1000;
  const createUrl = () => {
    const url = new URL(window.location.href);
    const payload = { release: revision, datasetKey: overview.provenance.datasetKey, scope,
      state: { applied, tab, feature, focusedMag, comparison } };
    url.searchParams.set('magFn', JSON.stringify(payload));
    return url.href;
  };
  const buildBars = useMemo(() => (data, style) => functionBarOption(data.items, style), []);
  const selectAxis = event => {
    const featureAxis = event.transposed ? 'yAxis' : 'xAxis';
    if (event.axis === featureAxis && matrix.data.features.some(r => r.featureId === event.value)) chooseFeature(event.value);
    else if (matrix.data.mags.some(r => r.magId === event.value)) openCell({ magId: event.value });
  };
  const viewControls = <div className="mag-functional-views">
    <SlidingTabs className="mag-functional-tabs" aria-label="功能分析视图">{tabs.map(([id, label]) => <button key={id} id={`mag-fn-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="mag-functional-panel" onClick={() => setTab(id)}>{label}</button>)}</SlidingTabs>
    <CopyViewLink createUrl={createUrl} />
  </div>;
  return <ChartFrame title="MAG 功能注释" subtitle="查看代表 MAG 的功能谱、样本分布与基因证据。" layout="document"
    controls={hasDram ?
      <form className="mag-heatmap-settings mag-functional-settings" data-view={tab} onSubmit={apply} aria-label="功能注释展示设置">
        {viewControls}
        <div className="mag-heatmap-settings__main mag-functional-query">{['matrix', 'overview', 'signals'].includes(tab) && <><label>功能库<StyledSelect {...field('namespace')}>{Object.entries(names).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</StyledSelect></label>
          <label>功能 ID / 描述<input {...field('query')} placeholder="KO、家族或描述" /></label></>}
          {tab !== 'signals' && <label>MAG / 分类<input {...field('magQuery')} placeholder="MAG ID 或 GTDB" /></label>}
        </div>
        {tab !== 'signals' && <div className="mag-heatmap-settings__main mag-functional-limits">
          <CountControl value={draft.magLimit} max={availableMags} capacity={magCapacity} noun="MAG" onChange={magLimit => setDraft(s => ({ ...s, magLimit }))} />
          {tab !== 'themes' && <CountControl value={draft.featureLimit} max={['arg', 'bgc'].includes(tab) ? 100 : availableFeatures}
            capacity={featureCapacity} noun="功能" onChange={featureLimit => setDraft(s => ({ ...s, featureLimit }))} />}
          {tab === 'matrix' && <label>数值含义<StyledSelect {...field('valueKind')}><option value="presence">存在 / 本次未命中</option><option value="count">注释基因计数 · log1p 颜色</option></StyledSelect></label>}
        </div>}
        {tab !== 'signals' && <details><summary>高级 MAG 与功能选择</summary><div className="mag-heatmap-settings__advanced">
          <label>完整度 ≥ %<input type="number" min="0" max="100" {...field('minCompleteness')} /></label><label>污染率 ≤ %<input type="number" min="0" max="100" {...field('maxContamination')} /></label>
          {tab === 'matrix' && <><label>MAG 排列<StyledSelect {...field('rowOrder')}><option value="taxonomy">分类与 ID</option><option value="cluster">功能相似聚类</option></StyledSelect></label>
          <label>功能排列<StyledSelect {...field('columnOrder')}><option value="rank">携带 MAG 数</option><option value="id">功能 ID</option><option value="cluster">功能相似聚类</option></StyledSelect></label></>}
          <label>固定 MAG 清单<textarea rows="2" {...field('magIds')} placeholder="逗号或换行分隔；保留清单顺序" /></label>
          {tab === 'matrix' && <label>固定功能清单<textarea rows="2" {...field('featureIds')} placeholder="同一命名空间内的功能 ID" /></label>}</div></details>}
        {selectionError && <p role="alert" className="mag-inline-notice">{selectionError}</p>}
        <div className="mag-heatmap-settings__footer"><button className="analysis-button analysis-button--primary" type="submit">应用设置</button><button className="analysis-button" type="button" onClick={() => { setDraft(DEFAULTS); setSelectionError(''); }}>恢复默认条件</button><span role="status">{dirty ? '有未应用更改' : '设置已应用'}</span>
          {tab === 'matrix' && <span>展示上限 100,000 个单元格</span>}</div>
      </form> : viewControls}>
    <div id="mag-functional-panel" className="mag-functional-panel" role="tabpanel" aria-labelledby={`mag-fn-${tab}`}>
      <WorkspaceSlot name="summary"><ChartContextBar summary={<><strong>代表 MAG 目录</strong><span>{overview.provenance.magCount} 个 MAG</span></>}>
        <p>功能注释沿用当前发布。样本筛选作用于丰度旁注、候选分布和样本代理量，协变量校正另行计算。</p>
      </ChartContextBar></WorkspaceSlot>
      {scopeControls && (feature || comparison.length || tab === 'signals') ? <ResultDisclosure title="样本统计范围"
        summary={`AD ${overview.provenance.groupCounts.AD} / NC ${overview.provenance.groupCounts.NC}`}>{scopeControls}</ResultDisclosure> : null}
      {tab === 'matrix' && <CollapsibleResultSection primary title="MAG 功能谱" summary={matrix.data && <>
        {activeNamespace} · 匹配 MAG {matrix.data.selection.matchedMags} / {matrix.data.selection.catalogMags} · <span>匹配功能 {matrix.data.selection.matchedFeatures}</span>
        {matrix.isFetching && <> · <LoadingState variant="inline" message="更新中，暂显示上次结果" /></>}
      </>} storageKey="admeta:mag:functional-matrix:fold">
        <QueryState query={matrix} loading={chartLoading}>
          {matrix.data && (matrix.data.mags.length && matrix.data.features.length ? <MagFunctionalChart kind="matrix" data={matrix.data} buildOption={functionMatrixOption} camera onSelect={openCell} onAxis={selectAxis} label="MAG 与功能注释矩阵" /> : <p className="mag-functional-empty">当前条件没有匹配 MAG 或功能，请调整选择。</p>)}
        </QueryState>
      </CollapsibleResultSection>}
      {tab === 'overview' && <>
        {functional.data && <div className="mag-functional-context"><span>预测基因 {fmt(functional.data.report.geneCount)}</span><span>已核验命名空间 {functional.data.namespaces.length}</span><span>每个基因在联合注释比例中只计一次。</span></div>}
        <CollapsibleResultSection title="MAG 注释覆盖" summary={overviewData && `${overviewData.items.length} 个匹配 MAG`} storageKey="admeta:mag:functional-overview:fold">
          <QueryState query={functional} loading={chartLoading}>{overviewData && <MagFunctionalChart kind="overview" data={overviewData} buildOption={functionOverviewOption} onSelect={openCell} onBrush={setBrush} />}</QueryState>
        </CollapsibleResultSection>
        {brush.length > 0 && <div className="mag-brush-results"><span>已定位 {brush.length} 个 MAG</span><button className="analysis-button" type="button" onClick={() => add(brush)}>加入比较集合</button></div>}
        {functional.data && <CollapsibleResultSection title={`${activeNamespace} 携带数量`} summary="全代表 MAG 目录 · 功能筛选" storageKey="admeta:mag:functional-ranking:fold"><QueryState query={ranking} loading={chartLoading}>{ranking.data && <MagFunctionalChart kind="ranking" data={ranking.data} buildOption={buildBars} onSelect={r => chooseFeature(r.featureId)} />}</QueryState></CollapsibleResultSection>}
      </>}
      {tab === 'themes' && <>
        <CollapsibleResultSection title={themeQuery.data?.theme.label || '代谢专题'} summary="步骤 / 基因证据" storageKey="admeta:mag:themes:fold" className="mag-catalog-chart-section"
          controls={functional.data?.themes.length > 0 && <ChartStyleControl field={{ key: 'theme', type: 'segments', label: '专题',
            options: functional.data.themes.map(r => ({ value: r.id, label: r.label })) }} value={theme}
            onChange={(_key, value) => { setTheme(value); setThemeMag(0); }} />}>
          <QueryState query={themeQuery} loading={chartLoading}>{themeQuery.data && <>
            <ChartContextBar summary={<span>研究基因集合 · 各基因独立评价</span>} label="专题定义">
              <p>{themeQuery.data.theme.description}</p>
              <p>{themeQuery.data.theme.definitionVersion} · {themeQuery.data.theme.source}</p>
            </ChartContextBar>
            {themeQuery.data.features.length
              ? <MagFunctionalChart kind="themes" data={themeQuery.data} buildOption={functionMatrixOption} camera onSelect={openCell} />
              : <p className="mag-functional-empty">当前注释未提供该集合的可评价功能标识。</p>}
          </>}</QueryState>
        </CollapsibleResultSection>
        {themeQuery.data?.mags.length > 0 && <CollapsibleResultSection title="单 MAG 专题基因证据" summary="各基因独立评价" storageKey="admeta:mag:theme-evidence:fold"
          controls={<label className="mag-inline-field">MAG<StyledSelect value={Math.min(themeMag, themeQuery.data.mags.length - 1)} onChange={e => setThemeMag(Number(e.target.value))}>{themeQuery.data.mags.map((r, i) => <option key={r.magId} value={i}>{r.label} · {r.magId}</option>)}</StyledSelect></label>}>
          <MagFunctionalChart kind="theme-evidence" data={{ ...themeQuery.data, selectedIndex: Math.min(themeMag, themeQuery.data.mags.length - 1) }} buildOption={themeEvidenceOption} height={Math.max(260, Math.ceil(themeQuery.data.features.length / 3) * 80)} onSelect={openCell} />
        </CollapsibleResultSection>}
      </>}
      {['arg', 'bgc'].includes(tab) && <MagFunctionalSources key={tab} module={tab} revision={revision} overview={overview} selection={hasDram ? applied : null} initialMagId={focusedMag} onDetail={onDetail} />}
      {tab === 'signals' && (['kofam_ko', 'dbcan_family', 'dbcan_substrate', 'merops_family'].includes(applied.namespace)
        ? <SignalPanel key={`${applied.namespace}:${applied.query}`} revision={revision} namespace={applied.namespace} scope={scope} featureId={feature} search={applied.query} />
        : <p className="mag-overview-note">样本代理量支持 KO、CAZyme 家族/底物及 MEROPS 家族，请选择相应功能库并应用。</p>)}
      {hasDram && ['matrix', 'overview'].includes(tab) && <ChartTableAction open={directoryOpen} onOpenChange={setDirectoryOpen} title="功能目录" summary={directory.data ? `${directory.data.total} 项 · 第 ${page} 页` : ''}
        actions={<><MagFunctionalDownload kind="features" params={{ revision, namespace: applied.namespace, query: applied.query }}>完整目录 CSV</MagFunctionalDownload><MagFunctionalDownload kind="matrix" params={params}>图形原始矩阵</MagFunctionalDownload><MagFunctionalDownload kind="matrix" params={{ ...params, allMatches: 1 }}>全部匹配矩阵</MagFunctionalDownload><MagFunctionalDownload kind="provenance" params={params}>配置与溯源</MagFunctionalDownload></>}>
        <QueryState query={directory}><DataTableViewport ariaLabel="MAG 功能目录" pagination={<PaginationControls page={page} pageCount={Math.ceil((directory.data?.total || 0) / 25)} onPageChange={setPage} ariaLabel="功能目录分页" />}>
          <thead><tr><th>功能 ID</th><th>来源描述</th><th>携带 MAG</th><th>注释基因</th></tr></thead><tbody>{directory.data?.items.map(r => <tr key={r.featureId} aria-selected={feature === r.featureId}><td><button type="button" className="mag-functional-link" onClick={() => { chooseFeature(r.featureId); setDirectoryOpen(false); }}>{r.featureId}</button></td><td>{r.description || '未提供描述'}</td><td>{fmt(r.carrierCount)}</td><td>{fmt(r.geneCount)}</td></tr>)}</tbody>
        </DataTableViewport></QueryState>
      </ChartTableAction>}
      {feature && ['matrix', 'overview'].includes(tab) && <>
        <ChartTableAction open={carriersOpen} onOpenChange={setCarriersOpen} title={`${feature} · 携带 MAG`} summary={`${carriers.data?.total ?? '…'} 个`}
          controls={<label className="mag-inline-field">排序<StyledSelect value={carrierSort} onChange={e => { setCarrierSort(e.target.value); setCarrierPage(1); }}><option value="geneCount">基因计数</option><option value="qValue">MAG q 值</option><option value="meanPercent">MAG 平均丰度</option><option value="magId">MAG ID</option></StyledSelect></label>}
          actions={<MagFunctionalDownload kind="carriers" params={{ revision, ...scope, namespace: applied.namespace, featureId: feature }}>完整携带者 CSV</MagFunctionalDownload>}>
          <QueryState query={carriers}><DataTableViewport ariaLabel="功能携带 MAG" pagination={<PaginationControls page={carrierPage} pageCount={Math.ceil((carriers.data?.total || 0) / 25)} onPageChange={setCarrierPage} ariaLabel="携带 MAG 分页" />}>
            <thead><tr><th>MAG</th><th>分类</th><th>基因计数</th><th>AD 均值 %</th><th>NC 均值 %</th><th>MAG q</th><th>比较</th></tr></thead><tbody>{carriers.data?.items.map(r => <tr key={r.magId}><td><button className="mag-functional-link" type="button" onClick={() => { setCarriersOpen(false); openCell({ ...r, featureId: feature }); }}>{r.magId}</button></td><td>{r.taxonomyName}</td><td>{r.geneCount}</td><td>{fmt(r.adMeanPercent)}</td><td>{fmt(r.ncMeanPercent)}</td><td>{fmt(r.qValue)}</td><td><button className="analysis-button" type="button" onClick={() => add([r.magId])}>加入</button></td></tr>)}</tbody>
          </DataTableViewport></QueryState><ChartContextBar summary={<span>q 值按当前样本范围、全部代表 MAG 检验族计算</span>}>
            <p>基因计数来自当前 MAG 的静态注释，丰度统计以样本为单位。</p>
          </ChartContextBar>
        </ChartTableAction>
        {applied.namespace === 'kofam_ko' && /^K\d{5}$/.test(feature) && <CommunityPanel revision={revision} featureId={feature} />}
      </>}
      {comparison.length > 0 && <ChartTableAction open={compareOpen} onOpenChange={setCompareOpen} title="固定 MAG 比较集合" summary={`${comparison.length} 个`} actions={<><button className="analysis-button" type="button" onClick={() => { setCompareOpen(false); setDraft(s => ({ ...s, magIds: comparison.join('\n'), magLimit: comparison.length })); setTab('matrix'); }}>用此集合配置功能谱</button><button className="analysis-button" type="button" onClick={() => { setCompareOpen(false); setComparison([]); }}>清空集合</button></>}>
        <QueryState query={compare}><DataTableViewport ariaLabel="固定 MAG 对照"><thead><tr><th>MAG</th><th>完整度 %</th><th>污染率 %</th><th>KO 种类</th><th>AD / NC 均值 %</th><th>操作</th></tr></thead><tbody>{compare.data?.items.map(r => <tr key={r.magId}><td><button className="mag-functional-link" type="button" onClick={() => onDetail(r.magId)}>{r.magId}</button></td><td>{fmt(r.completenessPercent)}</td><td>{fmt(r.contaminationPercent)}</td><td>{r.functional.kofam_ko_unique_features}</td><td>{fmt(r.adMeanPercent)} / {fmt(r.ncMeanPercent)}</td><td><button className="analysis-button" type="button" onClick={() => onNavigate('distribution', r.magId)}>样本分布</button><button className="analysis-button" type="button" onClick={() => { if (comparison.length === 1) setCompareOpen(false); setComparison(s => s.filter(id => id !== r.magId)); }}>移除</button></td></tr>)}</tbody></DataTableViewport></QueryState>
      </ChartTableAction>}
      {comparison.length > 0 && <CandidateDistributions revision={revision} scope={scope} comparison={comparison} onDetail={onDetail} />}
      {hasDram && <ChartSupplement><ResultAction kind="info" title="方法、功能边界与汇总核对"><p>注释表示编码潜力；不等于表达、代谢活性或临床结论。KO、CAZyme、ARG 和 BGC 各保留来源与计数单位。</p><p>DRAM 源运行：{functional.data?.report.runId}；汇总：{functional.data?.report.summaryRunId}。</p>
        <p>distill 单 KO 行与矩阵存在差异：{functional.data?.report.distill.differingRows} 行。专题使用已核对的基因计数，原始 distill 保留待核对；不将其零值直接解释为功能缺失。</p></ResultAction></ChartSupplement>}
    </div>
  </ChartFrame>;
}
