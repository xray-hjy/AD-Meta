import { useMemo, useState } from 'react';
import ChartDataDownloads from '../../shared/charts/export/ChartDataDownloads';
import ChartContextBar from '../../shared/charts/frame/ChartContextBar';
import ChartFrame from '../../shared/charts/frame/ChartFrame';
import CollapsibleResultSection from '../../shared/charts/frame/CollapsibleResultSection';
import ClientDataTable from '../../shared/data-display/ClientDataTable';
import { downloadBlob } from '../../shared/lib/download';
import LoadingState from '../../shared/ui/feedback/LoadingState';
import SegmentedControl from '../../shared/ui/selection/SegmentedControl';
import { associationPairKey as pairKey, downloadJointCsv, formatAssociationProbability as formatProbability, formatCorrelation, passesAssociationTest as passes } from './jointAssociationModel';
import useJointAssociationTests from './useJointAssociationTests';
import './joint-association.css';

const count = value => value.toLocaleString('zh-CN');

function AssociationTestResults({ data, context, onPairOpen, onPlotOpen }) {
  const [filter, setFilter] = useState('primary');
  const [search, setSearch] = useState('');
  const { rows, fdrThreshold, sensitivity } = data;
  const species = useMemo(() => new Map(data.species.map(item => [item.id, item.name])), [data.species]);
  const kos = useMemo(() => new Map(data.kos.map(item => [item.id, item.name])), [data.kos]);
  const sensitivityByPair = useMemo(() => new Map(sensitivity.rows.map(row => [pairKey(row), row])), [sensitivity.rows]);
  const passedBoth = useMemo(() => rows.reduce((n, row) => n + Number(passes(row.qValue, fdrThreshold) &&
    passes(sensitivityByPair.get(pairKey(row))?.qValue, fdrThreshold)), 0), [rows, fdrThreshold, sensitivityByPair]);
  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return rows.filter(row => (filter === 'all' || (passes(row.qValue, fdrThreshold) &&
      (filter !== 'both' || passes(sensitivityByPair.get(pairKey(row))?.qValue, fdrThreshold)))) &&
      (!term || [row.speciesId, species.get(row.speciesId), row.koId, kos.get(row.koId)].some(value => value?.toLocaleLowerCase().includes(term))));
  }, [fdrThreshold, filter, kos, rows, search, sensitivityByPair, species]);

  const downloadCsv = () => downloadJointCsv('joint-association-tests',
    ['species_id', 'species_name', 'ko_id', 'ko_name', 'within_strata_rank_correlation', 'co_detected_n', 'null_exceedances',
      'p_value', 'by_q_value', 'test_status', 'tested_n', 'family_size', 'tested_pair_count', 'permutations', 'seed', 'method_version', 'fdr_threshold',
      'primary_age_band_years', 'sensitivity_age_band_years', 'sensitivity_tested_n', 'sensitivity_rank_correlation', 'sensitivity_co_detected_n',
      'sensitivity_null_exceedances', 'sensitivity_p_value', 'sensitivity_by_q_value', 'passed_both'],
    rows.map(row => {
      const check = sensitivityByPair.get(pairKey(row));
      return [row.speciesId, species.get(row.speciesId), row.koId, kos.get(row.koId), row.coefficient, row.coDetected,
        row.exceedances, row.pValue, row.qValue, row.qValue == null ? 'not_testable' : passes(row.qValue, fdrThreshold) ? 'passed' : 'above_threshold',
        data.sampleCount, data.familySize, data.testedCount, data.permutations, data.seed, data.methodVersion, fdrThreshold,
        data.ageBandYears, sensitivity.ageBandYears, sensitivity.sampleCount, check?.coefficient, check?.coDetected, check?.exceedances, check?.pValue,
        check?.qValue, passes(row.qValue, fdrThreshold) && passes(check?.qValue, fdrThreshold)];
    }), context, data.sampleCodes);
  const downloadRecord = () => {
    // Full results and sample membership can be reused without applying the visible table filters.
    const record = { ...data, method: { family: 'Up to 100 taxa × 100 KOs, ranked by pooled detection count, then mean abundance',
      strata: ['group', 'sequencing batch', 'sex', 'age band'], statistic: 'Correlation of within-stratum centered pooled midranks',
      permutation: 'Shuffle whole KO rows within strata. Two-sided Monte Carlo p = (exceedances + 1)/(permutations + 1).',
      adjustment: 'Benjamini–Yekutieli over the fixed family, assigning p=1 to untestable pairs' } };
    downloadBlob(new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }), 'joint-association-test-record.json');
  };

  return <CollapsibleResultSection primary title="关联检验结果" className="joint-matrix-section" collapsible={false}
    actions={<ChartDataDownloads label="下载检验结果" actions={[
      { label: '完整配对结果 CSV', onClick: downloadCsv }, { label: '分析记录 JSON', onClick: downloadRecord },
    ]} description={`包含全部 ${count(data.familySize)} 对、数据版本、样本范围和校正信息。`} />}>
    <div className="joint-association-content joint-test-results">
      <ChartContextBar label="检验方法与适用范围" summary={<>
        <strong>主分析通过 {count(data.passedCount)} 对</strong><span>两种分层均通过 {count(passedBoth)} 对</span>
        <span>可检验 {count(data.testedCount)} / {count(data.familySize)} 对</span>
        <span>纳入 {data.sampleCount} / {data.pairedSampleCount} 个样本 · AD {data.groupCounts.AD} / NC {data.groupCounts.NC}</span>
      </>}>
        <p>以该数据版本的全队列为检验范围。按检出样本数选取前 {data.species.length} 个物种与前 {data.kos.length} 个 KO，同检出数按平均丰度排序。</p>
        <p>主分析按 AD/NC 分组、测序批次、性别及 {data.ageBandYears} 岁年龄段分层。纳入 {data.stratumCount} 个至少两人的分层，排除 {data.missingCovariateCount} 个协变量缺失样本和 {data.singletonCount} 个单人分层样本。</p>
        <p>敏感性分析将年龄段收紧为 {sensitivity.ageBandYears} 岁，纳入 {sensitivity.sampleCount} 个样本、{sensitivity.stratumCount} 个分层。共 {count(sensitivity.passedCount)} 对达到 q ≤ {fdrThreshold}。两次分析共享候选集合，分别做 FDR 校正。</p>
        <p>保留零值，以丰度的平均秩减去各层均值后计算相关。假设同层样本的 KO 丰度可交换，层内成行置换 {count(data.permutations)} 次，给出双侧 p 值。两项都须至少检出 3 次并有层内秩变化。</p>
        <p>Benjamini–Yekutieli 校正覆盖固定的 {count(data.familySize)} 对，无法检验的配对以 p=1 计入校正。最小可分辨 p 值为 {formatProbability(1 / (data.permutations + 1))}，接近阈值的结果可能随置换抽样变化。</p>
        <p>结果表示同一队列内两种丰度指标的统计关联，可能受相对丰度构成、层内残余混杂或共享测序来源影响。配对明细使用主分析样本，可检查原值、零值及批次敏感性。</p>
      </ChartContextBar>
      <div className="joint-association-toolbar">
        <SegmentedControl compact role="group" aria-label="显著性结果筛选">
          <button type="button" aria-pressed={filter === 'primary'} onClick={() => setFilter('primary')}>主分析 q ≤ {fdrThreshold}</button>
          <button type="button" aria-pressed={filter === 'both'} onClick={() => setFilter('both')}>两种分层均通过</button>
          <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>全部候选</button>
        </SegmentedControl>
        <input type="search" className="analysis-field" aria-label="搜索关联检验配对" placeholder="物种或 KO 名称／编号"
          value={search} onChange={event => setSearch(event.target.value)} />
        <span role="status" className="joint-association-note">{count(visible.length)} 对匹配</span>
        {filter !== 'all' && <button type="button" className="analysis-button" onClick={() => onPlotOpen(filter, search)}>在关联点图查看</button>}
      </div>
      {visible.length ? <ClientDataTable rows={visible} ariaLabel="关联检验配对" pageSize={50} renderRow={row => <tr key={pairKey(row)}>
        <td>{species.get(row.speciesId)}</td>
        <td>{data.sampleCount > 0 ? <button type="button" className="joint-test-link"
          aria-label={`查看 ${species.get(row.speciesId)} 与 ${row.koId} 配对`} onClick={() => onPairOpen(row, data.sampleCodes)}>
          {row.koId}<span aria-hidden="true">→</span>
        </button> : row.koId}</td>
        <td>{formatCorrelation(row.coefficient)}</td>
        <td>{row.coDetected}</td><td>{formatProbability(row.pValue)}</td><td>{formatProbability(row.qValue)}</td>
        <td>{formatProbability(sensitivityByPair.get(pairKey(row))?.qValue)}</td>
      </tr>}>
        <thead><tr><th scope="col">物种</th><th scope="col">KO{data.sampleCount > 0 && ' · 明细'}</th><th scope="col">层内秩相关</th><th scope="col">共同检出 n</th>
          <th scope="col">双侧 p 值</th><th scope="col" aria-sort="ascending">主分析 q 值</th><th scope="col">敏感性 q 值</th></tr></thead>
      </ClientDataTable> : <p className="joint-association-note">{search.trim() ? '没有匹配的配对。' : '当前筛选下没有配对，可查看全部候选。'}</p>}
    </div>
  </CollapsibleResultSection>;
}

export default function JointAssociationTests({ context, onPairOpen, onPlotOpen }) {
  const { runKey } = context;
  const result = useJointAssociationTests(runKey);
  return <ChartFrame title="物种–KO 配对显著性" layout="document" subtitle="全队列固定候选范围 · 分层置换检验 · FDR 校正"
    loading={result.isPending} loadingState={<LoadingState message="正在计算分层置换检验，首次打开可能需要数十秒…" />}
    error={result.error?.message} onRetry={result.refetch}>
    {result.data && <AssociationTestResults key={runKey} data={result.data} context={context} onPairOpen={onPairOpen} onPlotOpen={onPlotOpen} />}
  </ChartFrame>;
}
