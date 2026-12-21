import { lazy, Suspense, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import ChartViewport from '../../../shared/charts/viewport/ChartViewport';
import { fetchJson } from '../../../shared/api/client';
import LoadingState from '../../../shared/ui/feedback/LoadingState';
import ErrorState from '../../../shared/ui/feedback/ErrorState';
import { useColorVision } from '../../../shared/accessibility/ColorVisionContext';
import WgsObjectPicker from './WgsObjectPicker';
import { getWgsCatalog } from './wgsCatalog';
import './wgs-reference.css';

const CartesianEChart = lazy(() => import('../../../shared/charts/echarts/CartesianEChart'));
const names = { preclinical_AD: '临床前 AD', biomarker_negative_CN: '生物标志物阴性认知正常组（CN）' };

function Distribution({ data }) {
  const { colorBlindFriendly } = useColorVision();
  const option = useMemo(() => ({
    animation: false, grid: { left: 65, right: 22, top: 30, bottom: 60 },
    tooltip: { trigger: 'item', formatter: item => `${names[item.seriesName]}<br/>相对丰度 ${Number(item.value[1]).toPrecision(4)}%` },
    xAxis: { type: 'category', data: data.groups.map(g => g.group === 'preclinical_AD' ? '临床前 AD' : '认知正常组（CN）'), axisLabel: { interval: 0 } },
    yAxis: { type: 'value', name: '相对丰度（%）', min: 0 },
    series: data.groups.map((group, index) => ({ type: 'scatter', name: group.group, symbolSize: 5,
      itemStyle: { color: (colorBlindFriendly ? ['#d55e00', '#0072b2'] : ['#ee8f40', '#3986c4'])[index], opacity: .65 },
      data: group.points.map(point => [index, point.value]) })),
  }), [data, colorBlindFriendly]);
  return <><ChartViewport variant="natural" minWidth={340} minHeight={320} ariaLabel="WGS 分布图，可横向滚动"><Suspense fallback={<LoadingState message="正在加载 WGS 相对丰度分布图…" />}><CartesianEChart option={option} notMerge showDataTable={false} ariaLabel={`${data.feature.name} 临床前阶段 WGS 相对丰度分布`} style={{ height: 320 }} /></Suspense></ChartViewport>
    <div className="gmrepo-table-scroll"><table><thead><tr><th scope="col">原研究分组</th><th scope="col">参与人数</th><th scope="col">检出人数</th><th scope="col">中位相对丰度</th></tr></thead><tbody>{data.groups.map(group => <tr key={group.group}><th scope="row">{names[group.group]}</th><td>{group.count}</td><td>{group.detected}</td><td>{group.median.toLocaleString('zh-CN', { maximumSignificantDigits: 4 })}%</td></tr>)}</tbody></table></div>
    <p className="gmrepo-note">每个点代表一名参与者，相同丰度的点会重叠。中位数包含零值。</p></>;
}

export function FrozenWgsReference({ record }) {
  if (!record?.catalog) return null;
  return <section className="gmrepo-panel reference-wgs" aria-label="当前对象的 WGS 阶段参考"><div className="gmrepo-panel-heading"><h2>WGS · 临床前阶段参考</h2><p>{record.catalog.projectId} · 原研究公开数据</p></div>
    {record.distribution ? <><h3>{record.distribution.feature.name} · {record.distribution.feature.level === 'genus' ? '属级参考' : '原研究物种'}</h3>
      <p>按原研究的 MetaPhlAn 3 属名匹配，图表采用原研究分组。</p><Distribution data={record.distribution} /></> : <p>本研究的分类目录暂无唯一对应菌属。</p>}
    <a href={record.catalog.sourceUrl} target="_blank" rel="noreferrer">作者公开数据 ↗</a> · <a href={record.catalog.studyUrl} target="_blank" rel="noreferrer">原论文 ↗</a></section>;
}

function StudyOverview({ data }) {
  return <section className="gmrepo-panel wgs-study" aria-labelledby="wgs-study-title">
    <div className="wgs-study-heading">
      <div>
        <h2 id="wgs-study-title">临床前 AD 肠道菌群研究</h2>
        <p>{data.projectId} · 原研究公开数据 · 全宏基因组测序（WGS）· MetaPhlAn 3</p>
      </div>
      <div className="wgs-source-links">
        <a href={data.studyUrl} target="_blank" rel="noreferrer">原论文 ↗</a>
        <a href={data.sourceUrl} target="_blank" rel="noreferrer">作者公开数据 ↗</a>
      </div>
    </div>
    <dl className="wgs-study-counts">
      <div><dt>参与人数</dt><dd>{data.sampleCount}</dd></div>
      <div><dt>{names.preclinical_AD}</dt><dd>{data.groupCounts.preclinical_AD}</dd></div>
      <div><dt>{names.biomarker_negative_CN}</dt><dd>{data.groupCounts.biomarker_negative_CN}</dd></div>
    </dl>
  </section>;
}

function StudyMethods({ data }) {
  return <details className="wgs-methods">
    <summary>数据来源与方法</summary>
    <p>{data.title}</p>
    <ul>
      <li>分类目录保留作者发布的属和物种路径。候选按名称检索，覆盖原表中的全部属和物种。</li>
      <li>分母为具有分组信息的 {data.sampleCount} 名参与者。另有 {data.excludedProfileOnlyCount} 份丰度记录缺少对应的纳入信息。</li>
      <li>本页展示研究内的丰度分布和描述统计。跨研究参与者重叠情况尚待核实。</li>
    </ul>
    <dl>
      <div><dt>分类版本</dt><dd>{data.processingVersion}</dd></div>
      <div><dt>数据指纹</dt><dd><code>{data.fingerprint}</code></dd></div>
      {data.access?.declaredLicense && <div><dt>来源许可登记</dt><dd>{data.access.declaredLicense}</dd></div>}
    </dl>
  </details>;
}

export default function WgsReferencePanel() {
  const [params, setParams] = useSearchParams();
  const query = params.get('wgsQuery') || '';
  const level = params.get('wgsLevel') === 'species' ? 'species' : 'genus';
  const feature = params.get('wgsFeature') || '';
  const requestedPage = Number(params.get('wgsPage') || 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const catalog = useQuery({ queryKey: ['gmrepo', 'wgs-complete-catalog'], queryFn: getWgsCatalog });
  const revision = catalog.data?.fingerprint;
  const dist = useQuery({ queryKey: ['gmrepo', 'wgs-distribution', revision, feature], enabled: !!revision && !!feature, retry: false,
    queryFn: ({ signal }) => fetchJson(`/api/references/gmrepo/wgs-distribution?${new URLSearchParams({ feature, revision })}`, { signal }) });
  const update = changes => setParams(current => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, String(value));
      else next.delete(key);
    }
    return next;
  }, { replace: true, preventScrollReset: true });
  const data = catalog.data;
  const selectedName = dist.data?.feature.name || data?.items.find(item => item.featureId === feature)?.name;
  if (catalog.isPending) return <LoadingState message="正在读取 WGS 参考目录…" />;

  return <div className="wgs-workspace">
    {data && <StudyOverview data={data} />}
    <div className="wgs-browser">
      <WgsObjectPicker catalog={catalog} level={level} initialQuery={query} page={page}
        selectedId={feature} selectedName={selectedName} onChange={update} />
      <section className="gmrepo-panel wgs-result" aria-labelledby="wgs-result-title">
        <h3 id="wgs-result-title">相对丰度分布</h3>
        {!feature ? <div className="wgs-empty"><p>选择属或物种后查看两组的丰度分布。</p></div> : !revision || dist.isPending
          ? catalog.error ? null : <LoadingState message="正在读取丰度分布…" />
          : dist.error ? <ErrorState message={dist.error.message} onRetry={dist.refetch} /> : dist.data && <>
            <p className="wgs-feature-name">{dist.data.feature.name}</p>
            <Distribution data={dist.data} />
          </>}
      </section>
    </div>
    {data && <StudyMethods data={data} />}
  </div>;
}
