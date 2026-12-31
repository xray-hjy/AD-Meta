import ChartSupplement from '../../../shared/charts/frame/ChartSupplement';
import ResultAction from '../../../shared/data-display/ResultAction';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { getMagHeatmap, magDownloadUrl, magHeatmapRequest } from '../api/mag';
import { downloadBlob } from '../../../shared/lib/download';
import ChartFrame from '../../../shared/charts/frame/ChartFrame';
import ChartContextBar from '../../../shared/charts/frame/ChartContextBar';
import { WorkspaceSlot } from '../../../shared/charts/frame/WorkspaceSlots';
import ChartStyleToolbar from '../../../shared/charts/appearance/ChartStyleToolbar';
import ProjectionLoadingState from '../../../analysis/session/projections/ProjectionLoadingState';
import useChartStylePreferences from '../../../shared/charts/appearance/useChartStylePreferences';
import CollapsibleResultSection from '../../../shared/charts/frame/CollapsibleResultSection';
import ChartTableAction from '../../../shared/charts/frame/ChartTableAction';
import DataTableViewport from '../../../shared/data-display/DataTableViewport';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import { MagChartExportMenu, MagHeatmapCountControl } from '../charts/MagToolbar';
import MagSearchInput, { MagCandidateInput } from '../abundance/MagSearchInput';
import MagResultDownload from '../charts/MagResultDownload';
import { HEATMAP_PALETTE_OPTIONS, ROW_Z_PALETTE_OPTIONS } from '../../../shared/charts/heatmap/heatmapPalettes';
import { HEATMAP_STYLE_DEFAULTS, heatmapColors } from './magHeatmapOption';
import './mag-heatmap.css';
import { heatmapTrees, treeMaximum } from './magDendrogram';

const MagChart = lazy(() => import('../charts/MagCharts'));
export const DEFAULT_HEATMAP_SETTINGS = { heatmapMode: 'abundance', candidateKind: 'statistics', heatmapQuery: '', heatmapIds: '', topN: 20,
  minMean: 0, sampleThreshold: 0, minSamplePercent: 0, minCompleteness: '', maxContamination: '', maxQ: 0.05, minEffect: 0,
  sampleOrder: 'group', rowOrder: 'rank', colorMode: 'abundance' };
const choices = items => items.map(([value, label]) => ({ value, label }));
const STYLE_FIELDS = [
  { key: 'transposed', label: '交换横纵轴', type: 'toggle', description: '切换样本 / MAG 的显示方向；丰度与按 MAG 标准化保持不变' },
  { key: 'palette', label: '配色', type: 'palette', options: HEATMAP_PALETTE_OPTIONS, description: '连续色系 · 左侧低丰度，右侧高丰度' },
  { key: 'annotations', label: '注释条', type: 'switch' },
  { key: 'labels', label: '标签', type: 'switch' },
  { key: 'borders', label: '单元格边界', type: 'switch', more: true },
  { key: 'demographics', label: '年龄 / 性别注释', type: 'switch', more: true },
  { key: 'dendrograms', label: '聚类树', type: 'switch', more: true, description: '显示已启用的样本 / MAG 聚类分支，不改变聚类或丰度' },
  { key: 'font', label: '标签字号', more: true, options: choices([['small', '小'], ['standard', '标准'], ['large', '大']]) },
];
const fmt = value => value == null ? '—' : Number(value).toLocaleString('en-US', { maximumSignificantDigits: 4 });
const SAMPLE_ORDER_LABELS = { group: 'AD/NC · 批次 · ID 排序，未聚类', withinGroup: 'AD、NC 各组内部聚类', cluster: '全部样本共同聚类' };
const SELECTION_FIELDS = ['heatmapMode', 'candidateKind', 'heatmapQuery', 'heatmapIds', 'minMean', 'sampleThreshold',
  'minSamplePercent', 'minCompleteness', 'maxContamination', 'maxQ', 'minEffect'];
const EMPTY_MAG_IDS = Object.freeze([]);
function readSettings(key, initialMagId, initialMagIds) {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(key) || localStorage.getItem(key)); } catch { /* Optional storage. */ }
  const settings = { ...DEFAULT_HEATMAP_SETTINGS, ...(saved?.settings || {}) };
  if (initialMagIds?.length) {
    return { ...settings, heatmapMode: 'candidate', candidateKind: 'manual', heatmapIds: initialMagIds.join('\n'), topN: 0,
      heatmapQuery: '', minMean: 0, minSamplePercent: 0, minCompleteness: '', maxContamination: '' };
  }
  if (initialMagId) {
    settings.heatmapMode = 'candidate'; settings.candidateKind = 'manual';
    settings.heatmapIds = [...new Set([...settings.heatmapIds.split(/[,;\s]+/).filter(Boolean), initialMagId])].join('\n');
  }
  return settings;
}
function downloadJson(value, filename) {
  downloadBlob(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }), filename);
}

function HeatmapMethods({ data, applied, style }) {
  const { sampleOrder, rowOrder, colorMode } = { ...applied, ...data.settings };
  const clustering = sampleOrder !== 'group' || rowOrder === 'cluster';
  const sampleTrees = data.dendrograms?.samples || [];
  const magTree = data.dendrograms?.mags;
  const distances = [];
  if (sampleTrees.some(tree => tree.merges.length)) distances.push(`样本树 0–${fmt(treeMaximum(sampleTrees))}`);
  if (magTree?.merges?.length) distances.push(`MAG 树 0–${fmt(treeMaximum([magTree]))}`);
  const selection = data.selectionAudit;

  return <>
    <div className="mag-heatmap-clustering" aria-label="当前热图聚类方法">
      <strong>聚类与排列</strong>
      <dl><div><dt>样本</dt><dd>{data.methods?.sampleOrder || SAMPLE_ORDER_LABELS[sampleOrder]}</dd></div>
        <div><dt>MAG</dt><dd>{rowOrder === 'cluster' ? '层次聚类' : '保留选行排序'}</dd></div></dl>
    </div>
    <ChartSupplement><ResultAction kind="audit" className="result-dialog__body--fit" title="筛选明细与绘图方法">
      <div className="mag-heatmap-methods__body">
        <section className="mag-heatmap-methods__card">
          <h4>显示与检验</h4>
          <dl>
            <div><dt>选行方式</dt><dd>{data.selection}</dd></div>
            <div><dt>坐标轴</dt><dd>横轴 {style.transposed ? 'MAG' : '样本'} · 纵轴 {style.transposed ? '样本' : 'MAG'}</dd></div>
            <div><dt>颜色变换</dt><dd>{data.methods?.colorTransform || (colorMode === 'rowZ' ? '按 MAG 对 log10(1 + 丰度%) 作 Z-score' : 'log10(1 + 丰度%)')}。交换坐标轴后，Z-score 仍按所选样本计算每个 MAG 的变化。</dd></div>
            <div><dt>变异指标</dt><dd>log10(1 + 丰度%) 的总体标准差。组间差异以统计检验结果为准。</dd></div>
            <div><dt>检验范围</dt><dd>{data.provenance.testedFeatureCount} 个 MAG。{data.methods?.testFamily ? `${data.methods.testFamily}。` : ''}组间检验未做协变量校正。</dd></div>
          </dl>
        </section>
        <section className="mag-heatmap-methods__card">
          <h4>聚类参数</h4>
          <dl>
            <div><dt>方法</dt><dd>{clustering ? '当前采用' : '聚类启用后采用'}凝聚型层次聚类。{data.methods?.clustering || '平均连接法（average linkage）· 欧氏距离（Euclidean）'}。</dd></div>
            <div><dt>输入</dt><dd>{colorMode === 'rowZ' ? 'log10(1 + 丰度%) 后按每个 MAG 作 Z-score' : 'log10(1 + 丰度%)'}。使用所选样本和当前展示集合，保留零值。</dd></div>
            {distances.length > 0 && <div><dt>距离尺度</dt><dd>{distances.join(' · ')}</dd></div>}
          </dl>
          {clustering && <p>{style.dendrograms === false ? '聚类树已隐藏，聚类顺序保留。' : '树枝合并高度表示聚类距离。合并位置越靠近单元格，模式越相似。每个轴独立缩放距离。'}{sampleOrder === 'withinGroup' ? 'AD、NC 分别成树，两组之间没有合并分支。' : ''}</p>}
        </section>
      </div>
      {selection && <DataTableViewport ariaLabel="热图筛选与展示数量" className="mag-heatmap-methods__table">
        <thead><tr><th scope="col">未展示原因</th><th scope="col">MAG 数量</th></tr></thead>
        <tbody>
          {selection.exclusions?.map(({ reason, count }) => <tr key={reason}><th scope="row">{reason}</th><td>{count}</td></tr>)}
          <tr><th scope="row">仅因显示数量未展示</th><td>{selection.omittedCount ?? 0}</td></tr>
        </tbody>
      </DataTableViewport>}
    </ResultAction></ChartSupplement>
  </>;
}

export default function MagHeatmapWorkspace({ params, overview, onSelect, initialMagId = '', initialMagIds, onPlottedIds, onTransferApplied, rankingControlTarget }) {
  const storageKey = `admeta:mag:heatmap:${overview.provenance.dataFingerprint}`;
  const [applied, setApplied] = useState(() => readSettings(storageKey, initialMagId, initialMagIds));
  const [draft, setDraft] = useState(applied);
  useEffect(() => {
    try { sessionStorage.setItem(storageKey, JSON.stringify({ settings: applied })); } catch { /* Optional storage. */ }
  }, [storageKey, applied]);
  useEffect(() => { if (initialMagIds?.length) onTransferApplied?.(); }, [initialMagIds, onTransferApplied]);
  const [tablePage, setTablePage] = useState(1);
  const [format, setFormat] = useState('svg');
  const [size, setSize] = useState('standard');
  const [saveMessage, setSaveMessage] = useState('');
  const [zoomToolbarTarget, setZoomToolbarTarget] = useState(null);
  const preferences = useChartStylePreferences('mag-heatmap');
  const style = { ...HEATMAP_STYLE_DEFAULTS, ...preferences.values };
  if (!HEATMAP_PALETTE_OPTIONS.some(p => p.value === style.palette)) style.palette = HEATMAP_STYLE_DEFAULTS.palette;
  if (!ROW_Z_PALETTE_OPTIONS.some(p => p.value === style.divergingPalette)) style.divergingPalette = HEATMAP_STYLE_DEFAULTS.divergingPalette;
  const request = { ...params, ...applied };
  const query = useQuery({ queryKey: ['mag', 'heatmap', request], queryFn: ({ signal }) => getMagHeatmap(request, { signal }) });
  const data = query.data;
  const displayedIds = data?.magIds ?? EMPTY_MAG_IDS;
  useEffect(() => { onPlottedIds?.(displayedIds); }, [displayedIds, onPlottedIds]);
  const field = key => ({ value: draft[key], onChange: event => setDraft(current => ({ ...current, [key]: event.target.value })) });
  const apply = event => { event.preventDefault(); setApplied({ ...draft }); setTablePage(1); setSaveMessage(''); };
  const countProps = { value: draft.topN, sourceCount: data?.selectionAudit?.sourceCount ?? overview.provenance.magCount,
    matchedCount: data?.selectionAudit?.matchedCount, sampleCount: data?.samples.length ?? 0,
    pendingFilters: SELECTION_FIELDS.some(key => String(draft[key]) !== String(applied[key])), loading: query.isFetching,
    onChange: topN => setDraft(current => ({ ...current, topN })) };
  const controls = <form className="mag-heatmap-settings" onSubmit={apply}>
    <div className="mag-heatmap-settings__main">
      <label>选行方式<StyledSelect aria-label="选行方式" {...field('heatmapMode')}><option value="abundance">丰度概览</option><option value="variance">变化模式</option><option value="candidate">候选对比</option></StyledSelect></label>
      <MagHeatmapCountControl {...countProps} />
      <label className="mag-heatmap-settings__wide">颜色含义<StyledSelect aria-label="颜色含义" {...field('colorMode')}><option value="abundance">丰度 · log10(1 + %)</option><option value="rowZ">按 MAG 标准化 · Z-score</option></StyledSelect></label>
      <label className="mag-heatmap-settings__wide">样本排列<StyledSelect aria-label="样本排列" {...field('sampleOrder')}><option value="group">AD/NC · 批次 · ID</option><option value="withinGroup">各组内部聚类</option><option value="cluster">全部样本聚类</option></StyledSelect></label>
      <label>MAG 排列<StyledSelect aria-label="MAG 排列" {...field('rowOrder')}><option value="rank">保留选行排序</option><option value="cluster">MAG 聚类</option></StyledSelect></label>
      <label>MAG ID / 分类搜索<MagSearchInput revision={params.revision} label="MAG ID / 分类搜索" value={draft.heatmapQuery}
        onChange={value => setDraft(current => ({ ...current, heatmapQuery: value }))} placeholder="输入 ID 或分类名称" /></label>
    </div>
    {draft.heatmapMode === 'candidate' && <div className="mag-heatmap-settings__candidate">
      <label>候选来源<StyledSelect aria-label="候选来源" {...field('candidateKind')}><option value="statistics">q 值 / 效应量条件</option><option value="manual">手动 MAG 清单</option></StyledSelect></label>
      {draft.candidateKind === 'manual' ? <div className="mag-heatmap-settings__ids"><MagCandidateInput revision={params.revision} value={draft.heatmapIds} onChange={value => setDraft(current => ({ ...current, heatmapIds: value }))} />
        <label>完整 MAG ID 清单<textarea aria-label="完整 MAG ID 清单" {...field('heatmapIds')} rows={3} placeholder="每行一个完整 MAG ID，也可用逗号分隔" /></label></div>
        : <><label>BH-FDR q ≤<input type="number" min="0" max="1" step="any" required {...field('maxQ')} /></label>
          <label>|秩效应量| ≥<input type="number" min="0" max="1" step="any" required {...field('minEffect')} /></label></>}
    </div>}
    <details><summary>高级 MAG 筛选</summary><div className="mag-heatmap-settings__advanced">
      <label>平均丰度至少（%）<input type="number" min="0" max="100" step="any" required {...field('minMean')} /></label>
      <label>样本丰度阈值（%）<input type="number" min="0" max="100" step="any" required {...field('sampleThreshold')} /></label>
      <label>超过阈值的样本至少（%）<input type="number" min="0" max="100" step="any" required {...field('minSamplePercent')} /></label>
      <label>完整度至少（%）<input type="number" min="0" max="100" step="any" placeholder="不限制" disabled={!overview.capabilities?.quality} {...field('minCompleteness')} /></label>
      <label>污染率至多（%）<input type="number" min="0" max="100" step="any" placeholder="不限制" disabled={!overview.capabilities?.quality} {...field('maxContamination')} /></label>
    </div><p className="mag-muted">丰度严格大于阈值才计入比例；该条件不定义生物学检出。质量条件只选择上游已筛选的代表 MAG 子集。</p></details>
    <div className="mag-heatmap-settings__footer"><div><button className="analysis-button analysis-button--primary" type="submit">应用设置</button>
      <button className="analysis-button" type="button" onClick={() => { setDraft({ ...DEFAULT_HEATMAP_SETTINGS }); setApplied({ ...DEFAULT_HEATMAP_SETTINGS }); setTablePage(1); }}>恢复默认</button></div>
      <button className="analysis-button" type="button" onClick={() => { try { localStorage.setItem(storageKey, JSON.stringify({ settings: applied })); setSaveMessage('已保存当前已应用配置'); } catch { setSaveMessage('浏览器暂不支持保存配置'); } }}>保存配置</button>
      <span role="status">{saveMessage || (JSON.stringify(draft) !== JSON.stringify(applied) ? '设置待应用，图表仍为上次结果' : '设置已应用')}</span></div>
  </form>;
  const empty = Boolean(data && (!data.samples.length || !data.magIds.length));
  const csvBody = magHeatmapRequest(request).options.body;
  const csvParams = csvBody ? { ...request, heatmapIds: undefined } : request;
  const summary = data?.selectionAudit;
  const features = data?.features;
  const trees = heatmapTrees(data ?? {});
  const hasTrees = trees.top.length > 0 || trees.left.length > 0;
  const { sampleOrder, rowOrder } = { ...applied, ...data?.settings };
  const treeHint = sampleOrder === 'group' && rowOrder === 'rank'
    ? '当前排列未聚类。在「样本排列」或「MAG 排列」中选择聚类后，点击「应用设置」。'
    : '当前展示集合没有可绘制的聚类分支。';
  // Changing a graphical preference must not reconcile thousands of unchanged
  // table cells during the transpose animation's first frame.
  const tableBody = useMemo(() => <tbody>{(features || []).slice((tablePage - 1) * 300, tablePage * 300).map(r => <tr key={r.magId}>
    <td><button className="analysis-text-button" onClick={() => onSelect(r.magId)}>{r.magId}</button></td><td>{r.taxonomyName || '未解析'}</td>
    {['meanPercent', 'adMeanPercent', 'ncMeanPercent', 'rankBiserial', 'qValue', 'completenessPercent', 'contaminationPercent'].map(k => <td key={k}>{fmt(r[k])}</td>)}
  </tr>)}</tbody>, [features, tablePage, onSelect]);
  const toolbar = <ChartStyleToolbar fields={STYLE_FIELDS.map(field => {
    if (field.key === 'dendrograms' && !hasTrees) return { ...field, disabled: true, description: data ? treeHint : '正在读取聚类结果' };
    if (field.key === 'palette' && applied.colorMode === 'rowZ') {
      return { ...field, key: 'divergingPalette', options: ROW_Z_PALETTE_OPTIONS, description: '发散色系 · 左侧负值，中心零，右侧正值' };
    }
    return field;
  })} values={{ ...style, dendrograms: hasTrees && style.dendrograms }}
    onChange={preferences.update} onReset={preferences.reset} label="热图样式" />;
  const chartLoading = <ProjectionLoadingState message="正在筛选 MAG 并生成热图…" />;
  return <ChartFrame title="样本丰度热图" subtitle="根据研究目的选取 MAG，查看丰度大小或样本间变化；每个单元格对应一个样本中的一个 MAG。"
    layout="document" controls={controls}
    error={query.error?.message} onRetry={query.refetch}>
      {rankingControlTarget && createPortal(<MagHeatmapCountControl {...countProps} ariaLabel="对象面板热图显示 MAG 数" />, rankingControlTarget)}
      <CollapsibleResultSection primary title="MAG 样本丰度热图" storageKey="admeta:mag:heatmap:fold" actions={<WorkspaceSlot name="style">{toolbar}</WorkspaceSlot>}
        renderChartActions={actions => <MagChartExportMenu actions={actions} format={format} size={size} onFormatChange={setFormat} onSizeChange={setSize}
          pngLabel="PNG（2× 高清）" note="完整矩阵自适应所选画布，标签按空间疏排，树枝与字号保持可读；不含导航面板。SVG 可无损放大查看全部单元格。" />}>
        <ChartContextBar summary={data ? <>
          <strong>{summary?.sourceCount ?? data.provenance.magCount} 个代表 MAG → 匹配 {summary?.matchedCount ?? data.magIds.length} 个 → 展示集合 {data.magIds.length} 个</strong>
          <span>{data.samples.length} 个样本 · AD {data.provenance.groupCounts.AD} / NC {data.provenance.groupCounts.NC}</span>
          {!empty && !hasTrees && <span>{treeHint}</span>}
          {initialMagId && <span title={initialMagId}>{data.magIds.includes(initialMagId) ? '清单中的 MAG 已绘制'
            : `当前未绘制：${summary?.requestedMagResults?.find(row => row.magId === initialMagId)?.reason || '请核对当前样本范围、筛选条件和显示上限'}`}</span>}
          {data.warnings?.length > 0 && <span>{data.warnings[0]}</span>}
          {data.warnings?.length > 1 && <span>另有 {data.warnings.length - 1} 条绘图提示</span>}
        </> : <><strong>{overview.provenance.magCount} 个代表 MAG</strong><span>正在读取热图展示集合</span></>} label="绘图提示">
          {initialMagId && <p>手动热图清单已加入 {initialMagId}。</p>}
          {data?.warnings?.slice(1).map(w => <p key={w}>{w}</p>)}
          <p>灰色单元格表示缺失。零丰度以当前连续色板标记。</p>
        </ChartContextBar>
        <div className="mag-heatmap-navigation" ref={setZoomToolbarTarget} />
        {!data ? chartLoading : <>
        {!empty ? <Suspense fallback={chartLoading}><MagChart view="heatmap" data={data} format={format} size={size} onSelect={onSelect} heatmapStyle={style} toolbarTarget={zoomToolbarTarget} /></Suspense>
          : <p className="mag-heatmap-empty" role="status">{data.samples.length ? '没有符合当前条件的 MAG。请调整筛选条件；不会自动补入其他 MAG。' : '当前样本范围为空，请调整样本筛选。'}</p>}
        <div className="mag-heatmap-footer">
          {style.annotations && <div className="mag-heatmap-legend"><span><i style={{ background: '#ef4c3e' }} />AD</span><span><i style={{ background: '#2acb70' }} />NC</span><span>批次：1 棕 · 2 紫 · 3 绿 · 4 蓝 · 5 灰</span>{style.demographics && <span>年龄：浅至深由低到高 · 性别：F 紫 / M 青</span>}</div>}
          <HeatmapMethods data={data} applied={applied} style={style} />
        </div>
        </>}
      </CollapsibleResultSection>
    {data &&
      <ChartTableAction title="热图 MAG 数据列表"
        actions={<><MagResultDownload kind="heatmap" params={csvParams} body={csvBody}>展示集合原始矩阵</MagResultDownload>
          <a className="analysis-button" href={magDownloadUrl('matrix', params)} download>所选样本 × 全部 MAG</a>
          <button type="button" className="analysis-button" onClick={() => downloadJson({ provenance: data.provenance, settings: data.settings,
            methods: data.methods, selectionAudit: summary, magIds: data.magIds, sampleIds: data.samples.map(s => s.sampleId),
            warnings: data.warnings, projectionFingerprint: data.projectionFingerprint, style,
            colorPalette: heatmapColors(style, applied.colorMode === 'rowZ'),
            dendrograms: data.dendrograms, renderingVersion: 'mag-heatmap-v5', chartNavigation: { mode: 'continuous', initialView: 'fit', minimap: true, xAxis: style.transposed ? 'MAG' : 'sample', yAxis: style.transposed ? 'sample' : 'MAG' }, imageExport: { format, size, scope: 'entire displayed MAG collection' } }, `ADMeta-heatmap-${data.projectionFingerprint?.slice(0, 12) || 'config'}.json`)}>下载配置与溯源</button></>}>
        <DataTableViewport ariaLabel="热图 MAG 数据列表，可横向滚动" pageKey={tablePage}
          description="列表对应热图展示集合；列表换页不改变热图视野、样本顺序或 q 值。"
          pagination={features?.length > 300 ? <PaginationControls page={tablePage} pageCount={Math.ceil(features.length / 300)} onPageChange={setTablePage} ariaLabel="热图 MAG 列表分页" /> : null}>
          <thead><tr>{['MAG ID（查看分布）', 'GTDB 分类', '平均丰度 %', 'AD 均值 %', 'NC 均值 %', '秩效应量', 'BH-FDR q', '完整度 %', '污染率 %'].map(s => <th key={s}>{s}</th>)}</tr></thead>
          {tableBody}
        </DataTableViewport>
      </ChartTableAction>
    }
  </ChartFrame>;
}
