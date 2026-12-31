import { WorkspaceSlot } from '../../../shared/charts/frame/WorkspaceSlots';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import CartesianEChart from '../../../shared/charts/echarts/CartesianEChart';
import useEChartContainerResize from '../../../shared/charts/echarts/useEChartContainerResize';
import ChartViewport from '../../../shared/charts/viewport/ChartViewport';
import ChartEvidencePicker from '../../../analysis/evidence-links/ChartEvidencePicker';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import ClientDataTable from '../../../shared/data-display/ClientDataTable';
import ResultAction from '../../../shared/data-display/ResultAction';
import ChartSupplement from '../../../shared/charts/frame/ChartSupplement';
import { boxplotRanges, boxplotTable, buildBoxplotView, facetHeight, facetLayout, formatAbundance, outsidePoints } from './boxplotView';
import './boxplot-view.css';
import { getBoxplotReviewData } from './boxplotReviewApi';
import { buildReviewFiles } from './boxplotResearch';
import { downloadChartArchive } from '../../../shared/charts/export/chartExport';
import BoxplotResearchPanel from './BoxplotResearchPanel';
import useChartStylePreferences from '../../../shared/charts/appearance/useChartStylePreferences';
import { adNcPaletteControl, applyAdNcPalette, isAdNcGroup, resolveAdNcPalette } from '../../../shared/charts/palettes/adNcPalettes';
import { GROUP_COLORS } from '../../../shared/charts/palettes/groupPalette';
import BoxplotFacetSurface from './BoxplotFacetSurface';
import BoxplotFacetDialog from './BoxplotFacetDialog';
import BoxplotFeatureLookup from './BoxplotFeatureLookup';

function FeatureName({ full, short }) {
  if (!short || short === full) return <div className="boxplot-feature-name">{full}</div>;
  return <details className="boxplot-feature-name">
    <summary title={full}>{short}</summary>
    <div>{full}</div>
  </details>;
}

const BOXPLOT_STYLE = { key: 'species-boxplot', pointLabel: '离群点',
  pointDescription: '显示或隐藏箱须范围外的离群样本点；不改变箱线统计', formatValue: formatAbundance };

const FALLBACK_SERIES = [
  { key: 'AD', label: 'AD', color: GROUP_COLORS.AD },
  { key: 'NC', label: 'NC', color: GROUP_COLORS.NC },
];

const DEFAULT_TRANSFORMS = [
  { key: 'raw', label: '输入丰度', formula: 'x' },
  { key: 'sqrt', label: 'sqrt(丰度)', formula: 'sqrt(max(x, 0))' },
  { key: 'log', label: 'log10(丰度 + 1)', formula: 'log10(max(x, 0) + 1)' },
];

function normalizeOutlierPoints(points, values) {
  if (Array.isArray(points)) {
    return points.map(point => ({
      sample: point?.sample ? String(point.sample) : null,
      value: Number(point?.value ?? 0),
    }));
  }
  return Array.isArray(values)
    ? values.map(value => ({ sample: null, value: Number(value) }))
    : [];
}

function summary(box, outliers, outlierPoints) {
  return {
    box: Array.isArray(box) ? box : null,
    outliers: Array.isArray(outliers) ? outliers : [],
    outlierPoints: normalizeOutlierPoints(outlierPoints, outliers),
  };
}

function normalizeBoxplot(data) {
  if (Array.isArray(data?.series) && data.items?.some(item => item.values)) {
    return {
      series: data.series,
      items: data.items,
      transforms: Array.isArray(data.valueTransforms) && data.valueTransforms.length
        ? data.valueTransforms
        : DEFAULT_TRANSFORMS,
      defaultTransform: data.defaultValueTransform || 'log',
      transformNote: data.valueTransformNote || '',
    };
  }
  const items = Array.isArray(data?.items) ? data.items.map(item => ({
    featureId: item.featureId || item.fullName,
    fullName: item.fullName,
    shortName: item.shortName,
    total: item.total,
    detectedInScope: item.detectedInScope !== false,
    groupStats: item.groupStats,
    values: {
      AD: {
        raw: summary(item.adBox, item.adOutliers, item.adOutlierPoints),
        sqrt: summary(item.adSqrtBox || item.adBox, item.adSqrtOutliers, item.adSqrtOutlierPoints),
        log: summary(item.adLogBox || item.adBox, item.adLogOutliers, item.adLogOutlierPoints),
      },
      NC: {
        raw: summary(item.ncBox, item.ncOutliers, item.ncOutlierPoints),
        sqrt: summary(item.ncSqrtBox || item.ncBox, item.ncSqrtOutliers, item.ncSqrtOutlierPoints),
        log: summary(item.ncLogBox || item.ncBox, item.ncLogOutliers, item.ncLogOutlierPoints),
      },
    },
  })) : [];
  return {
    series: FALLBACK_SERIES,
    items,
    transforms: data?.valueTransforms || DEFAULT_TRANSFORMS,
    defaultTransform: data?.defaultValueTransform || 'log',
    transformNote: data?.valueTransformNote || '数值变换仅用于箱线图展示，不改变已选对象。',
  };
}

function visibleItemCount(width, total) {
  if (!total) return 0;
  const estimated = Math.floor((Math.max(width, 720) - 110) / 112);
  return Math.min(total, Math.max(8, Math.min(15, estimated)));
}

function BoxPlot({ data, featureLabel = '物种', featureSelectionConfig = {}, groupCounts = {}, projection = null, paletteControl, featureLookup }) {
  const hostRef = useRef(null);
  const chartRef = useRef(null);
  const reviewCacheRef = useRef(null);
  const normalized = useMemo(() => normalizeBoxplot(data), [data]);
  const available = normalized.items;
  const [transformKey, setTransformKey] = useState(normalized.defaultTransform);
  const resize = useEChartContainerResize();
  const [width, setWidth] = useState(1100);
  const [view, setView] = useState('facets');
  const [axisMode, setAxisMode] = useState('independent');
  const [focus, setFocus] = useState(false);
  const [offset, setOffset] = useState(0);
  const [pageSizeChoice, setPageSizeChoice] = useState('auto');
  const [exportScope, setExportScope] = useState('page');
  const [includeReview, setIncludeReview] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState(null);
  const [detail, setDetail] = useState(null);
  const [locating, setLocating] = useState(null);
  const stylePreferences = useChartStylePreferences(BOXPLOT_STYLE.key);
  const warningThreshold = Number(featureSelectionConfig?.warningThreshold) || 30;
  const strongWarningThreshold = Number(featureSelectionConfig?.strongWarningThreshold) || 100;
  const itemIdentity = available.map(item => item.featureId || item.fullName).join('|');

  useEffect(() => {
    if (normalized.transforms.some(item => item.key === normalized.defaultTransform)) {
      setTransformKey(normalized.defaultTransform);
    }
  }, [itemIdentity, normalized.defaultTransform, normalized.transforms]);

  useEffect(() => {
    const element = hostRef.current;
    if (!element) return undefined;
    const update = nextWidth => { if (nextWidth > 0) setWidth(Math.round(nextWidth)); };
    update(element.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(entries => {
      const entry = entries[0];
      update(entry?.contentRect?.width || element.clientWidth);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [available.length]);

  const activeTransform = normalized.transforms.find(item => item.key === transformKey)
    || normalized.transforms[0]
    || DEFAULT_TRANSFORMS[0];

  useEffect(() => { setOffset(0); }, [itemIdentity]);

  const palettePreferences = useChartStylePreferences(paletteControl ? null : 'species-boxplot-palette');
  const groupPalette = paletteControl ? null : resolveAdNcPalette(palettePreferences.values.palette);
  const series = useMemo(() => {
    const groups = groupPalette ? applyAdNcPalette(normalized.series, groupPalette) : normalized.series;
    return groups.map(group => ({ ...group, label: isAdNcGroup(group) ? group.group || group.key : group.label }));
  }, [normalized.series, groupPalette]);
  const groupControl = series.some(isAdNcGroup)
    ? paletteControl || adNcPaletteControl(palettePreferences, groupPalette) : null;
  const responsive = facetLayout(width);
  const columns = available.length === 1 ? 1 : responsive.columns;
  const pageSize = pageSizeChoice === 'auto' ? responsive.pageSize : Number(pageSizeChoice);
  const pageCount = Math.max(1, Math.ceil(available.length / pageSize));
  const page = Math.min(pageCount, Math.floor(offset / pageSize) + 1);
  const overview = view === 'overview' && available.length > 1;
  const visibleCount = visibleItemCount(width, available.length);
  const pageItems = available.slice((page - 1) * pageSize, page * pageSize);
  const chartHeight = overview ? 'clamp(550px, 54dvh, 660px)' : facetHeight(pageItems.length, columns, width, true);
  const locateFeature = id => {
    const index = available.findIndex(item => String(item.featureId) === id);
    if (index < 0) return;
    setView('facets');
    setOffset(index);
    setLocating(id);
  };
  useEffect(() => {
    if (!locating || overview) return undefined;
    const frame = requestAnimationFrame(() => {
      const card = Array.from(hostRef.current?.querySelectorAll('[data-chart-facet-id]') || [])
        .find(element => element.dataset.chartFacetId === locating);
      card?.scrollIntoView({ block: 'center', behavior: 'instant' });
      card?.querySelector('button')?.focus({ preventScroll: true });
      setLocating(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [locating, overview, page]);
  const unitNote = projection && (!projection.dataSemantics?.abundanceScale || projection.dataSemantics.abundanceScale === 'unknown') ? '输入单位未提供' : '';
  const model = useMemo(() => ({
    available, series, activeTransform, visibleCount, groupCounts,
    view, axisMode, focus, page, pageSize, columns, width, unitNote, featureLabel,
  }), [available, series, activeTransform, visibleCount, groupCounts, view, axisMode, focus, page, pageSize, columns, width, unitNote, featureLabel]);
  const ranges = useMemo(() => boxplotRanges(available, series, activeTransform.key,
    overview ? 'shared' : axisMode, focus), [available, series, activeTransform.key, overview, axisMode, focus]);
  const option = useMemo(() => buildBoxplotView({ ...model, embedded: true }, ranges), [model, ranges]);
  const outside = useMemo(() => focus
    ? available.flatMap((item, index) => outsidePoints(item, series, activeTransform.key, ranges[index])) : [],
    [available, series, activeTransform.key, ranges, focus]);
  const names = useMemo(() => new Map(available.map(item => [item.fullName || item.shortName, item.shortName])), [available]);
  const tableModel = useMemo(() => {
    const table = boxplotTable(available, series, activeTransform, ranges, featureLabel);
    return { ...table, columns: table.columns.map(column => column.key === 'feature'
      ? { ...column, label: featureLabel + "名称", format: value => <FeatureName full={value} short={names.get(value)} /> }
      : column) };
  }, [available, series, activeTransform, ranges, names, featureLabel]);
  const canReview = Boolean(projection?.projectionKey && projection.projectionRequest);
  const reviewFiles = useCallback(async (sourceOption, output) => {
    if (!canReview) throw new Error('当前结果未提供精确导出参数，请重新计算图表。');
    if (reviewCacheRef.current?.key !== projection.projectionKey) {
      const promise = getBoxplotReviewData(projection.runKey, projection.artifactKey,
        { ...projection.projectionRequest, projectionKey: projection.projectionKey });
      reviewCacheRef.current = { key: projection.projectionKey, promise };
      promise.catch(() => {
        if (reviewCacheRef.current?.promise === promise) reviewCacheRef.current = null;
      });
    }
    const review = await reviewCacheRef.current.promise;
    return buildReviewFiles(projection, model, review, sourceOption, output);
  }, [canReview, projection, model]);
  const downloadReview = async () => {
    setDownloadStatus({ busy: true, message: '正在读取当前图表对应的逐样本数据…' });
    try {
      const sourceOption = chartRef.current?.getEchartsInstance?.()?.getOption?.() || {};
      const files = await reviewFiles(sourceOption, { kind: 'data-only', exportScope: 'all-selected', format: 'csv+json' });
      downloadChartArchive(files, `${featureLabel}-boxplot-review-${projection.projectionKey.slice(0, 12)}`);
      setDownloadStatus({ busy: false, message: '全部已选对象的复核数据已下载' });
    } catch (error) {
      setDownloadStatus({ busy: false, error: true, message: error.message || '下载失败，请重试' });
    }
  };
  const multipleRankBatches = projection?.projection?.rankedDisplay?.pageCount > 1;
  const exportConfig = useMemo(() => {
    const fileName = `${featureLabel}-boxplot-${activeTransform.key}-${overview ? 'overview' : axisMode}-${focus ? 'focus' : 'full'}`;
    const bundled = includeReview && canReview;
    const exportAllPages = !overview && exportScope === 'all';
    const canSelectPages = !overview && available.length > 1;
    const settingsContent = (canSelectPages || canReview) ? <>
      {canSelectPages && <label className="chart-export-field">导出内容
        <select aria-label="箱线图导出内容" value={exportScope} onChange={event => setExportScope(event.target.value)}>
          <option value="page">当前页图形</option><option value="all">{multipleRankBatches ? '当前排名批次全部分面 ZIP' : '全部分面 ZIP'}</option>
        </select>
      </label>}
      {canReview && <label className="chart-image-export__check">
        <input type="checkbox" checked={includeReview} onChange={event => setIncludeReview(event.target.checked)} />
        附带复核数据 ZIP
      </label>}
    </> : null;
    const common = { format: 'svg', pixelRatio: 2, title: '导出箱线图',
      ...(bundled ? { attachments: ({ sourceOption, pages, format }) => reviewFiles(sourceOption,
        { kind: 'figure-and-data', exportScope: overview || exportScope === 'all' ? 'all-selected' : 'current-page',
          format, exportedPages: pages }) } : {}),
    };
    const menu = {
      settingsContent,
      downloadLabel: bundled ? '下载图像与复核数据 ZIP' : exportAllPages ? (multipleRankBatches ? '下载当前批次分面 ZIP' : '下载全部分面 ZIP') : undefined,
      summary: overview ? '导出全部已选物种的总览，保留当前尺度和样式。'
        : exportAllPages ? (multipleRankBatches ? 'ZIP 包含当前排名批次的全部分面。' : '自动尺寸按各分页的内容计算，ZIP 包含全部分面。')
          : '导出当前页分面，保留尺度、纵轴范围和样式。',
    };
    if (overview) return { ...common, menu, fileName, fullDataZoom: true,
      widthPerCategory: 112, horizontalPadding: 180, maxWidth: 14000,
      pageMetadata: { sourcePage: 1, pageSize: available.length, view: 'overview', featureIds: available.map(item => String(item.featureId)) },
      buildOption: ({ size }) => buildBoxplotView({ ...model, width: size.width, visibleCount: available.length }, ranges),
    };
    const settings = (exportPage, exportPageSize, columns) => {
      const count = Math.min(exportPageSize, available.length - (exportPage - 1) * exportPageSize);
      const exportWidth = columns === 2 ? 1100 : 640;
      const height = facetHeight(count, columns, exportWidth);
      return { fileName: `${fileName}-page-${exportPage}`, minWidth: exportWidth, maxWidth: exportWidth,
        minHeight: height, maxHeight: height,
        pageMetadata: { sourcePage: exportPage, pageSize: exportPageSize, columns, view: 'facets',
          featureIds: available.slice((exportPage - 1) * exportPageSize, exportPage * exportPageSize).map(item => String(item.featureId)) },
        buildOption: ({ size }) => buildBoxplotView({ ...model, page: exportPage, pageSize: exportPageSize, columns, width: size.width }, ranges),
      };
    };
    const first = exportAllPages ? settings(1, 6, 2) : settings(page, pageSize, columns);
    const facetColumns = exportAllPages ? 2 : columns;
    const facetMenu = { ...menu, minimumSize: {
      width: facetColumns === 2 ? 720 : 640,
      // A one-column layout adds vertical space to wrap its heading.
      height: first.minHeight,
    } };
    return exportAllPages ? {
      ...common, menu: facetMenu, fileName: `${fileName}-all-facets`,
      pages: Array.from({ length: Math.ceil(available.length / 6) }, (_, index) => settings(index + 1, 6, 2)),
    } : { ...common, ...first, menu: facetMenu };
  }, [featureLabel, activeTransform.key, overview, axisMode, focus, model, ranges, available, exportScope, page, pageSize, columns, multipleRankBatches,
    includeReview, canReview, reviewFiles]);

  const viewGuide = [
    overview ? '总览采用共享纵轴，可拖动滑块浏览。' : available.length === 1 ? `同一${featureLabel}的各组共用纵轴。`
      : axisMode === 'independent' ? '各物种独立定标。同一分面内可比较各组，跨分面请以刻度为准。'
        : '所有物种及分页使用相同纵轴，可比较跨物种丰度。',
    available.length > strongWarningThreshold ? '分面仅绘制当前页，导出可选择全部分面。'
      : available.length > warningThreshold ? '可分页浏览物种，或切换共享纵轴总览。' : null,
    normalized.transformNote,
  ].filter(Boolean).join(' ');
  const undetectedCount = available.filter(item => item.detectedInScope === false).length;
  const openFacet = (item, trigger) => setDetail({ item, trigger, model, transforms: normalized.transforms,
    style: stylePreferences.values, styleConfig: BOXPLOT_STYLE, paletteControl: groupControl });

  return (
    <div ref={hostRef} className="chart-plain boxplot-chart">
      <div className="boxplot-settings" role="group" aria-label="箱线图设置">
        <div className="boxplot-view-controls">
          <div className="boxplot-view-controls__field">
            <span>数值变换</span>
            <SegmentedControl compact className="boxplot-chart__transforms" role="group" aria-label="数值变换">
              {normalized.transforms.map(transform => (
                <button
                  type="button"
                  key={transform.key}
                  className={`chart-chip ${activeTransform.key === transform.key ? 'chart-chip--active' : ''}`}
                  aria-pressed={activeTransform.key === transform.key}
                  onClick={() => setTransformKey(transform.key)}
                  title={transform.formula || transform.label}
                >
                  {transform.label}
                </button>
              ))}
            </SegmentedControl>
          </div>
          {available.length > 1 ? <SegmentedControl compact role="group" aria-label="展示方式">
            {[['facets', '物种分面'], ['overview', '共享纵轴总览']].map(([key, label]) => <button type="button" key={key}
              className={`chart-chip ${view === key ? 'chart-chip--active' : ''}`} aria-pressed={view === key}
              onClick={() => setView(key)}>{label}</button>)}
          </SegmentedControl> : featureLabel === '物种' && <span>单物种：组间共用纵轴</span>}
          {!overview && available.length > 1 ? <label>分面纵轴 <StyledSelect aria-label="分面纵轴" value={axisMode} onChange={event => setAxisMode(event.target.value)}>
            <option value="independent">各物种独立</option><option value="shared">所有物种统一</option>
          </StyledSelect></label> : null}
          <label>视野 <StyledSelect aria-label="箱线图视野" value={focus ? 'focus' : 'full'} onChange={event => setFocus(event.target.value === 'focus')}>
            <option value="full">完整范围</option><option value="focus">主体分布放大</option>
          </StyledSelect></label>
          {!overview && available.length > 1 ? <label>每页 <StyledSelect aria-label="每页物种数" value={pageSizeChoice}
            onChange={event => setPageSizeChoice(event.target.value)}>
            <option value="auto">自动 · {responsive.pageSize} 个</option>{[2, 4, 6].map(count => <option key={count} value={count}>{count} 个</option>)}
          </StyledSelect></label> : null}
          {focus ? <button type="button" className="analysis-button" onClick={() => setFocus(false)}>恢复完整范围</button> : null}
          {!overview && pageCount > 1 ? <div className="boxplot-pagination">
            <span aria-live="polite">本页 {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, available.length)} / {available.length} 个{featureLabel}</span>
            <PaginationControls compact page={page} pageCount={pageCount} onPageChange={next => setOffset((next - 1) * pageSize)} ariaLabel="物种分面分页" />
          </div> : null}
        </div>
        {undetectedCount || focus ? <div className="boxplot-display-status" role="status">
          {undetectedCount ? <span>{undetectedCount} 个{featureLabel}未检出</span> : null}
          {focus ? <span>视野外共 {outside.length} 个离群样本点
            {ranges.some(range => range.focusFallback) ? ' · 箱须均为零的分面保留完整范围' : ''}</span> : null}
        </div> : null}
      </div>
      {featureLookup && projection?.runKey && projection.artifactKey && projection.scope
        ? <WorkspaceSlot name="filters"><BoxplotFeatureLookup triggerRef={featureLookup.triggerRef} projection={projection} items={available}
          featureLookup={featureLookup} onLocate={locateFeature} /></WorkspaceSlot>
        : featureLabel === '物种' && <ChartEvidencePicker items={available} />}
      {available.length && normalized.series.length ? (
        <BoxplotFacetSurface items={overview ? [] : pageItems} width={width} columns={columns} onOpen={openFacet}>
          <ChartViewport variant="data" minHeight={chartHeight} preferredHeight={chartHeight} maxHeight={chartHeight}>
            <CartesianEChart
              {...resize}
              ref={chartRef}
              option={option}
              ariaLabel={`${featureLabel}箱线图，${overview ? '共享纵轴总览' : `第 ${page} 页分面`}，${activeTransform.label}，${focus ? '主体分布放大，有视野外数据时请查看明细' : '完整范围'}`}
              boxStyleConfig={{ ...BOXPLOT_STYLE, paletteControl: groupControl }}
              stylePreferences={stylePreferences}
              dataTableModel={tableModel}
              exportConfig={exportConfig}
              frameActions
              notMerge
              opts={{ renderer: 'canvas' }}
              style={{ width: '100%', height: '100%' }}
            />
          </ChartViewport>
        </BoxplotFacetSurface>
      ) : (
        <div className="placeholder"><p>当前选择没有可展示的{featureLabel}</p></div>
      )}
      {focus && outside.length ? <ChartSupplement>
        <ResultAction title="查看视野外样本" summary={`${outside.length} 个点 · 全部已选${featureLabel}`} className="result-section--table">
          <ClientDataTable rows={outside} ariaLabel="视野外离群样本，可滚动" renderRow={(point, index) => <tr key={index}>
            <td><FeatureName full={point.feature} short={names.get(point.feature)} /></td><td>{point.group}</td><td>{point.sample}</td><td>{formatAbundance(point.value)}</td>
            <td>{point.direction}</td><td>{formatAbundance(point.min)}–{formatAbundance(point.max)}</td>
          </tr>}><thead><tr>{['完整名称', '组别', '样本编号', activeTransform.label, '方向', '视野范围'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead></ClientDataTable>
        </ResultAction>
      </ChartSupplement> : null}
      {available.length ? <BoxplotResearchPanel model={model} projection={projection} onDownload={downloadReview} downloadStatus={downloadStatus} viewGuide={viewGuide} /> : null}
      {detail && <BoxplotFacetDialog snapshot={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

export default BoxPlot;
