import { WorkspaceSlot } from '../../shared/charts/frame/WorkspaceSlots';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useColorVision } from '../../shared/accessibility/ColorVisionContext';
import { fetchJson } from '../../shared/api/client';
import ChartStyleToolbar from '../../shared/charts/appearance/ChartStyleToolbar';
import useChartStylePreferences from '../../shared/charts/appearance/useChartStylePreferences';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import useEChartContainerResize from '../../shared/charts/echarts/useEChartContainerResize';
import ChartContextBar from '../../shared/charts/frame/ChartContextBar';
import ChartFrame from '../../shared/charts/frame/ChartFrame';
import CollapsibleResultSection from '../../shared/charts/frame/CollapsibleResultSection';
import { AD_NC_PALETTE_FIELD, AD_NC_PALETTES } from '../../shared/charts/palettes/adNcPalettes';
import { COLORBLIND_GROUP_COLORS, GROUP_COLORS } from '../../shared/charts/palettes/groupPalette';
import { researchPaletteOptions } from '../../shared/charts/palettes/researchPalettes';
import SegmentedControl from '../../shared/ui/selection/SegmentedControl';
import JointPcaOpacityControl from './JointPcaOpacityControl';
import JointPcaSampleControl from './JointPcaSampleControl';
import JointPointShapeControl from './JointPointShapeControl';
import JointSampleAnalysis from './JointSampleAnalysis';
import { batchLabel, combinedOrdinationLayout, ordinationScatterOption, PCA_POINT_OPACITY, PCA_SYMBOL_LABELS, resolvePcaSymbols } from './jointOrdinationPlot';
import './joint-aux.css';

const EMPTY = [];
const COLOR_FIELD = { key: 'colorBy', label: '着色', options: [{ value: 'group', label: '按分组' }, { value: 'batch', label: '按批次' }] };
const ALIGN_FIELD = { key: 'aligned', type: 'switch', label: '对齐 KO 坐标', description: '将 KO 坐标对齐到物种图' };
const BATCH_PALETTE_FIELD = { key: 'batchPalette', label: '配色', type: 'palette', discrete: true,
  description: '色块按批次顺序排列。', options: researchPaletteOptions('mapping', { groupBy: 'batch' }) };

function MatchedPlot({ id, panel, secondaryPanel, runKey, style, brushing, onStartBrush, onBrush, onHover, onSelect, highlighted, clearEpoch }) {
  const chart = useRef(null);
  const resize = useEChartContainerResize();
  const panels = useMemo(() => secondaryPanel ? [panel, secondaryPanel] : [panel], [panel, secondaryPanel]);
  const combined = Boolean(secondaryPanel);
  const title = combined ? '物种与 KO PCA' : panel.title;
  const option = useMemo(() => ordinationScatterOption(panels, style), [panels, style]);
  const exportConfig = useMemo(() => ({
    fileName: `ADMeta-joint-${runKey}-${id}`,
    minWidth: combined ? 1120 : 760,
    minHeight: 520,
    prepareOption: (exported, { size }) => ({
      ...exported,
      ...(combined ? combinedOrdinationLayout(panels, size.width) : {}),
      brush: undefined,
      tooltip: { show: false },
    }),
    menu: { label: combined ? '导出 PCA 合图' : '导出图表' },
  }), [runKey, id, combined, panels]);

  useEffect(() => {
    chart.current?.getEchartsInstance?.().dispatchAction({ type: 'takeGlobalCursor', key: 'brush',
      brushOption: { brushType: brushing ? 'rect' : false, brushMode: 'single' } });
  }, [brushing, option]);

  useEffect(() => {
    chart.current?.getEchartsInstance?.().dispatchAction({ type: 'brush', areas: [] });
  }, [clearEpoch]);

  useEffect(() => {
    const instance = chart.current?.getEchartsInstance?.();
    if (!instance) return undefined;
    const actions = option.series.flatMap((series, seriesIndex) => {
      const dataIndex = series.data.flatMap((point, index) => highlighted.has(point.sampleCode) ? [index] : []);
      return dataIndex.length ? [{ seriesIndex, dataIndex }] : [];
    });
    if (actions.length) instance.dispatchAction({ type: 'highlight', batch: actions });
    return () => { if (actions.length && !instance.isDisposed()) instance.dispatchAction({ type: 'downplay', batch: actions }); };
  }, [highlighted, option]);

  const events = useMemo(() => ({
    brushselected: event => {
      const selected = event.batch?.flatMap(batch => batch.selected) || EMPTY;
      onBrush(id, selected.flatMap(({ seriesIndex, dataIndex }) =>
        dataIndex.map(index => option.series[seriesIndex]?.data[index]?.sampleCode).filter(Boolean)));
    },
    click: event => { if (!brushing && event.data?.sampleCode) onSelect(event.data.sampleCode); },
    mouseover: event => { if (event.data?.sampleCode) onHover(event.data.sampleCode); },
    mouseout: event => { if (event.data?.sampleCode) onHover(null); },
    globalout: () => onHover(null),
  }), [id, brushing, onBrush, onHover, onSelect, option]);

  return <CollapsibleResultSection title={title} collapsible={false} className="joint-ordination__plot" actions={<button type="button" className="analysis-button" aria-pressed={brushing}
    onClick={() => onStartBrush(id)} aria-label={`在${title}框选样本`}>框选样本</button>}>
    <div className={combined ? 'joint-ordination__canvas joint-ordination__combined' : 'joint-ordination__canvas'}>
      {/* ECharts also applies replaceMerge to layout-only media options. */}
      <CartesianEChart {...resize} ref={chart} option={option} notMerge={combined} replaceMerge={combined ? undefined : ['series']}
        frameActions onEvents={events} exportConfig={exportConfig}
        ariaLabel={combined ? '物种与 KO PCA 合图' : `${title}配对样本散点图`} showDataTable={false}
        style={{ height: 'var(--joint-ordination-height, 338px)' }} />
    </div>
  </CollapsibleResultSection>;
}

function JointScatterPair({ data, context, activeSample, onApplySamples, onSampleSelect, onOpenSampleAnalysis, combined, onLayoutChange, busy }) {
  const { runKey, methods } = context;
  const { colorBlindFriendly } = useColorVision();
  const preferences = useChartStylePreferences('joint-pca');
  const [colorBy, setColorBy] = useState('group');
  const [aligned, setAligned] = useState(false);
  const [brushPlot, setBrushPlot] = useState(null);
  const [draft, setDraft] = useState(EMPTY);
  const [hovered, setHovered] = useState(null);
  const [clearEpoch, incrementClearEpoch] = useState(0);
  const brushSource = useRef(null);
  const selectionEnabled = preferences.values.selectionEnabled !== false;
  const showSampleLabel = preferences.values.showSampleLabel !== false;
  const { adSymbol, ncSymbol, pointOpacity = PCA_POINT_OPACITY.defaultValue } = preferences.values;
  const symbols = useMemo(() => resolvePcaSymbols(adSymbol, ncSymbol), [adSymbol, ncSymbol]);
  const groupPaletteField = useMemo(() => {
    const { AD, NC } = colorBlindFriendly ? COLORBLIND_GROUP_COLORS : GROUP_COLORS;
    return { ...AD_NC_PALETTE_FIELD, key: 'groupPalette', options: [
      { value: 'global', label: '跟随全局色盲友好设置', shortLabel: '跟随全局', colors: [AD, NC] },
      ...AD_NC_PALETTES,
    ] };
  }, [colorBlindFriendly]);
  const paletteField = colorBy === 'batch' ? BATCH_PALETTE_FIELD : groupPaletteField;
  const palette = paletteField.options.find(option => option.value === preferences.values[paletteField.key]) || paletteField.options[0];
  const style = useMemo(() => ({ colorBy, colors: palette.colors, activeSample, selectionEnabled, showSampleLabel, symbols, pointOpacity }),
    [colorBy, palette.colors, activeSample, selectionEnabled, showSampleLabel, symbols, pointOpacity]);
  const points = data.species.points;
  const lookup = useMemo(() => new Map(points.map(point => [point.sampleCode, point])), [points]);
  const speciesPanel = useMemo(() => ({ title: '物种 PCA', result: data.species }), [data.species]);
  const koPanel = useMemo(() => aligned && data.alignedKo
    ? { title: 'KO PCA（坐标已对齐）', result: { points: data.alignedKo, aligned: true } }
    : { title: 'KO PCA', result: data.ko }, [aligned, data.alignedKo, data.ko]);
  const highlighted = useMemo(() => new Set([hovered, ...draft].filter(Boolean)), [hovered, draft]);
  const active = selectionEnabled ? lookup.get(activeSample) : undefined;
  const previewCounts = useMemo(() => draft.reduce((counts, id) => {
    const group = lookup.get(id)?.group;
    if (group) counts[group] = (counts[group] || 0) + 1;
    return counts;
  }, {}), [draft, lookup]);
  const clear = () => {
    brushSource.current = null;
    setBrushPlot(null);
    setDraft(EMPTY);
    incrementClearEpoch(epoch => epoch + 1);
  };
  const startBrush = id => {
    if (brushPlot === id) {
      setBrushPlot(null);
      return;
    }
    if (brushSource.current !== id) clear();
    brushSource.current = id;
    setBrushPlot(id);
  };
  const preview = useCallback((id, codes) => {
    if (brushSource.current === id) setDraft([...new Set(codes)].sort());
  }, []);
  const applyPreview = () => {
    if (draft.length === 1) onSampleSelect?.(draft[0]);
    else onApplySamples(draft);
    clear();
  };
  const selectPoint = useCallback(code => {
    if (!selectionEnabled) return;
    setHovered(null);
    onSampleSelect?.(code === activeSample ? null : code);
  }, [activeSample, onSampleSelect, selectionEnabled]);
  const changeLayout = nextCombined => {
    if (nextCombined === combined) return;
    brushSource.current = null;
    setBrushPlot(null);
    setHovered(null);
    onLayoutChange(nextCombined);
  };
  const changeStyle = (key, value) => {
    if (key === 'colorBy' || key === 'aligned') {
      clear();
      if (key === 'colorBy') setColorBy(value);
      else setAligned(value);
      return;
    }
    if (key === 'selectionEnabled' && !value && activeSample) onSampleSelect?.(null);
    preferences.update(key, value);
  };
  const plotProps = { runKey, style, onBrush: preview, onStartBrush: startBrush,
    onHover: setHovered, onSelect: selectPoint, highlighted, clearEpoch };

  const showBrushControls = Boolean(brushPlot || draft.length);
  const canApplyBrush = draft.length >= 2 || (draft.length === 1 && selectionEnabled);
  return <ChartFrame title="配对样本概览" layout="document">
    <CollapsibleResultSection primary title="PCA 对照" className="joint-ordination__result"
      controls={<SegmentedControl compact className="joint-ordination-layout" role="group" aria-label="PCA 图形布局">
        <button type="button" aria-pressed={!combined} onClick={() => changeLayout(false)}>分图</button>
        <button type="button" aria-pressed={combined} onClick={() => changeLayout(true)}>合图</button>
      </SegmentedControl>}
      actions={<WorkspaceSlot name="style"><ChartStyleToolbar compact
        fields={[COLOR_FIELD, paletteField, ...(data.alignedKo ? [ALIGN_FIELD] : [])]}
        values={{ colorBy, aligned, [paletteField.key]: palette.value }} onChange={changeStyle}
        onReset={() => { clear(); setColorBy('group'); setAligned(false); preferences.reset(); }}>
        <JointPointShapeControl symbols={symbols} colors={colorBy === 'group' ? palette.colors : undefined} onChange={changeStyle} />
        <JointPcaOpacityControl value={pointOpacity} onChange={changeStyle} />
        <JointPcaSampleControl points={points} value={active?.sampleCode || ''} selectionEnabled={selectionEnabled}
          showSampleLabel={showSampleLabel} onChange={changeStyle} onSelect={onSampleSelect} />
      </ChartStyleToolbar></WorkspaceSlot>}>
    <div className="joint-ordination">
      <div className="joint-ordination__context">
        <ChartContextBar inline label="图形与方法" summary={<>
          <strong>{data.sampleCount} 个配对样本</strong>
          <span>AD {data.groupCounts?.AD || 0} · NC {data.groupCounts?.NC || 0}</span>
          {active && <span className="joint-ordination__sample">{active.sampleCode} · {active.group} · {batchLabel(active.batch)}</span>}
        </>}>
          <p>在物种与 KO 的主成分图中对照同一样本。AD 组使用{PCA_SYMBOL_LABELS[symbols.AD]}，NC 组使用{PCA_SYMBOL_LABELS[symbols.NC]}。开启选中样本后，两个面板按样本编号联动，再次点击同一点可取消选中。</p>
          {Number.isFinite(data.alignment) && <p>Procrustes 相似度 {data.alignment.toFixed(3)}（0–1）。对齐后的 KO 坐标保留自身得分尺度。</p>}
          {methods?.ordination && <p>{methods.ordination}</p>}
          {methods?.alignment && <p>{methods.alignment}</p>}
        </ChartContextBar>
        {active && <JointSampleAnalysis key={active.sampleCode} context={context} sampleCode={active.sampleCode} onOpen={onOpenSampleAnalysis} />}
      </div>
      {showBrushControls && <div className="joint-aux-toolbar joint-ordination__brush">
        <span role="status" className="joint-aux-note">{draft.length ?
          `已框选 ${draft.length} 个样本 · AD ${previewCounts.AD || 0} · NC ${previewCounts.NC || 0}` : '在图中拖动鼠标框选样本。'}
          {draft.length === 1 && !selectionEnabled && ' · 至少框选 2 个样本可应用范围'}</span>
        <button type="button" className="analysis-button" onClick={clear}>清除框选</button>
        <button type="button" className="analysis-button analysis-button--primary" disabled={busy || !canApplyBrush}
          onClick={applyPreview}>{draft.length === 1 && selectionEnabled ? '定位这个样本' : '应用圈选'}</button>
      </div>}
      {combined ? <MatchedPlot key="combined" id="combined" panel={speciesPanel} secondaryPanel={koPanel}
        brushing={brushPlot === 'combined'} {...plotProps} /> : <div className="joint-ordination__plots">
        <MatchedPlot id="species" panel={speciesPanel} brushing={brushPlot === 'species'} {...plotProps} />
        <MatchedPlot id="ko" panel={koPanel} brushing={brushPlot === 'ko'} {...plotProps} />
      </div>}
    </div>
    </CollapsibleResultSection>
  </ChartFrame>;
}

export default function JointOverview({ context, sampleCodes = EMPTY, activeSample, onApplySamples, onSampleSelect, onOpenSampleAnalysis }) {
  const { runKey } = context;
  const [combined, setCombined] = useState(false);
  const result = useQuery({
    queryKey: ['joint', 'ordination', runKey, sampleCodes],
    queryFn: ({ signal }) => fetchJson(`/api/joint/${encodeURIComponent(runKey)}/ordination`, { method: 'POST', body: { sampleCodes }, signal, timeoutMs: 60_000 }),
    enabled: Boolean(runKey),
    staleTime: 5 * 60_000,
  });
  const data = result.data;
  if (!data || result.error) return <ChartFrame title="配对样本概览" layout="document"
    loading={result.isLoading} error={result.error?.message} onRetry={result.refetch} />;
  return <JointScatterPair key={`${runKey}/${sampleCodes.join(',')}`} data={data} context={context} activeSample={activeSample}
    onApplySamples={onApplySamples} onSampleSelect={onSampleSelect} onOpenSampleAnalysis={onOpenSampleAnalysis}
    combined={combined} onLayoutChange={setCombined}
    busy={result.isFetching} />;
}
