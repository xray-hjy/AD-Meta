import { useMemo, useState } from 'react';
import ChartDataDownloads from '../../shared/charts/export/ChartDataDownloads';
import ChartContextBar from '../../shared/charts/frame/ChartContextBar';
import ChartFrame from '../../shared/charts/frame/ChartFrame';
import CollapsibleResultSection from '../../shared/charts/frame/CollapsibleResultSection';
import LoadingState from '../../shared/ui/feedback/LoadingState';
import StyledSelect from '../../shared/ui/selection/StyledSelect';
import JointMatrixViews from './JointMatrixViews';
import { associationPairKey, downloadJointCsv, passesAssociationTest } from './jointAssociationModel';

const TEST_METRIC = { id: 'coefficient', title: '主分析层内秩相关' };
const LIMITS = ['12', '25', '50', '100'];
const count = value => value.toLocaleString('zh-CN');

function SignificantPairsPlot({ data, context, source, search, onSearchChange, selectedSpecies, selectedKo, onPairChange, dotToolbar, dotStyle, dotPalette }) {
  const [limit, setLimit] = useState('12');
  const pairs = useMemo(() => {
    const species = new Map(data.species.map(feature => [feature.id, feature.name]));
    const kos = new Map(data.kos.map(feature => [feature.id, feature.name]));
    const sensitivity = new Map(data.sensitivity.rows.map(row => [associationPairKey(row), row.qValue]));
    const term = search.trim().toLocaleLowerCase();
    return data.rows.flatMap(row => {
      const sensitivityQ = sensitivity.get(associationPairKey(row));
      if (!passesAssociationTest(row.qValue, data.fdrThreshold) || (source === 'both' && !passesAssociationTest(sensitivityQ, data.fdrThreshold))) return [];
      const speciesName = species.get(row.speciesId) || row.speciesId;
      const koName = kos.get(row.koId) || row.koId;
      return !term || [speciesName, row.speciesId, koName, row.koId].some(value => value.toLocaleLowerCase().includes(term))
        ? [{ ...row, speciesName, sensitivityQ }] : [];
    });
  }, [data, search, source]);
  const displayed = useMemo(() => limit === 'all' ? pairs : pairs.slice(0, Number(limit)), [limit, pairs]);
  const download = () => downloadJointCsv('joint-significant-pairs',
    ['species_id', 'species_name', 'ko_id', 'within_strata_rank_correlation', 'co_detected_n', 'p_value', 'primary_by_q_value', 'sensitivity_by_q_value',
      'family_size', 'fdr_threshold', 'method_version', 'selection', 'search_term'],
    pairs.map(row => [row.speciesId, row.speciesName, row.koId, row.coefficient, row.coDetected, row.pValue, row.qValue, row.sensitivityQ,
      data.familySize, data.fdrThreshold, data.methodVersion, source, search.trim()]), context, data.sampleCodes);

  return <CollapsibleResultSection primary title="显著配对点图" className="joint-matrix-section joint-matrix-section--dots"
    storageKey="admeta:joint:significant-dots:fold"
    actions={pairs.length > 0 && <ChartDataDownloads label="下载配对数据" actions={[{ label: '全部匹配配对 CSV', onClick: download }]}
      description={`包含 ${count(pairs.length)} 个匹配配对及原检验的 p/q 值。`} />}>
    <div className="joint-association-content">
      <ChartContextBar summary={<>
        <strong>显示 {count(displayed.length)} / {count(pairs.length)} 对</strong>
        <span>q ≤ {data.fdrThreshold} · 固定检验集合 {count(data.familySize)} 对</span>
        <span>主分析纳入 {data.sampleCount} 个样本 · AD {data.groupCounts.AD} / NC {data.groupCounts.NC}</span>
      </>}>
        <p>按主分析 q 值升序排列，q 值相同按主分析相关绝对值降序排列。横轴为主分析的层内秩相关。{dotStyle.sizeByDetection && '点大小表示主分析共同检出数。'}</p>
        <p>沿用「配对显著性」的全队列检验结果。搜索和显示数量只筛选已有配对。点击配对可查看检验纳入样本的原始丰度。</p>
      </ChartContextBar>
      <div className="joint-association-toolbar joint-significance-tools">
        <input type="search" className="analysis-field" aria-label="搜索显著配对" placeholder="物种或 KO 名称／编号"
          value={search} onChange={event => onSearchChange(event.target.value)} />
        <label><span>显示配对</span><StyledSelect aria-label="显示配对数量" value={limit} onChange={event => setLimit(event.target.value)}>
          {LIMITS.map(value => <option key={value} value={value}>前 {value} 对</option>)}
          <option value="all">全部匹配</option>
        </StyledSelect></label>
      </div>
      {dotToolbar}
      <JointMatrixViews data={data} metric={TEST_METRIC} view="dots" dotRows={displayed} dotStyle={dotStyle} dotPalette={dotPalette}
        selectedSpecies={selectedSpecies} selectedKo={selectedKo} onPairChange={onPairChange} />
    </div>
  </CollapsibleResultSection>;
}

export default function JointSignificanceDots({ result, dotToolbar, ...props }) {
  return <ChartFrame title="物种与 KO 关联点图" subtitle="按已校正的显著性检验结果绘制配对" layout="document"
    controls={!result.data || result.error ? dotToolbar : null}
    loading={result.isPending} loadingState={<LoadingState message="正在读取分层置换检验结果…" />}
    error={result.error?.message} onRetry={result.refetch}>
    {result.data && <SignificantPairsPlot data={result.data} dotToolbar={dotToolbar} {...props} />}
  </ChartFrame>;
}
