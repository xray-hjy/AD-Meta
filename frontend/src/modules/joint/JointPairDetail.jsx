import { useId, useMemo, useState } from 'react';
import { useColorVision } from '../../shared/accessibility/ColorVisionContext';
import ChartStyleToolbar from '../../shared/charts/appearance/ChartStyleToolbar';
import useChartStylePreferences from '../../shared/charts/appearance/useChartStylePreferences';
import ChartDataDownloads from '../../shared/charts/export/ChartDataDownloads';
import ChartFrame from '../../shared/charts/frame/ChartFrame';
import CollapsibleResultSection from '../../shared/charts/frame/CollapsibleResultSection';
import { AD_NC_PALETTE_FIELD, adNcGroupColors, resolveAdNcPalette } from '../../shared/charts/palettes/adNcPalettes';
import { COLORBLIND_GROUP_COLORS, GROUP_COLORS } from '../../shared/charts/palettes/groupPalette';
import ClientDataTable from '../../shared/data-display/ClientDataTable';
import ResultAction from '../../shared/data-display/ResultAction';
import SegmentedControl from '../../shared/ui/selection/SegmentedControl';
import { JointPairPlot } from './JointAssociationPlots';
import JointPairDiagnostics from './JointPairDiagnostics';
import JointPairScope from './JointPairScope';
import JointPcaOpacityControl from './JointPcaOpacityControl';
import JointPcaSampleControl from './JointPcaSampleControl';
import JointPointShapeControl from './JointPointShapeControl';
import { resolvePcaSymbols } from './jointOrdinationPlot';
import { buildPairScatter, isCoDetected } from './jointPairScatter';
import { downloadJointCsv, formatAbundance, formatCorrelation, JOINT_METRICS, metricCount, metricValue, sourceLabel } from './jointAssociationModel';
import './joint-aux.css';
import './joint-pair-results.css';

const PAIR_VIEWS = [['scatter', '配对散点'], ['ranks', '丰度秩散点'], ['species', '物种分布'], ['ko', 'KO 分布']];

export default function JointPairDetail({ pair, context, sampleCodes, speciesId, koId, onOpenEvidence, focusedSample, onSampleSelect, viewKey, backToChart }) {
  const { colorBlindFriendly } = useColorVision();
  const preferences = useChartStylePreferences('joint-pair-abundance');
  const [tableOpen, setTableOpen] = useState(false);
  const [view, setView] = useState('scatter');
  const [log, setLog] = useState(false);
  const [detectedFilterKey, setDetectedFilterKey] = useState(null);
  const samplePickerId = useId();
  const data = pair.data;
  const detection = data?.detection;
  const isScatter = view === 'scatter' || view === 'ranks';
  const detectedOnly = detectedFilterKey === viewKey && detection?.both > 0;
  const points = data?.points;
  const scatter = useMemo(() => points && isScatter ? buildPairScatter(points, {
    ranked: view === 'ranks', log, detectedOnly,
  }) : null, [points, isScatter, view, log, detectedOnly]);
  const paletteField = useMemo(() => {
    const { AD, NC } = colorBlindFriendly ? COLORBLIND_GROUP_COLORS : GROUP_COLORS;
    return { ...AD_NC_PALETTE_FIELD, options: [
      { value: 'global', label: '跟随全局色盲友好设置', shortLabel: '跟随全局', colors: [AD, NC] },
      ...AD_NC_PALETTE_FIELD.options,
    ] };
  }, [colorBlindFriendly]);
  const { palette: paletteId, adSymbol, ncSymbol, pointOpacity = 62 } = preferences.values;
  const selectionEnabled = Boolean(onSampleSelect) && preferences.values.selectionEnabled !== false;
  const showSampleLabel = preferences.values.showSampleLabel !== false;
  const palette = resolveAdNcPalette(paletteId, paletteField.options);
  const colors = useMemo(() => adNcGroupColors(palette), [palette]);
  const symbols = useMemo(() => resolvePcaSymbols(adSymbol, ncSymbol), [adSymbol, ncSymbol]);
  const speciesUnit = sourceLabel(context, 'species');
  const koUnit = sourceLabel(context, 'ko');
  const currentPoint = selectionEnabled ? points?.find(point => point.sampleCode === focusedSample) : null;
  const locateSample = sampleCode => {
    if (sampleCode && !isScatter) setView('scatter');
    if (detectedOnly && points.some(point => point.sampleCode === sampleCode && !isCoDetected(point))) setDetectedFilterKey(null);
    onSampleSelect(sampleCode);
  };
  const updateAppearance = (key, value) => {
    preferences.update(key, value);
    if (key === 'selectionEnabled' && !value) onSampleSelect?.(null);
  };
  const exportSamples = () => downloadJointCsv('joint-paired-samples',
    ['species_id', 'ko_id', 'sample_code', 'group', 'batch', 'age', 'sex', 'species_abundance', 'ko_abundance'],
    data.points.map(point => [speciesId, koId, point.sampleCode, point.group, point.batch, point.age, point.sex, point.speciesValue, point.koValue]),
    context, sampleCodes);
  return <div className="joint-pair-view">
    <ChartFrame secondary layout="document" title="配对明细" loading={pair.isPending} error={pair.error?.message} onRetry={pair.refetch}
      controls={backToChart && <button type="button" className="analysis-button" onClick={backToChart.onClick}>返回{backToChart.label}</button>}
      subtitle={data ? `${data.species.name || data.species.id} × ${data.ko.id}` : '查看物种和 KO 在配对样本中的丰度'}>
      {data && <>
        <CollapsibleResultSection className="joint-pair-chart" title="配对样本丰度" storageKey="admeta:joint:pair:fold"
          controls={<div className="joint-pair-tools">
            <SegmentedControl compact role="group" aria-label="样本分布图类型">
              {PAIR_VIEWS.map(([key, label]) => <button type="button" aria-pressed={view === key} key={key} onClick={() => setView(key)}>{label}</button>)}
            </SegmentedControl>
            {view !== 'ranks' && <div className="joint-pair-tool">
              <span>尺度</span>
              <SegmentedControl compact role="group" aria-label="样本丰度显示尺度">
                <button type="button" aria-pressed={!log} onClick={() => setLog(false)}>原值</button>
                <button type="button" aria-pressed={log} onClick={() => setLog(true)}>log10(x + 1)</button>
              </SegmentedControl>
            </div>}
          </div>}
          actions={<>
            <ChartDataDownloads label="下载配对数据" actions={[{ label: '当前配对样本 CSV', onClick: exportSamples }]}
              description="包含当前样本范围的原始发布值、对象 ID、分析运行与来源修订。" />
            {onOpenEvidence && <button type="button" className="analysis-button" aria-label={`查看 ${koId} 功能证据`}
              onClick={() => onOpenEvidence(koId)}>功能证据</button>}
          </>}>
          <div className="joint-pair-chart-body">
            <JointPairScope data={data} extra={<>
              {detection && <span>共同检出 {detection.both} 个</span>}
              {scatter && <span>散点覆盖 {scatter.entries.length} 个样本 · {scatter.coordinateCount} 个坐标位置</span>}
              {scatter && <label className="analysis-checkbox" title={!detection?.both ? '当前配对没有共同检出的样本' : undefined}>
                <input type="checkbox" checked={detectedOnly} disabled={!detection?.both} onChange={event => {
                  const checked = event.target.checked;
                  setDetectedFilterKey(checked ? viewKey : null);
                  if (checked && currentPoint && !isCoDetected(currentPoint)) onSampleSelect?.(null);
                }} />仅画共同检出
              </label>}
            </>}>
              {scatter ? <p>丰度大于零计为检出。坐标相同的样本会重叠，可用「选中样本」指定编号。再次点击同一点可取消选中。「仅画共同检出」只筛选散点，相关统计和配对样本表使用完整样本范围。</p>
                : <p>按 AD / NC 比较这一对象的丰度分布。丰度大于零计为检出。</p>}
              {detection && <p>仅物种检出 {detection.speciesOnly} 个 · 仅 KO 检出 {detection.koOnly} 个 · 均未检出 {detection.neither} 个</p>}
              <p>点击图表右上角的重置按钮可恢复视图。</p>
            </JointPairScope>
            <JointPairPlot data={data} view={view} log={log} scatter={scatter} speciesUnit={speciesUnit} koUnit={koUnit}
              viewKey={viewKey} focusedSample={currentPoint?.sampleCode} onSampleSelect={selectionEnabled ? onSampleSelect : undefined}
              appearance={{ colors, symbols, pointOpacity, showSampleLabel }}
              actions={<ChartStyleToolbar compact fields={[paletteField]} values={{ palette: palette.value }}
                onChange={preferences.update} onReset={preferences.reset}>
                {isScatter && <>
                  <JointPointShapeControl symbols={symbols} colors={palette.colors} onChange={preferences.update} />
                  <JointPcaOpacityControl value={pointOpacity} onChange={preferences.update} />
                  {onSampleSelect && <JointPcaSampleControl points={data.points} value={currentPoint?.sampleCode || ''}
                    selectionEnabled={selectionEnabled} showSampleLabel={showSampleLabel} onChange={updateAppearance} onSelect={locateSample} />}
                </>}
              </ChartStyleToolbar>} />
            {currentPoint && isScatter && <p className="joint-pair-sample" role="status">
              {currentPoint.sampleCode} · {currentPoint.group} · {speciesUnit} {formatAbundance(currentPoint.speciesValue)} · {koUnit} {formatAbundance(currentPoint.koValue)}
            </p>}
            <section className="joint-pair-statistics" aria-labelledby={`${samplePickerId}-stats`}>
              <h4 id={`${samplePickerId}-stats`}>相关统计</h4>
              <dl className="joint-pair-stat-grid">
                {JOINT_METRICS.map(metric => <div key={metric.id}><dt>{metric.label}</dt>
                  <dd>{formatCorrelation(metricValue(data, metric.id))}
                    {metricCount(data, metric.id) != null && <small>n = {metricCount(data, metric.id)}</small>}
                  </dd>
                </div>)}
              </dl>
            </section>
          </div>
        </CollapsibleResultSection>
        {data.diagnostics && <JointPairDiagnostics key={`${data.species.id}:${data.ko.id}`} data={data} context={context} sampleCodes={sampleCodes} />}
        <ResultAction open={tableOpen} onOpenChange={setTableOpen} title="配对样本表" summary={`${data.sampleCount} 个样本`}>
          <ClientDataTable rows={data.points} ariaLabel="配对样本" renderRow={point => <tr key={point.sampleCode}>
            <td>{selectionEnabled ? <button type="button" className="analysis-button joint-association-row-action" aria-pressed={currentPoint?.sampleCode === point.sampleCode}
              onClick={() => { setTableOpen(false); locateSample(currentPoint?.sampleCode === point.sampleCode ? null : point.sampleCode); }}>{point.sampleCode}</button> : point.sampleCode}</td>
            <td>{point.group}</td><td>{point.batch ?? '—'}</td><td>{formatAbundance(point.speciesValue)}</td><td>{formatAbundance(point.koValue)}</td>
          </tr>}>
            <thead><tr><th scope="col">样本</th><th scope="col">分组</th><th scope="col">批次</th><th scope="col">{speciesUnit}</th><th scope="col">{koUnit}</th></tr></thead>
          </ClientDataTable>
        </ResultAction>
      </>}
    </ChartFrame>
  </div>;
}
