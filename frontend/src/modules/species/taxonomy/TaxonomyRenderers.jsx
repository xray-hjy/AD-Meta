import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import TaxonomyEChart from './TaxonomyEChart';
import FloatingTaxonomyLegend from './FloatingTaxonomyLegend';
import { preciseTaxonomy } from './taxonomyExploration';
import { radialTreeLabelLayout, resolveSunburstLayout } from './taxonomyViewportPolicy';

function flattenLegendItems(items) {
  return (items || []).flatMap(item => [
    item,
    ...(item.children || []),
  ]);
}

function buildSunburstExportOption(option, legendItems, hasMergedPhyla, sizePercent, labelsVisible, size = { width: 1400, height: 1000 }) {
  const rows = flattenLegendItems(legendItems);
  const rowHeight = 27;
  const children = [
    {
      type: 'text',
      left: 0,
      top: 0,
      style: { text: '门级占比', fill: '#334155', font: '600 13px sans-serif' },
    },
    {
      type: 'text',
      right: 0,
      top: 0,
      style: { text: '占完整范围总和', fill: '#64748b', font: '600 12px sans-serif', textAlign: 'right' },
    },
    ...rows.flatMap((item, index) => {
      const y = 31 + index * rowHeight;
      const depth = Number(item.depth || 0);
      const ratio = Number(item.ratio || 0);
      return [
        {
          type: 'circle',
          shape: { cx: 7 + depth * 14, cy: y + 6, r: depth ? 4 : 5 },
          style: { fill: item.color || '#94a3b8' },
        },
        {
          type: 'text',
          left: 18 + depth * 14,
          top: y,
          style: {
            text: String(item.name || ''),
            fill: depth ? '#64748b' : '#334155',
            font: `${depth ? 11 : 12}px sans-serif`,
            width: 128 - depth * 14,
            overflow: 'truncate',
            ellipsis: '...',
          },
        },
        {
          type: 'rect',
          shape: { x: 154, y: y + 3, width: 82, height: 6, r: 3 },
          style: { fill: '#eef2f7' },
        },
        {
          type: 'rect',
          shape: { x: 154, y: y + 3, width: Math.max(ratio > 0 ? 2 : 0, Math.min(82, ratio * 82)), height: 6, r: 3 },
          style: { fill: item.color || '#94a3b8' },
        },
        {
          type: 'text',
          right: 0,
          top: y - 1,
          style: {
            text: `${preciseTaxonomy(ratio * 100)}%`,
            fill: '#64748b',
            font: '11px sans-serif',
            textAlign: 'right',
          },
        },
      ];
    }),
  ];
  if (hasMergedPhyla) {
    children.push({
      type: 'text',
      left: 0,
      top: 40 + rows.length * rowHeight,
      style: {
        text: '旭日图中 <1% 的门级合并为 Others；\n列表保留真实占比。',
        fill: '#64748b',
        font: '11px sans-serif',
        lineHeight: 18,
      },
    });
  }

  const chartWidth = Math.max(1, size.width - 360);
  const circle = resolveSunburstLayout({ width: chartWidth, height: size.height, sizePercent, labelsVisible });
  const series = (Array.isArray(option.series) ? option.series : [option.series]).map(item => ({
    ...item,
    center: [chartWidth / 2, size.height / 2],
    radius: [circle.innerRadius, circle.outerRadius],
    levels: item.levels?.map(level => level.label?.position === 'outside'
      ? { ...level, label: { ...level.label, width: circle.labelWidth, show: labelsVisible && circle.labelWidth > 0 } }
      : level),
  }));
  const existingGraphic = option.graphic == null
    ? []
    : Array.isArray(option.graphic) ? option.graphic : [option.graphic];
  return {
    ...option,
    series,
    graphic: [
      ...existingGraphic,
      {
        type: 'group',
        right: 34,
        top: 'middle',
        bounding: 'raw',
        width: 292,
        height: Math.max(120, 72 + rows.length * rowHeight),
        children,
      },
    ],
  };
}

function withExportNote(option, note, width = 1100) {
  if (!note) return option;
  const graphic = option.graphic == null ? [] : Array.isArray(option.graphic) ? option.graphic : [option.graphic];
  return { ...option, graphic: [...graphic, { type: 'text', left: 18, bottom: 10,
    style: { text: note, fill: '#475569', font: '11px sans-serif', width, overflow: 'break', lineHeight: 16 } }] };
}

export function SunburstRenderer({
  chartRef,
  option,
  size,
  sizePercent,
  labelsVisible,
  view,
  onReady,
  onClick,
  onRootToNode,
  legendContent,
  legendItems,
  hasMergedPhyla,
  exportNote,
}) {
  return (
    <div className="taxonomy-sunburst-layout">
      <div className="taxonomy-sunburst-visual">
        <TaxonomyEChart
          key={`sunburst-${view}`}
          ref={chartRef}
          className="taxonomy-chart-surface"
          option={option}
          onChartReady={onReady}
          onEvents={{ click: onClick, sunburstRootToNode: onRootToNode }}
          frameActions
          exportConfig={{
            fileName: `taxonomy-sunburst-${view}`,
            format: 'svg',
            menu: { summary: '按当前分类范围导出旭日图，同时附上门级占比图例。' },
            minWidth: Math.max(1200, size + 360),
            minHeight: Math.max(size, flattenLegendItems(legendItems).length * 27 + 200),
            prepareOption: (exportedOption, context) => withExportNote(buildSunburstExportOption(
              exportedOption,
              legendItems,
              hasMergedPhyla,
              sizePercent,
              labelsVisible,
              context?.size,
            ), exportNote),
          }}
          style={{ width: size, height: size }}
        />
      </div>
      <FloatingTaxonomyLegend>
      <div className="taxonomy-phylum-panel">
        <div className="taxonomy-phylum-panel__header">
          <span>门级占比</span>
          <span>占完整范围总和</span>
        </div>
        <div className="taxonomy-phylum-list">{legendContent}</div>
        {hasMergedPhyla ? (
          <div className="taxonomy-phylum-note">
            旭日图中 &lt;1% 的门级合并为 Others；列表保留真实占比。
          </div>
        ) : null}
      </div>
      </FloatingTaxonomyLegend>
    </div>
  );
}

export function RadialTreeRenderer({ option, size, onReady, onClick, exportNote }) {
  const captionHeight = 54;
  return (
    <TaxonomyEChart
      className="taxonomy-chart-surface"
      option={option}
      opts={{ renderer: 'svg' }}
      onChartReady={onReady} onEvents={{ click: onClick }}
      frameActions
      exportConfig={{
        fileName: 'taxonomy-radial-tree',
        menu: { summary: '导出当前分类范围的放射树，恢复完整视野并保留节点与标签设置。' },
        format: 'svg', prepareOption: (current, { size: exportSize }) => withExportNote({ ...current,
          series: current.series.map(series => ({
            ...series, zoom: 1, center: undefined, bottom: series.bottom + captionHeight,
            labelLayout: params => radialTreeLabelLayout(params, {
              width: exportSize.width, height: exportSize.height - captionHeight,
            }),
          })) }, exportNote, exportSize.width - 36),
        minWidth: size.width,
        minHeight: size.height + captionHeight,
      }}
      style={size}
    />
  );
}

function interactiveSankeyOption(option) {
  const [series] = option.series;
  if (!option.aria.decal.show || series.emphasis.disabled) return option;

  // ECharts' 'source' copies both color and decal. Redrawing patterned ribbons
  // on every focus change is expensive. Keep patterns on nodes and hovered
  // ribbons, and use the original links for the full-resolution export.
  const colors = new Map(series.data.map(node => [
    node.name, node.itemStyle?.color ?? series.levels[node.depth]?.itemStyle.color,
  ]));
  const links = series.links.map(link => {
    const color = colors.get(link.source);
    if (!color || link.lineStyle?.color) return link;
    return { ...link, lineStyle: { ...link.lineStyle, color } };
  });
  const emphasis = { ...series.emphasis, lineStyle: { color: 'source' } };
  // The separate hover layer only changes fill and opacity, so draw the
  // focused edge in the same pass as the adjacency change to apply its decal.
  return { ...option, hoverLayerThreshold: Number.MAX_SAFE_INTEGER, series: [{ ...series, links, emphasis }] };
}

export function SankeyRenderer({ option, opts, height, constraints, onReady, onClick, exportNote }) {
  const interactiveOption = useMemo(() => interactiveSankeyOption(option), [option]);
  return (
    <div className="taxonomy-sankey-scroll" data-chart-horizontal-scroll tabIndex={0} role="region" aria-label="桑基图画布">
      <TaxonomyEChart
        className="taxonomy-chart-surface taxonomy-chart-surface--sankey"
        option={interactiveOption}
        opts={opts}
        autoResize={false}
        onChartReady={onReady}
        onEvents={{ click: onClick }}
        frameActions
        exportConfig={{
          fileName: 'taxonomy-sankey',
          title: '导出完整桑基图',
          menu: { summary: '导出当前分类范围的完整桑基图，连线保持丰度比例。' },
          format: 'png', prepareOption: current => withExportNote({
            ...current, series: [{ ...current.series[0], links: option.series[0].links }],
          }, exportNote),
          pixelRatio: 2,
          minWidth: constraints.minWidth,
          minHeight: height,
          maxWidth: constraints.maxWidth,
        }}
        style={{
          width: constraints.width,
          height,
        }}
      />
    </div>
  );
}

export function TreemapRenderer({ option, size, onReady, onClick, exportNote, leafFocusName, onReturn, returnHighlight }) {
  const [chart, setChart] = useState(null);
  const highlightRef = useRef(null);
  const returnHighlightId = returnHighlight?.id;

  useLayoutEffect(() => {
    if (!chart || chart.isDisposed() || !returnHighlightId) return undefined;
    const outline = highlightRef.current;
    const positionOutline = () => {
      const data = chart.getModel().getSeriesByIndex(0)?.getData();
      const node = data?.tree.getNodeById(returnHighlightId);
      const layout = node?.getLayout();
      const graphic = node && data.getItemGraphicEl(node.dataIndex);
      outline.hidden = !graphic || !layout?.isInView || layout.invisible;
      if (outline.hidden) return;
      const [left, top] = graphic.transformCoordToGlobal(0, 0);
      Object.assign(outline.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${layout.width}px`,
        height: `${layout.height}px`,
      });
    };
    chart.on('finished', positionOutline);
    positionOutline();
    return () => {
      if (!chart.isDisposed()) chart.off('finished', positionOutline);
    };
  }, [chart, returnHighlightId]);

  return (
    <div
      className="taxonomy-treemap-panel"
      style={{ width: size.width || '100%', height: size.height }}
    >
      <div className="taxonomy-treemap-canvas">
        <TaxonomyEChart
          className="taxonomy-chart-surface taxonomy-chart-surface--treemap"
          option={option}
          onChartReady={instance => {
            setChart(instance);
            onReady(instance);
          }}
          onEvents={{ click: onClick }}
          frameActions
          exportConfig={{
            fileName: 'taxonomy-treemap',
            menu: { summary: '按当前分类范围和样式导出矩形树图。' },
            format: 'svg', prepareOption: current => withExportNote(current, exportNote),
            minWidth: 1200,
            minHeight: size.height,
          }}
          style={{ width: '100%', height: '100%' }}
        />
        {leafFocusName ? <button type="button" className="taxonomy-treemap-leaf-return"
          style={{ top: option.series[0].top, left: option.series[0].left }}
          aria-label={`返回上一级，当前分类 ${leafFocusName}`} title="返回上一级" onClick={onReturn}>
          <span aria-hidden="true">‹</span>
          <span className="taxonomy-treemap-leaf-return__name">{leafFocusName}</span>
        </button> : null}
        {returnHighlightId ? <div ref={highlightRef} key={returnHighlightId}
          className="taxonomy-treemap-return-highlight" data-taxon-id={returnHighlightId} hidden aria-hidden="true">
          <span className="taxonomy-treemap-return-highlight__label">
            <span>{'刚才查看 · '}</span>
            <span className="taxonomy-treemap-return-highlight__name">{returnHighlight.name}</span>
          </span>
        </div> : null}
      </div>
    </div>
  );
}
