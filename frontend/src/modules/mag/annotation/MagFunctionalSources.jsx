import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getMagFunctions, getMagRecords, getMagSources, magSourceDownloadUrl, magFunctionDownloadUrl } from '../api/mag';
import CollapsibleResultSection from '../../../shared/charts/frame/CollapsibleResultSection';
import ChartTableAction from '../../../shared/charts/frame/ChartTableAction';
import ChartContextBar from '../../../shared/charts/frame/ChartContextBar';
import DataTableViewport from '../../../shared/data-display/DataTableViewport';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import LoadingState from '../../../shared/ui/feedback/LoadingState';
import ProjectionLoadingState from '../../../analysis/session/projections/ProjectionLoadingState';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import MagFunctionalChart from './MagFunctionalChart';
import { functionBarOption, functionMatrixOption, geneTrackOption } from './magFunctionOptions';
import CountControl from '../charts/MagCountControl';

const fmt = n => n == null ? '—' : Number(n).toLocaleString('en-US', { maximumSignificantDigits: 4 });

export default function MagFunctionalSources({ module, revision, overview, selection, initialMagId, onDetail }) {
  const [recordsOpen, setRecordsOpen] = useState(false);
  const arg = module === 'arg';
  const storageKey = `admeta:mag:functional-source:${revision}:${module}`;
  const [saved] = useState(() => { try { return JSON.parse(sessionStorage.getItem(storageKey) || 'null') || {}; } catch { return {}; } });
  const [category, setCategory] = useState(saved.category || 'known_hmm_hit'), [mag, setMag] = useState(saved.initialMagId === initialMagId ? saved.mag || '' : initialMagId || '');
  const [draftMag, setDraftMag] = useState(mag), [query, setQuery] = useState(saved.query || ''), [draftQuery, setDraftQuery] = useState(saved.query || '');
  const [page, setPage] = useState(saved.page || 1), [localMagLimit, setMagLimit] = useState(saved.magLimit || 40), [localFeatureLimit, setFeatureLimit] = useState(saved.featureLimit || 30);
  const magLimit = selection?.magLimit ?? localMagLimit, featureLimit = selection?.featureLimit ?? localFeatureLimit;
  const [selected, setSelected] = useState(null), [plot, setPlot] = useState(saved.plot || 'matrix');
  useEffect(() => { try { sessionStorage.setItem(storageKey, JSON.stringify({ category, mag, query, page, magLimit, featureLimit, plot, initialMagId })); } catch { /* Optional state. */ } }, [storageKey, category, mag, query, page, magLimit, featureLimit, plot, initialMagId]);
  const matrixParams = { ...selection, revision, category, magLimit, featureLimit };
  const matrix = useQuery({ queryKey: ['mag', 'functional-source-matrix', module, matrixParams],
    queryFn: ({ signal }) => getMagFunctions(`sources/${module}/matrix`, matrixParams, { signal }) });
  const metric = arg ? category === 'known_hmm_hit' ? 'knownHits' : category === 'novel095' ? 'novel095' : 'novel075' : 'regionCount';
  const ranking = useQuery({ queryKey: ['mag', 'functional-source-ranking', revision, module, metric], enabled: plot === 'ranking',
    queryFn: ({ signal }) => getMagRecords(module, { revision, kind: arg ? 'arg_summary' : 'bgc_status', rankBy: metric, limit: 1000 }, { signal }) });
  const selectedIds = new Set(matrix.data?.mags.map(r => r.magId) || []);
  const rankingData = ranking.data && matrix.data ? { ...ranking.data, items: ranking.data.items.filter(r => selectedIds.has(r.magId)) } : null;
  const params = { revision, magId: mag, query, category: arg ? category : '', limit: 25, offset: (page - 1) * 25 };
  const details = useQuery({ queryKey: ['mag', 'functional-source-details', module, params],
    queryFn: ({ signal }) => getMagFunctions(`sources/${module}/details`, params, { signal }) });
  const tracks = useQuery({ queryKey: ['mag', 'functional-bgc-track', revision, mag], enabled: !arg && Boolean(mag),
    queryFn: ({ signal }) => getMagFunctions('sources/bgc/details', { revision, magId: mag, limit: 2000 }, { signal }) });
  const sources = useQuery({ queryKey: ['mag', 'sources', revision], enabled: Boolean(selected) && !arg,
    queryFn: ({ signal }) => getMagSources(revision, { signal }), staleTime: Infinity });
  const files = sources.data?.modules?.bgc?.files || [];
  const sourceIndex = selected ? files.findIndex(r => r.file.includes(`/${selected.magId}/`) && r.file.endsWith(`/${selected.sourceName}`)) : -1;
  const report = overview.provenance.modules[module] || {};
  const buildRanking = (data, style) => functionBarOption(data.items, style, metric, arg ? '蛋白命中 / 候选数' : '唯一 BGC 区域数');
  const buildRegions = (data, style) => geneTrackOption(data.items, style, true);
  const pick = row => { if (row?.magId) { setMag(row.magId); setDraftMag(row.magId); setPage(1); setSelected(null); } };
  const chartControls = <div className="mag-inline-controls">
      {arg && <label>证据类型<StyledSelect value={category} onChange={e => { setCategory(e.target.value); setPage(1); setSelected(null); }}><option value="known_hmm_hit">ARG HMM 命中</option><option value="novel_candidate">新候选 passed_0.75</option><option value="novel095">新候选 passed_0.95</option></StyledSelect></label>}
      <label>图形<StyledSelect value={plot} onChange={e => setPlot(e.target.value)}><option value="matrix">MAG × 类型矩阵</option><option value="ranking">MAG 数量排名</option></StyledSelect></label>
      {!selection && <><CountControl value={magLimit} max={matrix.data?.selection?.matchedMags ?? overview.provenance.magCount}
        capacity={Math.min(1000, Math.floor(100_000 / featureLimit))} onChange={setMagLimit} />
        <CountControl value={featureLimit} max={matrix.data?.selection?.matchedFeatures ?? 100}
          capacity={Math.min(100, Math.floor(100_000 / magLimit))} noun="功能" onChange={setFeatureLimit} /></>}
  </div>;
  const chartError = matrix.error || (plot === 'ranking' && ranking.error);
  const chartLoading = <ProjectionLoadingState message="正在读取功能注释图表…" />;
  return <>
    <CollapsibleResultSection title={arg ? 'ARG 功能证据' : 'BGC 合成潜力'} summary={plot === 'matrix' ? '完整目录的展示集合' : '按唯一对象计数排名'}
      storageKey={`admeta:mag:${module}:${plot}:fold`} controls={chartControls} className="mag-catalog-chart-section">
      <ChartContextBar summary={arg ? <><span>HMM 命中 {fmt(report.knownHits)}</span><span>新候选 0.75 / 0.95：{fmt(report.novel075)} / {fmt(report.novel095)}</span></>
        : <><span>唯一 BGC 区域 {fmt(report.regionCount)}</span><span>未完整提供的 MAG {fmt(report.incompleteMags)}</span></>}>
        <p>{arg ? 'HMM 命中与模型候选分别展示。0.95 候选属于 0.75 候选的子集，passed 状态沿用来源。'
          : '一个 BGC 区域可有多个产品标签，区域总数按唯一对象计数。成功零命中与结果不完整分别标记。'}</p>
        <p>图中指标为编码潜力。表达、表型和产物量各需独立证据。</p>
      </ChartContextBar>
      {chartError ? <ErrorState message={chartError.message} onRetry={() => { matrix.refetch(); if (plot === 'ranking') ranking.refetch(); }} />
        : plot === 'matrix' ? matrix.data ? <MagFunctionalChart kind={`${module}-matrix`} data={matrix.data} buildOption={functionMatrixOption} camera onSelect={pick} /> : chartLoading
          : rankingData ? <MagFunctionalChart kind={`${module}-ranking`} data={rankingData} buildOption={buildRanking} onSelect={pick} /> : chartLoading}
    </CollapsibleResultSection>
    <form className="analysis-filter-form" onSubmit={e => { e.preventDefault(); setMag(draftMag.trim()); setQuery(draftQuery.trim()); setPage(1); setSelected(null); }}>
      <label>MAG ID<input value={draftMag} onChange={e => setDraftMag(e.target.value)} placeholder="完整 MAG ID，留空为全部" /></label><label>命中 / 产品检索<input value={draftQuery} onChange={e => setDraftQuery(e.target.value)} /></label>
      <button className="analysis-button analysis-button--primary" type="submit">查看明细</button><button className="analysis-button" type="button" onClick={() => { setMag(''); setDraftMag(''); setQuery(''); setDraftQuery(''); setPage(1); }}>全部结果</button>
      {mag && <button className="analysis-button" type="button" onClick={() => onDetail(mag, { tab: 'function' })}>MAG 研究证据</button>}
    </form>
    <ChartTableAction open={recordsOpen} onOpenChange={setRecordsOpen} title={arg ? 'ARG 蛋白记录' : 'BGC 区域记录'} summary={`${details.data?.total ?? '…'} 条`}
      actions={<a className="analysis-button" href={magFunctionDownloadUrl(module, { revision, magId: mag, query, category: arg ? category : '' })}>完整匹配 CSV</a>}>
      {details.error ? <ErrorState message={details.error.message} onRetry={details.refetch} /> : details.isPending ? <LoadingState /> : <DataTableViewport ariaLabel={`${module} 完整记录`} pagination={<PaginationControls page={page} pageCount={Math.ceil(details.data.total / 25)} onPageChange={setPage} ariaLabel={`${module} 分页`} />}>
        <thead><tr>{(arg ? ['MAG', '蛋白', '类别', '命中名称', '模型分数'] : ['MAG', 'Contig / 区域', 'Product', '原坐标', '区域 CDS']).map(name => <th key={name}>{name}</th>)}</tr></thead>
        <tbody>{details.data.items.map(r => <tr key={r.id}><td><button className="mag-functional-link" type="button" onClick={() => { setRecordsOpen(false); pick(r); }}>{r.magId}</button></td>
          {arg ? <><td><button className="mag-functional-link" type="button" onClick={() => { setRecordsOpen(false); setSelected(r); }}>{r.proteinId}</button></td><td>{r.category === 'known_hmm_hit' ? 'HMM 命中' : '模型候选'}</td><td>{r.queryName}</td><td>{fmt(r.modelScore)}</td></>
            : <><td><button className="mag-functional-link" type="button" onClick={() => { setRecordsOpen(false); pick(r); setSelected(r); }}>{r.contigId} / {r.regionNumber}</button></td><td>{r.products.join(', ')}</td><td>{r.start}–{r.end}</td><td>{r.geneCount}</td></>}</tr>)}</tbody>
      </DataTableViewport>}
    </ChartTableAction>
    {!arg && mag && <CollapsibleResultSection title="BGC 区域轨道" summary={mag} storageKey="admeta:mag:bgc-track:fold">
      {tracks.error ? <ErrorState message={tracks.error.message} onRetry={tracks.refetch} /> : tracks.data && <>
        <ChartContextBar summary={<span>绘制 {tracks.data.items.length} / {tracks.data.total} 个区域</span>} label="坐标口径">
          <p>坐标沿用原 contig 的 0 起点半开区间。DRAM 基因证据使用独立轨道。</p>
        </ChartContextBar>
        <MagFunctionalChart kind="bgc-track" data={tracks.data} buildOption={buildRegions} onSelect={setSelected} /></>}
    </CollapsibleResultSection>}
    {selected && <section className="mag-functional-gene-fields"><h4>{arg ? selected.proteinId : `${selected.contigId} / region ${selected.regionNumber}`}</h4>
      <dl className="mag-detail-facts">{Object.entries(selected).filter(([k]) => !['genes', 'passes'].includes(k)).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{Array.isArray(v) ? v.join(', ') : String(v)}</dd></div>)}</dl>
      {arg && <dl className="mag-detail-facts">{Object.entries(selected.passes).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v ? 'True' : 'False'}</dd></div>)}</dl>}
      {!arg && <><p>{selected.contigEdge ? '区域接触 contig 边缘。' : '来源未标记接触 contig 边缘。'}区域内基因坐标沿用 regionLocation。</p>
        {sourceIndex >= 0 && <a className="analysis-button" href={magSourceDownloadUrl('bgc', sourceIndex, revision)}>下载原始区域 GenBank</a>}
        <DataTableViewport ariaLabel="BGC 区域基因"><thead><tr><th>Locus tag</th><th>原区域位置</th></tr></thead><tbody>{selected.genes.map((r, i) => <tr key={`${r.locusTag}:${i}`}><td>{r.locusTag || '未提供'}</td><td>{r.regionLocation}</td></tr>)}</tbody></DataTableViewport></>}
    </section>}
  </>;
}
