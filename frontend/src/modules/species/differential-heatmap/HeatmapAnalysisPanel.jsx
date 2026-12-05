import { useMemo, useRef, useState } from 'react';
import CartesianEChart from '../../../shared/charts/echarts/CartesianEChart';
import ChartDataDownloads from '../../../shared/charts/export/ChartDataDownloads';
import ResultDisclosure from '../../../shared/data-display/ResultDisclosure';
import { getProjectionAuditMetadata, getProjectionAuditRows } from '../../../analysis/session/results/projectionAuditApi';
import { escapeTooltipText } from '../../../shared/lib/tooltipHtml';
import { downloadBlob } from '../../../shared/lib/download';
import './heatmap-analysis.css';

export const heatmapNumber = value => value == null || !Number.isFinite(Number(value)) ? '—'
  : String(Number(Number(value).toPrecision(6)));

function SingleFeatureDistribution({ data }) {
  const stat = data.stats[0];
  const relative = data.analysisRecord.inputScale === 'relative_abundance';
  const unit = relative ? '相对丰度（%）' : '源丰度（单位未声明）';
  const option = useMemo(() => {
    const build = (labels, matrix, group, index) => ({ name: group, type: 'scatter', symbolSize: 7,
      itemStyle: { color: index ? '#0072B2' : '#D55E00', opacity: .65 },
      data: labels.map((sample, i) => [index + (((i * 17) % 23) / 23 - .5) * .28, matrix[i][0] * (relative ? 100 : 1), sample, group]) });
    return { animation: false, grid: { left: 90, right: 32, top: 36, bottom: 55 },
      xAxis: { type: 'value', min: -.5, max: 1.5, interval: .5, axisLabel: { formatter: x => x === 0 ? 'AD' : x === 1 ? 'NC' : '' }, splitLine: { show: false } },
      yAxis: { type: 'value', name: unit, nameLocation: 'middle', nameGap: 65, scale: true },
      tooltip: { formatter: params => `${escapeTooltipText(params.data[2] || '组均值')} · ${escapeTooltipText(params.data[3] || params.seriesName)}<br/>${unit}: ${heatmapNumber(params.data[1])}` },
      series: [build(data.adLabels, data.rawAdMatrix, 'AD', 0), build(data.ncLabels, data.rawNcMatrix, 'NC', 1),
        { name: '组均值', type: 'scatter', symbol: 'diamond', symbolSize: 14, itemStyle: { color: '#0f172a' },
          data: [[0, stat.meanAD * (relative ? 100 : 1)], [1, stat.meanNC * (relative ? 100 : 1)]] }] };
  }, [data, relative, stat.meanAD, stat.meanNC, unit]);
  return <section className="heatmap-single-feature" aria-label="单物种样本分布">
    <h3>{stat.fullName.split('|').at(-1).replace(/^s__/, '')}：样本分布</h3>
    <div className="chart-info-strip">
      <span>AD 检出 {stat.detectedAD}/{stat.nAD}（{heatmapNumber(stat.prevalenceAD * 100)}%）</span>
      <span>NC 检出 {stat.detectedNC}/{stat.nNC}（{heatmapNumber(stat.prevalenceNC * 100)}%）</span>
      <span>p={heatmapNumber(stat.pValue)} · q={heatmapNumber(stat.qValue)}</span>
      <span>均值 log₂FC={heatmapNumber(stat.log2FC)} · 秩二列相关={heatmapNumber(stat.effectSize)}</span>
    </div>
    <CartesianEChart option={option} showDataTable={false} frameActions style={{ height: 350 }}
      ariaLabel="单物种 AD NC 原始丰度样本点与组均值"
      exportConfig={{ fileName: 'heatmap-single-feature-distribution', title: '导出单物种样本分布',
        format: 'svg', minWidth: 1000, minHeight: 500, menu: { placement: 'inline' } }} />
  </section>;
}

export default function HeatmapAnalysisPanel({ data, projection, onExplore, researchObjects }) {
  const host = useRef(null);
  const [downloadStatus, setDownloadStatus] = useState('');
  const summary = data?.summary, record = data?.analysisRecord;
  if (!summary || !record) return null;
  const exploratory = data.display.viewMode === 'exploratory';
  const explicit = researchObjects?.mode === 'explicit';
  const emptySelection = explicit && summary.displayedCount === 0;
  let heading = exploratory ? '探索性丰度热图 · 不代表显著差异' : '差异分析结果';
  if (emptySelection) {
    heading = exploratory ? '当前自选物种暂无可展示的探索性丰度' : '当前自选物种中没有符合差异图条件的对象';
  } else if (!exploratory && summary.bothPassCount === 0) {
    heading = '本次统计筛选为零候选，丰度数据仍可查看';
  }
  const exportRecord = () => {
    const blob = new Blob([JSON.stringify({ analysisRecord: record, summary, display: data.display, rankedDisplay: data.rankedDisplay,
      criteria: data.filter, featureSelection: researchObjects,
      projectionKey: projection?.projectionKey, scope: projection?.scope }, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `heatmap-analysis-${record.analysisKey.slice(0, 12)}.json`);
  };
  const openStats = () => {
    const details = host.current?.closest('.chart-frame')?.querySelector('details.projection-audit');
    if (details) { details.open = true; details.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  };
  const downloadStatistics = async () => {
    setDownloadStatus('正在下载全部源物种统计…');
    try {
      const request = { ...projection.projectionRequest, projectionKey: projection.projectionKey,
        section: 'statistical_filter', filters: {}, query: '', sortBy: 'qValue', sortDirection: 'asc', limit: 500, offset: 0 };
      await getProjectionAuditMetadata(projection.runKey, projection.artifactKey, 'heatmap', request);
      const rows = [];
      let total = 1;
      for (let offset = 0; offset < total; offset += 500) {
        const result = await getProjectionAuditRows(projection.runKey, projection.artifactKey, 'heatmap', { ...request, offset });
        total = result.total; rows.push(...result.items);
      }
      const keys = ['analysisKey', 'datasetRevision', 'methodVersion', 'inputScale', 'abundanceUnit', 'prefilter', 'testedFeatureCount', 'foldChangePseudocount', 'viewMode', 'displayTopN', 'qValueMax', 'log2FcMinAbs', 'feature', 'tested', 'inclusionReason', 'status', 'reason', 'pValue', 'qValue', 'effectSize', 'effectMetric', 'log2FC', 'nAD', 'nNC', 'detectedAD', 'detectedNC', 'prevalenceAD', 'prevalenceNC', 'meanAD', 'meanNC', 'medianAD', 'medianNC', 'minAD', 'maxAD', 'minNC', 'maxNC', 'log2FCAtEps1e10', 'log2FCAtEps1e8', 'epsilonSensitive'];
      const cell = value => {
        if (value == null) return '';
        if (typeof value === 'number' || typeof value === 'boolean') return String(value);
        const text = String(value), safe = /^[\s]*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
        return `"${safe.replaceAll('"', '""')}"`;
      };
      const csv = '\ufeff' + [keys.join(','), ...rows.map(row => keys.map(key => cell({ ...row,
        analysisKey: record.analysisKey, datasetRevision: projection.datasetRevision, viewMode: data.display.viewMode,
        methodVersion: record.methodVersion, inputScale: record.inputScale, abundanceUnit: record.inputScale === 'relative_abundance' ? 'stored_proportion' : 'source_unit_unknown',
        prefilter: record.prefilter.mode, testedFeatureCount: record.testedFeatureCount, foldChangePseudocount: record.foldChangePseudocount,
        displayTopN: explicit || data.rankedDisplay?.mode === 'all' ? null : data.filter.topN,
        qValueMax: data.filter.qValueMax, log2FcMinAbs: data.filter.log2FcMinAbs }[key])).join(','))].join('\r\n');
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `heatmap-full-statistics-${record.analysisKey.slice(0, 12)}.csv`);
      setDownloadStatus(`已下载全部 ${rows.length} 个源物种统计，未检验项的 p/q 留空。`);
    } catch (error) { setDownloadStatus(`下载失败：${error.message}`); }
  };
  const downloadActions = [
    ...(projection?.projectionRequest ? [{ label: '下载完整统计 CSV', onClick: downloadStatistics, disabled: downloadStatus.startsWith('正在') }] : []),
    { label: '下载分析记录 JSON', onClick: exportRecord },
  ];
  return <section ref={host} className="heatmap-analysis" aria-label="热图分析记录与结果解释">
    <div className="heatmap-analysis__header">
      <h3>{heading}</h3>
      <div className="heatmap-analysis__actions" role="group" aria-label="热图统计结果操作">
        {!exploratory && onExplore ? <button type="button" className="analysis-button" onClick={onExplore}>查看探索性丰度热图</button> : null}
        <button type="button" className="analysis-button" onClick={openStats}>查看完整统计结果</button>
        <ChartDataDownloads label="下载统计与记录" actions={downloadActions} />
      </div>
    </div>
    <dl className="heatmap-analysis__summary">
      {[["源物种", summary.sourceFeatureCount], ["进入检验 / BH 校正", summary.testedFeatureCount], ["预筛排除", summary.excludedFeatureCount],
        ["未校正 p < 0.05", summary.rawPLt005Count], [`q < ${data.filter.qValueMax}`, summary.qPassCount],
        [`|log₂FC| > ${data.filter.log2FcMinAbs}`, summary.effectPassCount], ["同时通过", summary.bothPassCount], ["最小 q", heatmapNumber(summary.minQ)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    <div className="chart-info-strip heatmap-analysis__context">
      <span>{data.display.selectionNote} · {explicit ? `自选 ${researchObjects.requestedCount} 个物种 · ` : ''}显示 {summary.displayedCount} 个物种</span>
      <span>{record.prefilter.mode === 'none' ? '默认不预筛，全部源物种参与检验和校正' : '已启用预筛，BH 校正集合随之调整'}</span>
    </div>
    {summary.bothPassCount === 0 ? <p className="heatmap-analysis__caution">当前方法、样本范围和阈值下零个物种同时通过，不等于不存在生物学差异。</p> : null}
    {exploratory && data.display.ranking === 'q_value' ? <p className="heatmap-analysis__caution">按 q 值排序使用了 AD/NC 标签；该热图不能再被解释为独立、无监督的分组验证。</p> : null}
    {downloadStatus ? <p role="status">{downloadStatus}</p> : null}
    <ResultDisclosure title="输入、方法与显示记录">
      <dl className="heatmap-analysis__record">
        <dt>分析记录</dt><dd>{record.analysisKey}</dd>
        <dt>数据修订</dt><dd>{record.datasetRevision || projection?.datasetRevision || '直接输入'}</dd>
        <dt>统计表校验</dt><dd>{record.statisticsSha256 || '直接计算'}</dd>
      </dl>
      <p>AD {record.groupCounts.AD} 个样本，NC {record.groupCounts.NC} 个样本；输入尺度 {record.inputScale}；热图内不再次闭合或归一化；非有限、缺失及负值拒绝计算，不静默填零。</p>
      <p>双侧 Mann–Whitney U 和 BH-FDR 使用未校正协变量的分组比较，方向为 AD 相对 NC。log₂FC 使用组算术均值和 10⁻⁹ 伪计数，{summary.epsilonSensitiveCount} 个物种对 10⁻¹⁰／10⁻⁸ 敏感。MaAsLin2 采用独立模型。</p>
      {record.prefilter.mode !== 'none' ? <p>预筛采用合并样本中丰度严格大于 {heatmapNumber(record.prefilter.strictAbundanceThreshold)} 的样本比例 ≥ {heatmapNumber(record.prefilter.minimumPrevalence * 100)}%。预筛不读取分组标签，结果按预设阈值解释。</p> : <p>常数和全零物种记为 p=q=1。</p>}
      <p>MWU p 值方法 auto（小样本无结值时精确法，否则渐近法，连续性校正）；BH 范围为本记录全部预筛合格物种。{data.valueTransformNote}</p>
      <p>{data.display.clustering === 'grouped' ? '样本按 AD、NC 分组并保留组内来源顺序，物种按选择排名，不聚类。' : '欧氏距离 + average linkage；组内图分别聚类，合并图允许 AD/NC 混排；聚类使用当前显示变换后的矩阵。'}</p>
      <p>{explicit ? '对象池确定热图展示对象。BH 校正使用本记录的完整检验范围。' : 'Top N 只调整展示数量。'}单物种分布中，散点为样本原始丰度，菱形为组均值；横向偏移用于避免点重叠。</p>
    </ResultDisclosure>
    {data.stats?.length === 1 && data.rawAdMatrix && data.rawNcMatrix ? <SingleFeatureDistribution data={data} /> : null}
  </section>;
}
