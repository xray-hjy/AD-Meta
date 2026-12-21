import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getMagFunctions, getMagRecords } from '../api/mag';
import ChartFrame from '../../../shared/charts/frame/ChartFrame';
import ChartContextBar from '../../../shared/charts/frame/ChartContextBar';
import CollapsibleResultSection from '../../../shared/charts/frame/CollapsibleResultSection';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import ProjectionLoadingState from '../../../analysis/session/projections/ProjectionLoadingState';
import MagFunctionalChart from '../annotation/MagFunctionalChart';
import MagPhylogenyTracks from './MagPhylogenyTracks';
import { collapsiblePhylogenyHeight } from '../annotation/magFunctionalGeometry';
import '../annotation/mag-functional.css';

function collapsibleTreeOption(source, style) {
  return { tooltip: { trigger: 'item', show: style.hover !== false, renderMode: 'richText', formatter: p => `${p.data.name || '内部节点'}\n原始分支长度：${p.data.branchLength ?? '未提供'}` }, animation: false,
    series: [{ type: 'tree', data: [source.tree], top: 20, left: '8%', right: '30%', bottom: 30, roam: true, initialTreeDepth: 3,
      expandAndCollapse: true, symbolSize: 5, label: { show: style.labels !== false, fontSize: Number(style.fontSize), position: 'left' }, leaves: { label: { show: style.labels !== false, position: 'right' } } }] };
}

export default function MagPhylogenyWorkspace({ overview, onDetail }) {
  const revision = overview.provenance.dataFingerprint;
  const [treeId, setTreeId] = useState(''), [mode, setMode] = useState('topology'), [view, setView] = useState(overview.capabilities.metabolism ? 'tracks' : 'tree');
  const [draftFeatures, setDraftFeatures] = useState(''), [features, setFeatures] = useState('');
  const [draftQuery, setDraftQuery] = useState(''), [query, setQuery] = useState('');
  const trees = useQuery({ queryKey: ['mag', 'phylogeny', revision], queryFn: ({ signal }) => getMagRecords('phylogeny', { revision, kind: 'trees', limit: 10 }, { signal }) });
  const available = trees.data?.items;
  const current = available?.find(r => r.id === treeId) || available?.find(r => r.id === 'bacteria') || available?.[0];
  const request = { revision, namespace: 'kofam_ko', valueKind: 'count', featureIds: features, query, magIds: current?.leafIds.join(',') || '', magLimit: 1000, featureLimit: 8 };
  const matrix = useQuery({ queryKey: ['mag', 'phylogeny-tracks', request], enabled: view === 'tracks' && Boolean(current) && Boolean(overview.capabilities.metabolism),
    queryFn: ({ signal }) => getMagFunctions('matrix', request, { signal }) });
  const data = useMemo(() => current ? { ...current, matrix: matrix.data, projectionFingerprint: matrix.data?.projectionFingerprint || revision } : null, [current, matrix.data, revision]);
  const selectEvidence = r => {
    const id = r?.magId || (current.leafIds.includes(r?.name) ? r.name : '');
    if (id) onDetail?.(id, { tab: r.featureId ? 'function' : r.role === 'quality' ? 'quality' : 'taxonomy', featureId: r.featureId, namespace: 'kofam_ko' });
  };
  const pending = trees.isPending || (current && view === 'tracks' && matrix.isPending);
  const activeError = trees.error || (view === 'tracks' && matrix.error);
  return <ChartFrame title="MAG 系统发育树" subtitle="IQ-TREE 原始树与同一发布的功能注释对照。" layout="document"
    controls={<form className="analysis-filter-form" aria-label="树图视图与功能轨道" onSubmit={e => { e.preventDefault(); setFeatures(draftFeatures); setQuery(draftQuery); }}>
        <label>树文件<StyledSelect value={current?.id || ''} disabled={!current} onChange={e => setTreeId(e.target.value)}>
          {!current && <option value="">{trees.isPending ? '正在读取树文件' : '暂无树文件'}</option>}
          {available?.map(r => <option key={r.id} value={r.id}>{r.id} · {r.leafIds.length} MAG</option>)}
        </StyledSelect></label>
        <label>视图<StyledSelect value={view} onChange={e => setView(e.target.value)}><option value="tree">可折叠拓扑树</option>{overview.capabilities.metabolism && <option value="tracks">树与功能轨道</option>}</StyledSelect></label>
        {view === 'tracks' && <><label>分支排布<StyledSelect value={mode} onChange={e => setMode(e.target.value)}><option value="topology">拓扑层级</option><option value="length">累计原始分支长度</option></StyledSelect></label>
          <label>功能检索<input value={draftQuery} onChange={e => setDraftQuery(e.target.value)} placeholder="KO / 描述" /></label><label>固定 KO<input value={draftFeatures} onChange={e => setDraftFeatures(e.target.value)} placeholder="逗号分隔，最多展示 8 项" /></label><button className="analysis-button analysis-button--primary" type="submit">应用功能</button></>}
      </form>}>
    <CollapsibleResultSection title="系统发育与研究证据" summary={current && `${current.leafIds.length} 个叶节点`} storageKey="admeta:mag:phylogeny-tracks:fold">
      {activeError ? <ErrorState message={activeError.message} onRetry={trees.error ? trees.refetch : matrix.refetch} />
        : pending ? <ProjectionLoadingState message={trees.isPending ? '正在读取系统发育树…' : '正在读取树图功能轨道…'} />
        : current && (view === 'tracks' ? <MagPhylogenyTracks key={current.id} data={data} mode={mode} onSelect={selectEvidence} />
          : <><ChartContextBar summary={<span>拓扑树 · 水平距离表示层级</span>} label="树图读法">
            <p>点击内部节点展开分支，点击 MAG 叶节点查看证据。拖动可平移，按住 Alt（Mac 上的 Option）滚动可缩放树图。</p>
          </ChartContextBar>
          <MagFunctionalChart kind="phylogeny-tree" data={data} buildOption={collapsibleTreeOption} height={collapsiblePhylogenyHeight(current.leafIds.length)}
            label="MAG 可折叠拓扑树" onSelect={selectEvidence} /></>)}
    </CollapsibleResultSection>
  </ChartFrame>;
}
