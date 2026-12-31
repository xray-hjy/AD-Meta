import DataTableViewport from '../../../shared/data-display/DataTableViewport';
import ResultAction from '../../../shared/data-display/ResultAction';
import MagDisclosure from './MagDisclosure';
import MagResultDownload from '../charts/MagResultDownload';
import { formatMagNumber } from '../abundance/magDistributionView';
import './mag-overview.css';
import './mag-analysis-audit.css';

const count = value => value == null ? '—' : value.toLocaleString('zh-CN');

function AuditFacts({ items, cards = false }) {
  return <dl className={cards ? 'mag-data-card__facts mag-audit__metrics' : 'mag-data-card__audit'}>
    {items.map(([label, value, detail]) => <div key={label}>
      <dt>{label}</dt>
      <dd>{value ?? '未提供'}{detail && <small>{detail}</small>}</dd>
    </div>)}
  </dl>;
}

export default function MagAnalysisAudit({ audit, params, catalog, selectedIds }) {
  const samples = audit.sampleIds || [];
  const sources = audit.sources || [];
  const generation = audit.upstreamGeneration;
  const warnings = (audit.warnings || []).filter(warning => !catalog || (!warning.includes('全部为 100%') && !warning.includes('少于 2')));
  const metrics = catalog ? [
    ['完整目录', `${count(audit.magCount)} 个代表 MAG`],
  ] : [
    ['当前样本', `${count(audit.sampleCount)} 个`, audit.excludedSampleCount != null && `排除 ${count(audit.excludedSampleCount)} 个`],
    ['AD / NC 样本', `${count(audit.groupCounts?.AD)} / ${count(audit.groupCounts?.NC)}`, audit.groupField && `分组字段 ${audit.groupField}`],
    ['检验族', `${count(audit.testedFeatureCount)} 个 MAG`],
    ['丰度阈值', audit.filters?.abundanceThresholdPercent != null ? `> ${audit.filters.abundanceThresholdPercent}%` : null],
  ];
  return <ResultAction kind="audit" title="方法、样本范围与运行时输入溯源" className="mag-audit result-dialog__body--fit" summary={catalog ? '代表 MAG 目录' : `${count(audit.sampleCount)} 个样本`}>
    <div className="mag-audit__body">
      <div className="mag-audit__bar">
        <h4>分析范围</h4>
        <MagResultDownload kind="provenance" params={params} body={selectedIds ? { magIds: selectedIds } : null}>下载分析溯源 JSON</MagResultDownload>
      </div>
      <AuditFacts items={metrics} cards />
      <div className="mag-audit__panels">
        <section className="mag-audit__panel">
          <h4>方法与统计口径</h4>
          {catalog ? <p>此处统计代表 MAG 的分类或质量证据，样本分组丰度检验在丰度分析中查看。</p> :
            <p>丰度以百分比展示，阈值按严格大于设定值计算。该阈值不代表生物学检出界限。</p>}
          {generation && <AuditFacts items={[
            ['上游工具', [generation.tool, generation.toolVersion].filter(Boolean).join(' ') || null],
            ['比对方法', generation.mapper],
            ['最小覆盖比例', generation.minimumCoveredFraction],
            ['输出格式', generation.outputFormat],
            ['来源依据', generation.basis],
          ]} />}
        </section>
        <section className="mag-audit__panel">
          <h4>运行版本与核验</h4>
          <AuditFacts items={[
            ['输入数据', audit.version],
            ['分析版本', audit.analysisVersion],
            ['矩阵行和校验容差', audit.mappingTolerancePercentPoints != null ? `${audit.mappingTolerancePercentPoints} 个百分点` : null],
            ['实测最大偏差', audit.maxMappingErrorPercentPoints != null ? `${formatMagNumber(audit.maxMappingErrorPercentPoints)} 个百分点` : null],
            ['数据指纹', audit.dataFingerprint && <code>{audit.dataFingerprint}</code>],
            ['请求指纹', audit.requestFingerprint && <code>{audit.requestFingerprint}</code>],
          ]} />
        </section>
      </div>
      {warnings.length > 0 && <section className="mag-audit__limits">
        <h4>统计与解释边界</h4>
        <ul className="mag-audit__notes">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
      </section>}
      <MagDisclosure title={`当前样本 ID（${samples.length}）`}>
        {samples.length ? <ul className="mag-audit__samples" aria-label="当前样本 ID" tabIndex={0}>
          {samples.map(sample => <li key={sample}><code>{sample}</code></li>)}
        </ul> : <p className="mag-overview-note">无样本</p>}
      </MagDisclosure>
      {sources.length > 0 && <MagDisclosure title={`输入文件校验（${sources.length}）`}>
        <DataTableViewport ariaLabel="输入文件校验清单" className="mag-audit__files" maxHeight={280}>
          <thead><tr><th scope="col">输入文件</th><th scope="col">SHA-256</th></tr></thead>
          <tbody>{sources.map(source => <tr key={source.file}>
            <th scope="row"><code>{source.file}</code></th><td><code>{source.sha256}</code></td>
          </tr>)}</tbody>
        </DataTableViewport>
      </MagDisclosure>}
    </div>
  </ResultAction>;
}
