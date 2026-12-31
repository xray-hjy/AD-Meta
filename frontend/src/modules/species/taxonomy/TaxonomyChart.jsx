import { WorkspaceSlot } from '../../../shared/charts/frame/WorkspaceSlots';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as Slider from '@radix-ui/react-slider';
import TaxonomyViewport from './TaxonomyViewport';
import EChartPageNavigation from '../../../shared/charts/echarts/EChartPageNavigation';
import { navigatePageChart, pageChartGeometry } from '../../../shared/charts/viewport/pageChartGeometry';
import ZoomableChartViewport from '../../../shared/charts/viewport/ZoomableChartViewport';
import useEChartNavigationPreview from '../../../shared/charts/echarts/useEChartNavigationPreview';
import { TAXONOMY_SANKEY_ID } from './taxonomySankeyLayout';
import {
  RadialTreeRenderer,
  SankeyRenderer,
  SunburstRenderer,
  TreemapRenderer,
} from './TaxonomyRenderers';
import useAvailableViewport from '../../../shared/charts/viewport/useAvailableViewport';
import {
  autoTaxonomyHeight,
  getTaxonomyViewportPolicy,
  RADIAL_TREE_LABEL_FONT_SIZE,
  RADIAL_TREE_LABEL_LINE_HEIGHT,
  radialTreeLabelLayout,
  resolveRadialTreeLayout,
  resolveSankeyCanvasConstraints,
  resolveSankeyDevicePixelRatio,
  resolveSankeyCanvasHeight,
  resolveSunburstLayout,
  resolveTreemapCanvasSize,
  SUNBURST_LABEL_DISTANCE,
} from './taxonomyViewportPolicy';
import { useColorVision } from '../../../shared/accessibility/ColorVisionContext';
import { escapeTooltipText } from '../../../shared/lib/tooltipHtml';
import { ALL_OTHER, preciseTaxonomy, radialTaxonomyModel, taxonomyIndex, taxonomySemantics, taxonomyTooltip, taxonomyValueFacts, taxonomyValueLines, withoutTaxonomyLabels } from './taxonomyExploration';
import { ZoomIcon } from '../../../shared/charts/viewport/ChartZoomControls';
import { ChartStyleControl } from '../../../shared/charts/appearance/ChartStyleToolbar';
import useChartStylePreferences from '../../../shared/charts/appearance/useChartStylePreferences';
import ChartSupplement from '../../../shared/charts/frame/ChartSupplement';
import ResultAction from '../../../shared/data-display/ResultAction';
import DataTableViewport from '../../../shared/data-display/DataTableViewport';
import PaginationControls from '../../../shared/data-display/PaginationControls';
import '../../../shared/charts/viewport/chart-zoom.css';
import './taxonomy-exploration.css';

const TREE_CAMERA_INSETS = { left: 0, top: 0 };
const RADIAL_TREE_INSETS = { left: 8, top: 2 };
const RADIAL_TREE_BOTTOM_INSET = 80;
const RADIAL_TREE_OVERLAY_HEIGHT = 66;
const MIN_MANUAL_HEIGHT = 760;
const SANKEY_VERTICAL_HEIGHT_PRESETS = [1080, 1440, 1680];
const MAX_MANUAL_HEIGHT = 2400;
const DEFAULT_SUNBURST_SIZE = 85;
const TREEMAP_RETURN_HIGHLIGHT = {
  key: 'highlightOnReturn',
  type: 'switch',
  label: '返回时高亮',
  description: '返回上一级时短暂标出刚才查看的分类块',
};

const SUNBURST_COLORS = [
  '#3B82F6',
  '#06B6D4',
  '#22C55E',
  '#FACC15',
  '#FB923C',
  '#F43F5E',
  '#A78BFA',
  '#14B8A6',
  '#F472B6',
  '#84CC16',
];

const TREEMAP_PHYLUM_COLORS = new Map([
  ['Firmicutes', '#3B82F6'],
  ['Bacteroidetes', '#06B6D4'],
  ['Bacteroidota', '#06B6D4'],
  ['Actinobacteria', '#22C55E'],
  ['Proteobacteria', '#FACC15'],
  ['Verrucomicrobia', '#FB923C'],
  ['Fusobacteria', '#F43F5E'],
  ['Synergistetes', '#A78BFA'],
  ['Euryarchaeota', '#14B8A6'],
  ['Other phyla', '#94A3B8'],
]);
const TREEMAP_OTHER_LABELS = {
  phylum: '其他门',
  class: '其他纲',
  genus: '其他属',
  species: '其他物种',
};

const SANKEY_LEVELS = [
  { color: '#3B82F6' },
  { color: '#14B8A6' },
  { color: '#F97316' },
  { color: '#A855F7' },
  { color: '#EC4899' },
];
const SANKEY_LABEL_ROW_HEIGHT = 18;
const SANKEY_VERTICAL_PADDING = 160;
const PHYLUM_MERGE_RATIO = 0.01;
const SUNBURST_MERGED_PHYLA = 'Others';
const SUNBURST_MERGED_PHYLA_COLOR = '#94a3b8';
const SUNBURST_MERGED_PHYLA_ID = 'taxonomy-merged-others';
const TAXONOMY_STATIC_DECALS = [
  {
    symbol: 'rect',
    dashArrayX: [1, 0],
    dashArrayY: [4, 3],
    rotation: -Math.PI / 4,
    color: 'rgba(15, 23, 42, 0.28)',
  },
  {
    symbol: 'circle',
    symbolSize: 1.5,
    dashArrayX: [[1, 3]],
    dashArrayY: [2, 4],
    color: 'rgba(15, 23, 42, 0.3)',
  },
  {
    symbol: 'rect',
    dashArrayX: [1, 0],
    dashArrayY: [3, 4],
    rotation: Math.PI / 4,
    color: 'rgba(15, 23, 42, 0.26)',
  },
];

function resizeChartToContainer(chart) {
  if (chart?.isDisposed?.()) return;
  const container = chart?.getDom?.();
  if (!container) return;
  const width = Math.floor(container.clientWidth);
  const height = Math.floor(container.clientHeight);
  if (width <= 0 || height <= 0) return;
  chart.resize({ width, height });
}

function hexToRgb(hex) {
  const normalized = hex.replace('#', '');
  const value = parseInt(normalized.length === 3
    ? normalized.split('').map(char => char + char).join('')
    : normalized, 16);
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

function rgbToHex({ r, g, b }) {
  return `#${[r, g, b].map(value => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
}

function mixColor(color, target, amount) {
  const source = hexToRgb(color);
  const dest = hexToRgb(target);
  return rgbToHex({
    r: source.r + (dest.r - source.r) * amount,
    g: source.g + (dest.g - source.g) * amount,
    b: source.b + (dest.b - source.b) * amount,
  });
}

function formatPercent(value) {
  const ratio = Number(value);
  if (!Number.isFinite(ratio)) return null;
  const percent = ratio * 100;
  return `${percent !== 0 && Math.abs(percent) < 0.001 ? percent.toExponential(3) : Number(percent.toPrecision(5))}%`;
}

function taxonomySunburstLabel(params, view = 'overview') {
  const depth = Math.max((params.treePathInfo?.length || 1) - 1, 0);
  const ratio = Number(params.data?.ratio ?? 1);
  const name = params.name || '';

  if (view === 'others') {
    if (name === SUNBURST_MERGED_PHYLA) return name;
    if (depth <= 2) return ratio >= 0.02 ? name : '';
    if (depth === 3) return ratio >= 0.06 ? name : '';
    if (depth === 4) return ratio >= 0.1 ? name : '';
    return '';
  }

  if (name.startsWith('Other ')) return ratio >= 0.14 ? name : '';
  if (depth <= 1) return ratio >= 0.08 ? name : '';
  if (depth === 2) return ratio >= 0.12 ? name : '';
  if (depth === 3) return ratio >= 0.18 ? name : '';
  return '';
}

function buildSunburstLevels(view, labelWidth) {
  const insideLabel = {
    show: true,
    position: 'inside',
    rotate: 'radial',
    align: 'center',
  };
  const outsideLabel = {
    show: labelWidth > 0,
    position: 'outside',
    rotate: 'radial',
    distance: SUNBURST_LABEL_DISTANCE,
    color: '#111827',
    fontSize: 10,
    lineHeight: 12,
    width: labelWidth,
    overflow: 'truncate',
    formatter: '{b}',
  };

  if (view === 'others') {
    return [
      {},
      {
        label: {
          ...insideLabel,
          color: '#475569',
          fontWeight: 700,
        },
        itemStyle: {
          borderWidth: 1.2,
        },
      },
      { label: insideLabel },
      { label: insideLabel },
      { label: insideLabel },
      { label: outsideLabel },
    ];
  }

  return [
    {},
    { label: insideLabel },
    { label: insideLabel },
    { label: insideLabel },
    { label: outsideLabel },
  ];
}

function buildSankeyData(data) {
  const nodes = [];
  const links = [];
  const depthCounts = new Map();

  function walk(items, parentId = null, depth = 0, path = []) {
    items.forEach((item, index) => {
      const { children, projectionId, ...node } = item;
      const label = node.name || 'Unknown';
      const id = projectionId ?? (parentId ? `${parentId}/${index}` : String(index));
      const labels = [...path, label];
      const value = Number(item.value || 0);
      depthCounts.set(depth, (depthCounts.get(depth) || 0) + 1);
      nodes.push({
        ...node,
        name: id,
        label,
        fullPath: labels.join(' > '),
        depth,
        value,
        itemStyle: { color: SANKEY_LEVELS[depth % SANKEY_LEVELS.length].color },
      });

      if (parentId) {
        links.push({
          source: parentId,
          target: id,
          value,
        });
      }

      if (children?.length) {
        walk(children, id, depth + 1, labels);
      }
    });
  }

  walk(data);
  const maxDepth = Math.max(...depthCounts.keys(), 0);
  const maxColumnCount = Math.max(...depthCounts.values(), 1);
  const height = Math.max(1180, maxColumnCount * SANKEY_LABEL_ROW_HEIGHT + SANKEY_VERTICAL_PADDING);
  const width = Math.min(3600, Math.max(2200, (maxDepth + 1) * 520));
  const nodeGap = Math.max(7, Math.min(14, Math.floor(height / (maxColumnCount + 28))));

  return { nodes, links, maxDepth, maxColumnCount, height, width, nodeGap };
}

function isSankeyProjection(payload) {
  return payload
    && Array.isArray(payload.nodes)
    && Array.isArray(payload.links);
}

function normalizeSankeyProjection(payload) {
  const layout = payload?.layout || {};
  return {
    nodes: payload.nodes || [],
    links: payload.links || [],
    maxDepth: Number(layout.maxDepth || 0),
    maxColumnCount: Number(layout.maxColumnCount || 1),
    height: Number(layout.height || 1180),
    width: Number(layout.width || 2200),
    nodeGap: Number(layout.nodeGap || 10),
  };
}

function expandSankeyBranches({ nodes, links }, selection) {
  const byName = new Map(nodes.map(node => [node.name, {
    ...node, projectionId: node.name, name: node.label || node.name, children: [],
  }]));
  const children = new Set();
  for (const { source, target } of links) {
    const parent = byName.get(source);
    const child = byName.get(target);
    if (parent && child) {
      parent.children.push(child);
      children.add(target);
    }
  }
  let firstExpandedMember;
  function revealMembers(items, parentPrefix) {
    return items.flatMap((item, index) => {
      const projectionId = `${parentPrefix}${index}`;
      if (item.sourceMembers?.length) return revealMembers(item.sourceMembers, `${projectionId}/`);
      return [{ ...item, projectionId, children: revealMembers(item.children || [], `${projectionId}/`) }];
    });
  }
  function replaceBranch(items) {
    return items.flatMap(item => {
      if (item.sourceMembers?.length && (selection === ALL_OTHER || selection === item.projectionId)) {
        const members = revealMembers(item.sourceMembers, `expanded:${JSON.stringify(item.projectionId)}/`);
        if (selection === item.projectionId) firstExpandedMember = members[0]?.projectionId;
        return members;
      }
      return [{ ...item, children: replaceBranch(item.children) }];
    });
  }

  const roots = nodes.filter(node => !children.has(node.name)).map(node => byName.get(node.name));
  const model = buildSankeyData(replaceBranch(roots));
  return { ...model, firstExpandedMember };
}

function locateSankeyNode(chart, name) {
  const series = chart?.getModel?.()?.getSeriesByIndex?.(0);
  const data = series?.getData?.();
  const index = data?.indexOfName?.(name);
  const layout = index >= 0 ? data.getItemLayout(index) : null;
  const surface = chart?.getDom?.();
  const scroll = surface?.closest('.taxonomy-sankey-scroll');
  if (layout && scroll) {
    navigatePageChart(surface, layout.x + layout.dx / 2 + series.layoutInfo.x - scroll.clientWidth / 2,
      layout.y + series.layoutInfo.y - window.innerHeight / 3);
  }
}

function resetSankeyHover(chart) {
  if (!chart || chart.isDisposed()) return;
  // Clear the renderer's hover target before its old data index becomes invalid.
  chart.getZr().resize();
  chart.dispatchAction({ type: 'hideTip' });
}

function taxonomyColorHash(text) {
  let hash = 2166136261;
  for (const character of text) {
    hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
  }
  return hash >>> 0;
}

function treemapLabel({ name, data }) {
  const count = data?.mergedCount || data?.sourceMembers?.length;
  return count > 0 ? `${TREEMAP_OTHER_LABELS[data.rank] || '其他分类'}（${count}）` : name;
}

function isTreemapHeaderEvent(event) {
  // A click on the label can land on a text span attached to the branch rectangle.
  let target = event?.target;
  while (target && !target.textConfig?.layoutRect) {
    target = target.__hostTarget || target.parent;
  }
  if (!target) return false;
  const header = target.textConfig.layoutRect;
  const [x, y] = target.transformCoordToLocal(event.offsetX, event.offsetY);
  return x >= header.x && x < header.x + header.width
    && y >= header.y && y < header.y + header.height;
}

function buildTreemapData(data) {
  const total = data.reduce((sum, item) => sum + Number(item.value || 0), 0) || 1;

  function getTreemapBoundary(depth, ratio) {
    if (ratio < 0.0008) {
      return { borderWidth: 0.1, borderColor: 'rgba(255,255,255,.14)', gapWidth: 0.08 };
    }
    if (ratio < 0.002) {
      return { borderWidth: 0.18, borderColor: 'rgba(255,255,255,.18)', gapWidth: 0.16 };
    }
    if (ratio < 0.006) {
      return { borderWidth: 0.3, borderColor: 'rgba(255,255,255,.24)', gapWidth: 0.28 };
    }
    if (depth >= 3) {
      return { borderWidth: 0.45, borderColor: 'rgba(255,255,255,.34)', gapWidth: 0.45 };
    }
    if (depth === 2) {
      return { borderWidth: 0.7, borderColor: 'rgba(255,255,255,.44)', gapWidth: 0.8 };
    }
    if (depth === 1) {
      return { borderWidth: 1, borderColor: 'rgba(255,255,255,.56)', gapWidth: 1.4 };
    }
    return { borderWidth: 1.6, borderColor: 'rgba(255,255,255,.68)', gapWidth: 2.4 };
  }

  function decorate(item, depth, color) {
    const value = Number(item.value || 0);
    const globalRatio = value / total;
    const children = Array.isArray(item.children) ? item.children : [];
    const merged = item.mergedCount > 0 || item.sourceMembers?.length > 0;
    // Keep the color when the same node changes depth or position in the view.
    const shade = item.pathNames.length === 1 ? 0.17 : 0.17 + (taxonomyColorHash(item.fullPath) % 11) * 0.014;
    const fill = merged ? mixColor(color, '#d9e2ec', 0.49) : mixColor(color, '#ffffff', shade);

    return {
      ...item,
      value,
      globalRatio,
      itemStyle: {
        ...(item.itemStyle || {}),
        color: fill,
        ...getTreemapBoundary(depth, globalRatio),
        borderRadius: globalRatio >= 0.006 ? 3 : 1,
      },
      children: children.length > 0
        ? children.map(child => decorate(child, depth + 1, color))
        : undefined,
    };
  }

  return data.map(item => {
    const phylum = item.pathNames[0];
    const color = TREEMAP_PHYLUM_COLORS.get(phylum)
      ?? SUNBURST_COLORS[taxonomyColorHash(phylum) % SUNBURST_COLORS.length];
    return decorate(item, 0, color);
  });
}

function withRootColor(item, color) {
  return {
    ...item,
    itemStyle: {
      ...(item.itemStyle || {}),
      color,
    },
  };
}

function withBranchColor(item, color) {
  return {
    ...withRootColor(item, color),
    children: Array.isArray(item.children)
      ? item.children.map(child => withBranchColor(child, color))
      : undefined,
  };
}

function buildSunburstModel(data) {
  const total = data.reduce((sum, item) => sum + Number(item.value || 0), 0) || 1;
  const sorted = [...data].sort((a, b) => Number(b.value || 0) - Number(a.value || 0));
  const phylumItems = sorted.map((item, index) => ({
    name: item.name,
    value: Number(item.value || 0),
    ratio: Number(item.value || 0) / total,
    color: SUNBURST_COLORS[index % SUNBURST_COLORS.length],
    mergedCount: Number(item.mergedCount || 0),
    source: item,
  }));

  const visible = [];
  const merged = [];
  phylumItems.forEach(item => {
    if (item.ratio < PHYLUM_MERGE_RATIO) {
      merged.push(item);
    } else {
      visible.push(withBranchColor(item.source, item.color));
    }
  });

  if (merged.length === 0) {
    return {
      chartData: visible,
      legendItems: phylumItems.map(({ source, ...item }) => ({ ...item, depth: 0 })),
      mergedPhyla: [],
    };
  }

  const mergedValue = merged.reduce((sum, item) => sum + item.value, 0);
  const mergedNames = merged.map(item => item.name).join(', ');
  const mergedCount = merged.reduce((sum, item) => sum + Number(item.mergedCount || 0), 0) + merged.length;
  const otherBase = {
    id: SUNBURST_MERGED_PHYLA_ID,
    name: SUNBURST_MERGED_PHYLA,
    rank: 'phylum',
    value: mergedValue,
    ratio: mergedValue / total,
    mergedCount,
    mergedPhylaNames: mergedNames,
    sourceMembers: merged.map(item => item.source),
    aggregationKind: 'sunburst_phylum_display',
    isMergedPhyla: true,
    itemStyle: { color: SUNBURST_MERGED_PHYLA_COLOR },
  };
  const otherNode = {
    ...otherBase,
  };
  const detailData = merged.map(item => ({
    ...withBranchColor(item.source, item.color),
    ratio: item.ratio,
  }));
  const detailRoot = {
    ...otherBase,
    children: detailData,
  };
  const legendItems = [
    ...phylumItems
      .filter(item => item.ratio >= PHYLUM_MERGE_RATIO)
      .map(({ source, ...item }) => ({ ...item, depth: 0 })),
    {
      name: SUNBURST_MERGED_PHYLA,
      value: mergedValue,
      ratio: mergedValue / total,
      color: SUNBURST_MERGED_PHYLA_COLOR,
      depth: 0,
      children: merged.map(({ source, ...item }) => ({ ...item, depth: 1 })),
    },
  ];

  return {
    chartData: [...visible, otherNode],
    detailData: [detailRoot],
    legendItems,
    mergedPhyla: merged.map(item => item.name),
  };
}

function renderPhylumLegendRow(item) {
  return (
    <div className={`taxonomy-phylum-row taxonomy-phylum-row--depth-${item.depth || 0}`} key={`${item.depth || 0}-${item.name}`}>
      <span className="taxonomy-phylum-row__swatch" style={{ backgroundColor: item.color }} />
      <span className="taxonomy-phylum-row__name" title={item.name}>{item.name}</span>
      <span className="taxonomy-phylum-row__bar">
        <span style={{ width: `${Math.max(item.ratio * 100, item.ratio > 0 ? 1.5 : 0)}%`, backgroundColor: item.color }} />
      </span>
      <span className="taxonomy-phylum-row__value">{formatPercent(item.ratio)}</span>
    </div>
  );
}

function CanvasSizeSlider({ dimension, label = `画布${dimension}`, min, max, value, onChange, recommended, presets = [], marked = false, action }) {
  const marks = (recommended == null ? presets : [recommended]).filter(size => size >= min && size <= max && max > min);
  const slider = <Slider.Root className="chart-zoom-slider" min={min} max={max}
      step={1} value={[value]} onValueChange={([size]) => onChange(size)}>
    <Slider.Track className="chart-zoom-slider__track">
      <Slider.Range className="chart-zoom-slider__range" />
    </Slider.Track>
    <Slider.Thumb className="chart-zoom-slider__thumb" aria-label={`分类图画布${dimension}`} aria-valuetext={`${value} px`} />
  </Slider.Root>;
  const control = marked ? <div className="taxonomy-explorer__marked-slider">
      {slider}
      {marks.map(size => (
        <button key={size} type="button" className="taxonomy-explorer__slider-mark"
          data-recommended={size === recommended || undefined}
          style={{ '--mark-position': `${100 * (size - min) / (max - min)}%` }}
          aria-label={`${size === recommended ? `推荐${dimension}` : label} ${size} px`}
          aria-pressed={value === size} onClick={() => onChange(size)}>
          {size === recommended ? `推荐 ${size}` : size}
        </button>
      ))}
    </div> : slider;

  return <div className={`taxonomy-explorer__height${marked ? ' taxonomy-explorer__inline-size' : ''}`}
    role={marked ? 'group' : undefined} aria-label={marked ? label : undefined}>
    <span className={marked ? 'taxonomy-explorer__size-label' : undefined}>{label}</span>
    {control}
    <span className="chart-zoom-toolbar__value" aria-hidden="true">{value} px</span>
    {action}
  </div>;
}

const MATCH_PAGE_SIZE = 30;

function TaxonomyMatches({ matches, expandable, onLocate }) {
  const [page, setPage] = useState(1);
  const pageCount = Math.ceil(matches.length / MATCH_PAGE_SIZE);
  const current = Math.min(page, pageCount || 1);
  const start = (current - 1) * MATCH_PAGE_SIZE;
  const nodes = matches.slice(start, start + MATCH_PAGE_SIZE);
  return <div className="taxonomy-explorer__matches" role="region" aria-label="分类查找结果">
    <p role="status">{matches.length
      ? <>匹配 {matches.length} 个节点{pageCount > 1 && `，显示第 ${start + 1}–${start + nodes.length} 项`}。{expandable
        ? '选择 Other 可展开对应分支。' : '聚合内成员可从 Other 的详情或下方完整结果查询查看。'}</>
      : '没有匹配的分类节点，请尝试更短的名称或路径。'}</p>
    {nodes.length > 0 && <div className="taxonomy-explorer__match-list" key={current}>
      {nodes.map(node => <button key={node.id || node.name} type="button"
        onClick={event => onLocate(node, event.detail === 0)}>
        <span>{node.fullPath || node.label || node.name}</span>
        <span>· {preciseTaxonomy(node.value)}</span>
      </button>)}
    </div>}
    {pageCount > 1 && <PaginationControls compact ariaLabel="分类查找结果分页" page={current}
      pageCount={pageCount} onPageChange={setPage} />}
  </div>;
}

function TaxonomyChart({ data, mode = 'sunburst', projection = null }) {
  const { colorBlindFriendly } = useColorVision();
  const chartRef = useRef(null);
  const viewportRef = useRef(null);
  const viewportPolicy = getTaxonomyViewportPolicy(mode);
  const viewportSize = useAvailableViewport(viewportRef, {
    minHeight: viewportPolicy.minHeight,
    maxHeight: viewportPolicy.maxHeight,
  });
  const detailDrillAppliedRef = useRef(false);
  const treemapInstanceRef = useRef(null);
  const sankeyInstanceRef = useRef(null);
  const sankeyCollapseAnchorRef = useRef(null);
  const [sunburstView, setSunburstView] = useState('overview');
  const [focusId, setFocusId] = useState('');
  const [treemapReturnId, setTreemapReturnId] = useState('');
  const treemapPreferences = useChartStylePreferences(mode === 'treemap' ? 'taxonomy-treemap' : null);
  const highlightOnReturn = treemapPreferences.values.highlightOnReturn ?? true;
  const [selectedNode, setSelectedNode] = useState(null);
  const [search, setSearch] = useState('');
  const searchRef = useRef(null);
  const [manualHeight, setManualHeight] = useState(0);
  const [manualSankeyWidth, setManualSankeyWidth] = useState(0);
  const [verticalHeight, setVerticalHeight] = useState(null);
  const [sunburstSize, setSunburstSize] = useState(DEFAULT_SUNBURST_SIZE);
  const [radialTreeSize, setRadialTreeSize] = useState(100);
  const [spacing, setSpacing] = useState(1);
  const [otherExpansion, setOtherExpansion] = useState(null);
  const [labelsVisible, setLabelsVisible] = useState(true);
  const [overviewVisible, setOverviewVisible] = useState(true);
  const [sankeyHover, setSankeyHover] = useState(true);
  const [radialHover, setRadialHover] = useState(true);
  const [sankeyVertical, setSankeyVertical] = useState(false);
  const [sankeyChart, setSankeyChart] = useState(null);
  const [treeChart, setTreeChart] = useState(null);
  const [cameraReset, setCameraReset] = useState(0);
  const [treePreviewOpen, setTreePreviewOpen] = useState(false);
  const isTree = mode === 'treemap' || mode === 'radialtree';
  const [status, setStatus] = useState('');
  const [memberPage, setMemberPage] = useState(1);
  const hostRef = useRef(null);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === hostRef.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const rawTree = useMemo(() => {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.tree)) return data.tree;
    return [];
  }, [data]);
  const indexed = useMemo(() => taxonomyIndex(rawTree, { indexMembers: mode === 'radialtree' }), [rawTree, mode]);
  const focused = indexed.byId.get(focusId);
  const breadcrumbs = [];
  for (let node = focused; node; node = indexed.byId.get(node.parentId)) breadcrumbs.unshift(node);
  const radialModel = useMemo(() => mode === 'radialtree'
    ? radialTaxonomyModel(indexed, focused, otherExpansion) : null,
  [mode, indexed, focused, otherExpansion]);
  const radialTree = radialModel?.tree;
  const treeData = useMemo(() => focused ? [focused] : indexed.roots, [focused, indexed.roots]);
  const semantics = useMemo(() => taxonomySemantics(projection, indexed.total || (data?.nodes || []).filter(node => node.depth === 0).reduce((sum, node) => sum + Number(node.value || 0), 0)), [projection, indexed.total, data?.nodes]);
  const heightMinimum = mode === 'radialtree' ? viewportPolicy.minHeight : MIN_MANUAL_HEIGHT;
  const heightLimit = mode === 'sankey' ? viewportPolicy.maxCanvasHeight : MAX_MANUAL_HEIGHT;
  // Bound automatic sizing only. Reserve room for the footer and, for
  // navigable trees, the zoom controls. A flow diagram retains its full depth.
  const height = manualHeight || autoTaxonomyHeight(mode, viewportSize);
  const heightSetting = Math.min(heightLimit, Math.max(heightMinimum, Math.round(height || 0)));
  const inspect = node => { setSelectedNode(node); setMemberPage(1); };
  const changeOtherExpansion = (selection, node = null) => {
    if (mode === 'radialtree') {
      if (selection === ALL_OTHER) {
        setFocusId('');
        setCameraReset(value => value + 1);
      } else if (node && !radialModel.visible.includes(node)) {
        setFocusId(node.parentId);
      } else if (!node) {
        let branch = focused;
        while (branch && !indexed.entries.includes(branch)) branch = indexed.byId.get(branch.parentId);
        setFocusId(branch?.id || '');
      }
      setOtherExpansion(selection);
      inspect(node);
      setStatus('');
      return;
    }
    const chart = sankeyInstanceRef.current;
    if (selection === null && chart && !chart.isDisposed()) {
      const surface = chart.getDom();
      const { visible } = pageChartGeometry(surface);
      sankeyCollapseAnchorRef.current = { surface, x: visible.x, y: visible.y };
    }
    resetSankeyHover(chart);
    setOtherExpansion(selection);
    inspect(node);
    setStatus('');
  };
  const openSankeyBranch = node => changeOtherExpansion(node.name, node);
  const focusRadialBranch = (branch, node = branch) => {
    setFocusId(branch?.id || '');
    inspect(node ?? null);
    setStatus(node ? `${node === branch ? '已聚焦' : '已定位'}：${node.fullPath}` : '已恢复完整分类范围');
  };
  const returnToRadialParent = () => focusRadialBranch(indexed.byId.get(focused?.parentId));
  const focusNode = node => {
    if (mode === 'treemap') setTreemapReturnId('');
    const radialEntry = mode === 'radialtree' ? indexed.byId.get(node.id) : null;
    if (radialEntry) {
      if (radialEntry.sourceMembers?.length) {
        changeOtherExpansion(radialEntry.id, radialEntry);
        return;
      }
      const branch = radialEntry.children?.length ? radialEntry : indexed.byId.get(radialEntry.parentId);
      focusRadialBranch(branch, radialEntry);
      return;
    }
    inspect(node);
    if (mode === 'sankey') {
      const chart = sankeyInstanceRef.current;
      chart?.dispatchAction?.({ type: 'downplay', seriesIndex: 0 });
      chart?.dispatchAction?.({ type: 'highlight', seriesIndex: 0, name: node.name });
      // Closing the search list shifts the canvas. Locate against the new layout.
      window.requestAnimationFrame(() => locateSankeyNode(sankeyInstanceRef.current, node.name));
      setStatus('已高亮桑基节点并定位页面；节点详情位于完整画布下方。'); return;
    }
    if (indexed.byId.has(node.id)) { setFocusId(node.id); setSunburstView('overview'); setStatus(`已聚焦：${node.fullPath}`); }
    else setStatus('正在查看合并内部成员详情，图中合并规则保持不变。');
  };
  const restore = () => {
    setTreemapReturnId('');
    setFocusId(''); setSelectedNode(null); setSunburstView('overview'); setStatus('已恢复完整分类范围');
    const chart = mode === 'treemap' ? treemapInstanceRef.current : mode === 'sankey' ? sankeyInstanceRef.current : chartRef.current?.getEchartsInstance?.();
    if (mode === 'sankey' && otherExpansion != null) resetSankeyHover(chart);
    chart?.dispatchAction?.({ type: 'restore' });
    if (isTree) setCameraReset(value => value + 1);
    if (mode === 'radialtree') setOtherExpansion(null);
    if (mode === 'sankey') {
      setOtherExpansion(null);
      setSpacing(1); setManualHeight(0); setManualSankeyWidth(0);
      setVerticalHeight(null);
      if (chart?.getDom?.()) navigatePageChart(chart.getDom(), 0, 0);
    }
  };
  const returnToTreemapParent = () => {
    const parent = indexed.byId.get(focused?.parentId);
    setFocusId(parent?.id || '');
    inspect(parent ?? null);
    setStatus(parent ? `已返回：${parent.fullPath}` : '已恢复完整分类范围');
    setTreemapReturnId(highlightOnReturn ? focused?.id || '' : '');
  };
  const sunburstModel = useMemo(
    () => (indexed.roots.length > 0 ? buildSunburstModel(indexed.roots) : null),
    [indexed.roots]
  );
  const sunburstChartData = useMemo(
    () => (focused ? [focused] : sunburstView === 'others'
      ? sunburstModel?.detailData || []
      : sunburstModel?.chartData || []),
    [focused, sunburstModel, sunburstView]
  );
  const sunburstLayout = useMemo(
    () => resolveSunburstLayout({
      width: Math.max(1, (viewportSize.width || 560) - 24),
      height: height || viewportPolicy.minHeight,
      sizePercent: sunburstSize,
      labelsVisible,
    }),
    [height, labelsVisible, sunburstSize, viewportPolicy.minHeight, viewportSize.width]
  );

  const radialTreeLayout = useMemo(() => resolveRadialTreeLayout({
    width: (viewportSize.width || 1120) - RADIAL_TREE_INSETS.left - 16,
    height: heightSetting - RADIAL_TREE_INSETS.top - RADIAL_TREE_BOTTOM_INSET,
    sizePercent: radialTreeSize,
    labelsVisible,
  }), [viewportSize.width, heightSetting, radialTreeSize, labelsVisible]);
  const treemapData = useMemo(
    () => (mode === 'treemap' && treeData.length > 0 ? buildTreemapData(treeData) : []),
    [mode, treeData]
  );
  const groupedSankey = useMemo(
    () => {
      if (mode !== 'sankey') return null;
      if (isSankeyProjection(data)) return normalizeSankeyProjection(data);
      return treeData.length > 0 ? buildSankeyData(treeData) : null;
    },
    [data, mode, treeData]
  );
  const expansionNodes = mode === 'radialtree' ? indexed.entries : groupedSankey?.nodes;
  const canExpandOther = expansionNodes?.some(node => node.sourceMembers?.length);
  const allOtherExpanded = canExpandOther && otherExpansion === ALL_OTHER;
  const expandedOther = expansionNodes?.find(node => (mode === 'radialtree' ? node.id : node.name) === otherExpansion
    && node.sourceMembers?.length);
  const expansionSelection = mode === 'sankey' ? allOtherExpanded ? ALL_OTHER : expandedOther?.name : null;
  const sankeyModel = useMemo(() => {
    return expansionSelection != null ? expandSankeyBranches(groupedSankey, expansionSelection) : groupedSankey;
  }, [groupedSankey, expansionSelection]);
  const expandedPath = expandedOther?.fullPath || expandedOther?.label;
  const expansionNote = allOtherExpanded ? '已展开全部 Other' : expandedPath ? `已展开 Other：${expandedPath}` : '';
  // ECharts' tree diff can remove a parent before its old links. Remount
  // when the topology changes while keeping the surrounding camera alive.
  const radialRenderKey = radialModel
    ? JSON.stringify([projection?.datasetRevision, semantics.scope, focusId, allOtherExpanded ? 'all' : otherExpansion]) : null;
  const exportNote = `当前导出范围：${focused?.fullPath || (sunburstView === 'others' ? 'Others 组成明细' : '完整分类范围')}；${semantics.sampleCount || '未知'} 个样本；${semantics.unit}${mode === 'sankey' || radialModel ? `；${expansionNote || '已合并长尾分类'}` : ''}`;
  const searchQuery = search.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!searchQuery) return [];
    const nodes = mode === 'sankey' ? sankeyModel?.nodes ?? [] : radialModel
      ? [...new Set([...indexed.entries, ...radialModel.visible])] : indexed.entries;
    return nodes.filter(node => `${node.fullPath || ''} ${node.label || node.name}`.toLowerCase().includes(searchQuery));
  }, [mode, indexed, radialModel, sankeyModel, searchQuery]);
  const adjustsWidth = mode === 'sankey' && sankeyVertical;
  const sankeyCanvasConstraints = useMemo(
    () => resolveSankeyCanvasConstraints({
      naturalWidth: adjustsWidth ? sankeyModel?.height : sankeyModel?.width,
      containerWidth: Math.max(0, viewportSize.width - 24),
      maxDepth: sankeyModel?.maxDepth,
      spacing,
      vertical: adjustsWidth,
      manualWidth: manualSankeyWidth,
    }),
    [sankeyModel, adjustsWidth, spacing, viewportSize.width, manualSankeyWidth]
  );
  const sankeyCanvasHeight = adjustsWidth ? verticalHeight ?? viewportPolicy.verticalHeight
    : resolveSankeyCanvasHeight({ naturalHeight: sankeyModel?.height, viewportHeight: viewportSize.height, manualHeight, spacing });
  const sankeyOpts = {
    renderer: 'canvas',
    devicePixelRatio: resolveSankeyDevicePixelRatio(viewportSize.devicePixelRatio, {
      width: sankeyCanvasConstraints.width,
      height: sankeyCanvasHeight,
    }),
  };
  const treemapCanvasSize = useMemo(
    () => resolveTreemapCanvasSize({ width: viewportSize.width, height }),
    [viewportSize.width, height]
  );

  const treeWorld = useMemo(() => mode === 'treemap'
    ? { width: treemapCanvasSize.width || 1000, height: treemapCanvasSize.height }
    : { width: radialTreeLayout.width, height: radialTreeLayout.height },
  [mode, treemapCanvasSize, radialTreeLayout.width, radialTreeLayout.height]);

  useLayoutEffect(() => {
    const anchor = sankeyCollapseAnchorRef.current;
    sankeyCollapseAnchorRef.current = null;
    if (anchor?.surface.isConnected && anchor.y > 0) {
      // A shorter chart may end above the old scroll position. Stay in its plot.
      const { world, verticalScroller } = pageChartGeometry(anchor.surface);
      const viewportHeight = verticalScroller === window ? window.innerHeight : verticalScroller.clientHeight;
      navigatePageChart(anchor.surface, anchor.x, Math.min(anchor.y, Math.max(0, world.height - viewportHeight)));
    }
  }, [otherExpansion]);

  useEffect(() => {
    const chart = mode === 'treemap'
      ? treemapInstanceRef.current
      : (mode === 'sankey' ? sankeyInstanceRef.current : chartRef.current?.getEchartsInstance?.());
    if (!chart) return undefined;

    const frameId = window.requestAnimationFrame(() => resizeChartToContainer(chart));
    return () => window.cancelAnimationFrame(frameId);
  }, [
    mode,
    sankeyCanvasHeight,
    sankeyCanvasConstraints.maxWidth,
    sankeyCanvasConstraints.minWidth,
    sankeyCanvasConstraints.width,
    treemapCanvasSize.height,
    treemapCanvasSize.width,
    sunburstLayout.size,
    radialTreeLayout.width,
    radialTreeLayout.height,
    viewportSize.height,
    viewportSize.width,
  ]);

  useEffect(() => {
    const name = sankeyModel?.firstExpandedMember;
    if (!name) return undefined;
    const frameId = window.requestAnimationFrame(() => locateSankeyNode(sankeyInstanceRef.current, name));
    return () => window.cancelAnimationFrame(frameId);
  }, [sankeyModel?.firstExpandedMember]);

  useEffect(() => {
    detailDrillAppliedRef.current = false;
    setSunburstView('overview');
    setTreemapReturnId('');
    setFocusId(''); setSelectedNode(null); setSearch(''); setMemberPage(1); setOtherExpansion(null); setStatus('');
  }, [data, mode]);

  useEffect(() => {
    if (!treemapReturnId) return undefined;
    const timeout = window.setTimeout(() => setTreemapReturnId(''), 2500);
    return () => window.clearTimeout(timeout);
  }, [treemapReturnId]);

  const option = useMemo(() => {
    const tooltip = params => taxonomyTooltip(params, semantics, indexed.byId);
    if (mode === 'sankey') {
      if (!sankeyModel || sankeyModel.nodes.length === 0) return null;
    } else if (treeData.length === 0) {
      return null;
    }

    const baseOption = {
      backgroundColor: 'transparent',
      animation: false,
      color: SUNBURST_COLORS,
      // ECharts moves emphasis rendering to a separate Canvas layer instead of
      // repainting the patterned base hierarchy on every pointer movement.
      hoverLayerThreshold: 1,
      aria: {
        enabled: true,
        // ECharts' tree-aware ARIA pass assigns one stable pattern to every
        // branch. A three-item palette avoids generating node-unique textures.
        decal: {
          show: colorBlindFriendly,
          decals: TAXONOMY_STATIC_DECALS,
        },
      },
      tooltip: {
        trigger: 'item',
        confine: true,
        transitionDuration: 0,
        hideDelay: 0,
        formatter: tooltip,
        backgroundColor: 'rgba(15,23,42,0.96)',
        borderColor: 'transparent',
        textStyle: { color: '#f8fafc', fontSize: 12 },
        extraCssText: 'border-radius:10px; padding:10px 12px; pointer-events:none;',
      },
    };

    if (mode === 'treemap') {
      return {
        ...baseOption,
        tooltip: {
          ...baseOption.tooltip,
          formatter: params => {
            if (!params.data?.id) return '';
            const content = tooltip(params);
            return params.data.id === focusId && params.data.children?.length
              ? `${content}<br/>点击标题返回上一级` : content;
          },
        },
        series: [
          {
            type: 'treemap',
            id: 'taxonomy-composition',
            roam: false,
            nodeClick: false,
            leafDepth: 3,
            drillDownIcon: '›',
            top: 12,
            left: 18,
            right: 18,
            bottom: 18,
            data: treemapData,
            breadcrumb: { show: false },
            squareRatio: 1.15,
            label: { show: true, formatter: treemapLabel, overflow: 'truncate', fontSize: 11, color: '#1e293b' },
            labelLayout: { hideOverlap: true },
            itemStyle: {
              borderWidth: 0.45,
              borderColor: 'rgba(255,255,255,.32)',
              gapWidth: 0.5,
              borderRadius: 3,
            },
            emphasis: {
              label: { show: true },
              itemStyle: {
                borderColor: 'rgba(15,23,42,.3)',
                shadowBlur: 8,
                shadowColor: 'rgba(15,23,42,.14)',
              },
            },
            blur: {
              itemStyle: { opacity: 1 },
              label: { opacity: 1 },
              upperLabel: { opacity: 1 },
            },
            upperLabel: {
              show: false,
              height: 20,
              formatter: params => params.data?.id === focusId ? `‹ ${treemapLabel(params)}` : treemapLabel(params),
              color: '#0f172a',
              fontSize: 12,
              fontWeight: 700,
              backgroundColor: 'transparent',
              overflow: 'truncate',
            },
            levels: [
              {
                itemStyle: {
                  borderWidth: 1.6,
                  borderColor: 'rgba(255,255,255,.68)',
                  gapWidth: 2.4,
                  borderRadius: 4,
                },
                upperLabel: {
                  show: true,
                  height: 24,
                  color: '#0f172a',
                  fontSize: 12,
                  fontWeight: 800,
                  backgroundColor: 'rgba(248,250,252,.42)',
                },
              },
              {
                itemStyle: {
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,.56)',
                  gapWidth: 1.4,
                },
                upperLabel: {
                  show: true,
                  height: 20,
                  color: '#1e293b',
                  fontSize: 11,
                  fontWeight: 700,
                  backgroundColor: 'rgba(248,250,252,.22)',
                },
              },
              {
                itemStyle: {
                  borderWidth: 0.7,
                  borderColor: 'rgba(255,255,255,.44)',
                  gapWidth: 0.8,
                },
                upperLabel: { show: false },
              },
              {
                itemStyle: {
                  borderWidth: 0.3,
                  borderColor: 'rgba(255,255,255,.24)',
                  gapWidth: 0.28,
                },
                upperLabel: { show: false },
              },
            ],
          },
        ],
      };
    }

    if (mode === 'sankey') {
      const sankeyData = sankeyModel;
      const nodesByName = new Map(sankeyData.nodes.map(node => [node.name, node]));
      const sankeyPolicy = getTaxonomyViewportPolicy('sankey');
      return {
        ...baseOption,
        animation: false,
        tooltip: {
          ...baseOption.tooltip,
          triggerOn: 'mousemove',
          formatter(params) {
            if (params.dataType === 'edge') {
              const source = nodesByName.get(params.data?.source), target = nodesByName.get(params.data?.target);
              return [escapeTooltipText(`${source?.label || '父级'} → ${target?.label || '子级'}`),
                ...taxonomyValueLines({ value: params.value }, semantics, source?.value).map(escapeTooltipText),
                '分类归属与丰度汇总，不表示迁移或物质流动'].join('<br/>');
            }
            return params.data?.sourceMembers?.length
              ? `${tooltip(params)}<br/>点击展开此分支`
              : tooltip(params);
          },
        },
        series: [
          {
            type: 'sankey',
            id: TAXONOMY_SANKEY_ID,
            orient: sankeyVertical ? 'vertical' : 'horizontal',
            data: sankeyData.nodes,
            links: sankeyData.links,
            left: sankeyVertical ? 40 : sankeyPolicy.leftInset,
            right: sankeyVertical ? 112 : sankeyPolicy.rightInset,
            top: sankeyPolicy.verticalInset,
            bottom: sankeyVertical ? 180 : sankeyPolicy.verticalInset,
            nodeWidth: 16,
            nodeGap: sankeyData.nodeGap,
            taxonomyReadingSpacing: spacing,
            layoutIterations: 0,
            draggable: false,
            emphasis: { focus: sankeyHover ? 'adjacency' : 'none', disabled: !sankeyHover },
            labelLayout: { hideOverlap: true },
            label: {
              show: true,
              color: '#334155',
              fontSize: 11,
              lineHeight: 14,
              width: 180,
              overflow: 'truncate',
              ...(sankeyVertical ? {
                position: 'bottom', distance: 6, rotate: -60, align: 'left', verticalAlign: 'middle',
                textBorderColor: '#fff', textBorderWidth: 2,
              } : {}),
              formatter(params) {
                return params.data?.label || params.name;
              },
            },
            levels: SANKEY_LEVELS.map((level, depth) => ({
              depth,
              itemStyle: { color: level.color },
              lineStyle: { color: 'source', opacity: 0.42 },
            })),
            lineStyle: {
              color: 'source',
              curveness: 0.42,
              opacity: 0.36,
            },
          },
        ],
      };
    }

    if (mode === 'radialtree') {
      const { horizontalPadding, verticalPadding } = radialTreeLayout;
      return {
        ...baseOption,
        tooltip: {
          ...baseOption.tooltip,
          triggerOn: 'mousemove',
          formatter(params) {
            const entry = indexed.byId.get(params.data?.id);
            if (!entry) return tooltip(params);
            const hint = entry.id === focusId ? '点击返回上一级'
              : entry.sourceMembers?.length ? '点击展开此 Other 分支'
                : entry.children?.length ? '点击聚焦此分支' : '点击查看节点详情';
            return `${tooltip({ ...params, data: entry })}<br/>${hint}`;
          },
        },
        series: [
          {
            type: 'tree',
            data: [radialTree],
            top: verticalPadding,
            right: horizontalPadding,
            bottom: verticalPadding,
            left: horizontalPadding,
            layout: 'radial',
            roam: false, expandAndCollapse: false,
            symbol: 'emptyCircle',
            symbolSize: 8,
            labelLayout: params => radialTreeLabelLayout(params, radialTreeLayout),
            emphasis: { focus: radialHover ? 'ancestor' : 'none', disabled: !radialHover },
            lineStyle: {
              color: '#cbd5e1',
              width: 1.2,
              curveness: 0.5,
            },
            itemStyle: {
              color: '#9dbbe0',
              borderColor: '#7fa6d4',
              borderWidth: 2,
            },
            label: {
              show: true,
              color: '#111827',
              rotate: 0,
              fontSize: RADIAL_TREE_LABEL_FONT_SIZE,
              lineHeight: RADIAL_TREE_LABEL_LINE_HEIGHT,
              overflow: 'truncate',
            },
          },
        ],
      };
    }

    return {
      ...baseOption,
      series: [
        {
          type: 'sunburst',
          id: 'taxonomy-composition',
          data: sunburstChartData.length > 0 ? sunburstChartData : treeData,
          center: ['50%', '50%'],
          radius: [sunburstLayout.innerRadius, sunburstLayout.outerRadius],
          sort: undefined,
          nodeClick: false,
          emphasis: { focus: 'ancestor' },
          itemStyle: {
            borderRadius: 5,
            borderColor: '#fff',
            borderWidth: 1,
          },
          label: {
            show: true,
            color: '#1e293b',
            fontSize: 11,
            overflow: 'truncate',
            formatter(params) {
              return taxonomySunburstLabel(params, sunburstView);
            },
          },
          levels: buildSunburstLevels(sunburstView, sunburstLayout.labelWidth),
          labelLayout: { hideOverlap: true },
        },
      ],
    };
  }, [colorBlindFriendly, mode, focusId, radialTree, radialTreeLayout, radialHover,
    sankeyModel, sankeyHover, sankeyVertical, spacing, sunburstChartData,
    sunburstLayout, sunburstView, treeData, treemapData, semantics, indexed.byId]);

  const displayOption = useMemo(() => labelsVisible ? option : withoutTaxonomyLabels(option), [labelsVisible, option]);
  const treePreview = useEChartNavigationPreview(treeChart, isTree && treePreviewOpen, displayOption);

  if (!option) {
    return <div className="placeholder"><p>暂无分类层级数据</p></div>;
  }

  const className = `chart-plain chart-plain--taxonomy chart-plain--${mode}`;
  const radial = mode === 'radialtree';
  const bodySize = radial ? radialTreeSize : sunburstSize;
  const setBodySize = radial ? setRadialTreeSize : setSunburstSize;
  const bodySizeChart = radial ? '放射树图' : '旭日图';
  const handleSunburstClick = params => {
    inspect(params?.data || {});
    if (sunburstView === 'overview' && params?.data?.isMergedPhyla) {
      detailDrillAppliedRef.current = false;
      setFocusId(''); setSunburstView('others');
    } else if (params?.data?.id) { focusNode(params.data); }
  };
  const handleTreemapClick = ({ data: node, event }) => {
    if (!node?.id) return;
    if (node.id !== focusId) focusNode(node);
    else if (isTreemapHeaderEvent(event)) returnToTreemapParent();
  };
  const handleRadialClick = params => {
    const entry = indexed.byId.get(params.data?.id);
    if (!entry) return;
    if (entry.id === focusId) returnToRadialParent();
    else if (entry.sourceMembers?.length) changeOtherExpansion(entry.id, entry);
    else if (entry.children?.length) focusRadialBranch(entry);
    else {
      inspect(entry);
      setStatus(`查看节点：${entry.fullPath}`);
    }
  };
  const otherActions = canExpandOther ? <>
    {expandedOther ? <button type="button" onClick={() => changeOtherExpansion(null)}>收起当前 Other</button> : null}
    <button type="button" onClick={() => changeOtherExpansion(allOtherExpanded ? null : ALL_OTHER)}>
      {allOtherExpanded ? '收起全部 Other' : '展开全部 Other'}
    </button>
  </> : null;
  const aggregationRules = Object.entries(projection?.projection?.filters?.find(filter => filter.type === 'taxonomy_long_tail_aggregation')?.value || {});
  const handleSunburstRootToNode = (params, chart) => {
    if (sunburstView !== 'others' || params?.direction !== 'rollUp') return;

    window.requestAnimationFrame(() => {
      const viewRoot = chart?.getModel?.()?.getSeriesByIndex?.(0)?.getViewRoot?.();
      if (viewRoot?.depth === 0) {
        detailDrillAppliedRef.current = false;
        setSunburstView('overview');
      }
    });
  };
  const handleSunburstReady = chart => {
    window.requestAnimationFrame(() => resizeChartToContainer(chart));
    if (mode !== 'sunburst' || sunburstView !== 'others' || detailDrillAppliedRef.current) return;
    detailDrillAppliedRef.current = true;
    window.requestAnimationFrame(() => {
      chart.dispatchAction({
        type: 'sunburstRootToNode',
        seriesId: 'taxonomy-composition',
        targetNodeId: SUNBURST_MERGED_PHYLA_ID,
      });
    });
  };
  const handleTreemapReady = chart => {
    treemapInstanceRef.current = chart;
    setTreeChart(chart);
    window.requestAnimationFrame(() => {
      resizeChartToContainer(chart);
    });
  };

  const searchField = (
    <label className="taxonomy-explorer__search">查找分类<input ref={searchRef} type="search" aria-label="查找分类名称或路径" value={search} onChange={event => setSearch(event.target.value)} placeholder="完整名称或分类路径" /></label>
  );
  const settings = (
    <section className="taxonomy-explorer__settings" aria-label="图形操作与显示设置">
      <div className="chart-zoom-toolbar taxonomy-explorer__controls" role="toolbar" aria-label="分类层级图操作">
        <div className="chart-zoom-toolbar__fit taxonomy-explorer__control-group" role="group" aria-label="图形导航">
          <button type="button" onClick={restore}>
            <ZoomIcon kind="fit" />
            恢复全图
          </button>
          {mode !== 'sankey' ? <button type="button" disabled={!focused && sunburstView === 'overview'} onClick={() => {
            if (mode === 'radialtree') returnToRadialParent();
            else if (mode === 'treemap') returnToTreemapParent();
            else if (sunburstView === 'others') { setSunburstView('overview'); setFocusId(''); }
            else setFocusId(focused?.parentId || '');
          }}>返回上一级</button> : null}
        </div>
        {mode === 'sankey' ? <div className="taxonomy-explorer__control-group" role="group" aria-label="画布间距">
          <button type="button" disabled={spacing <= .8} onClick={() => setSpacing(value => Math.max(.8, value - .2))}>紧凑画布</button>
          <button type="button" disabled={spacing >= 1.6} onClick={() => setSpacing(value => Math.min(1.6, value + .2))}>展开画布</button>
          <span className="taxonomy-explorer__spacing">阅读间距 {Math.round(spacing * 100)}%</span>
        </div> : null}
        <div className="chart-zoom-toolbar__fit taxonomy-explorer__control-group" role="group" aria-label="显示选项">
          <button type="button" aria-pressed={labelsVisible} onClick={() => setLabelsVisible(value => !value)}>{labelsVisible ? '隐藏标签' : '显示标签'}</button>
          {mode === 'treemap' ? <ChartStyleControl field={TREEMAP_RETURN_HIGHLIGHT} value={highlightOnReturn}
            onChange={(key, value) => {
              treemapPreferences.update(key, value);
              if (!value) setTreemapReturnId('');
            }} /> : null}
          {radial ? <button type="button" aria-pressed={radialHover} title="悬停时高亮当前节点及其上级"
            onClick={() => {
              chartRef.current?.getEchartsInstance?.()?.dispatchAction({ type: 'downplay' });
              setRadialHover(value => !value);
            }}>悬停高亮</button> : null}
          {mode === 'sankey' ? <>
            <button type="button" aria-pressed={overviewVisible} onClick={() => setOverviewVisible(value => !value)}>全局预览</button>
            <button type="button" aria-pressed={sankeyHover} title="悬停时高亮相关分支并淡化其他分支"
              onClick={() => {
                resetSankeyHover(sankeyInstanceRef.current);
                setSankeyHover(value => !value);
              }}>悬停高亮</button>
            <button type="button" aria-pressed={sankeyVertical}
              title={sankeyVertical ? '当前从上到下，点击切换为从左到右' : '当前从左到右，点击切换为从上到下'}
              onClick={() => {
                const chart = sankeyInstanceRef.current;
                resetSankeyHover(chart);
                const scroll = chart?.getDom()?.closest('.taxonomy-sankey-scroll');
                if (scroll) scroll.scrollLeft = 0;
                setSankeyVertical(value => !value);
              }}>交换横纵轴</button>
          </> : null}
        </div>
        <button type="button" className="taxonomy-explorer__fullscreen" onClick={async () => {
          try { if (document.fullscreenElement) await document.exitFullscreen(); else await hostRef.current?.requestFullscreen(); }
          catch { setStatus('当前浏览器不支持全屏，可在显示设置中调整画布尺寸。'); }
        }}>{fullscreen ? '退出全屏' : '全屏分类图'}</button>
        <div className="taxonomy-explorer__dimensions">
          {adjustsWidth ? <div className="taxonomy-explorer__size-fields">
            <CanvasSizeSlider marked dimension="宽度" min={sankeyCanvasConstraints.minWidth} max={sankeyCanvasConstraints.maxWidth}
              value={sankeyCanvasConstraints.width} onChange={setManualSankeyWidth} recommended={viewportPolicy.recommendedVerticalWidth}
              action={<button type="button" className="taxonomy-explorer__size-auto" aria-pressed={!manualSankeyWidth}
                onClick={() => setManualSankeyWidth(0)}>自动宽度</button>} />
            <CanvasSizeSlider marked dimension="高度" min={MIN_MANUAL_HEIGHT} max={viewportPolicy.maxVerticalHeight}
              value={sankeyCanvasHeight} onChange={setVerticalHeight} presets={SANKEY_VERTICAL_HEIGHT_PRESETS} />
          </div> : <div className="taxonomy-explorer__control-group" role="group" aria-label="画布尺寸">
            <CanvasSizeSlider dimension="高度" min={heightMinimum} max={heightLimit}
              value={mode === 'sankey' ? Math.max(MIN_MANUAL_HEIGHT, Math.round(sankeyCanvasHeight)) : heightSetting}
              onChange={setManualHeight} />
            <button type="button" aria-pressed={!manualHeight} onClick={() => setManualHeight(0)}>自动高度</button>
          </div>}
          {mode === 'sunburst' || radial ? <div className="taxonomy-explorer__height" role="group" aria-label={`${bodySizeChart}尺寸`}>
            <span>主体大小</span>
            <Slider.Root className="chart-zoom-slider" min={40} max={100} step={1} value={[bodySize]}
              onValueChange={([value]) => setBodySize(value)}>
              <Slider.Track className="chart-zoom-slider__track">
                <Slider.Range className="chart-zoom-slider__range" />
              </Slider.Track>
              <Slider.Thumb className="chart-zoom-slider__thumb" aria-label={`${bodySizeChart}主体大小`} aria-valuetext={`${bodySize}%`} />
            </Slider.Root>
            <span className="chart-zoom-toolbar__value" aria-hidden="true">{bodySize}%</span>
          </div> : null}
        </div>
      </div>
    </section>
  );

  return (
    <div className="taxonomy-explorer" ref={hostRef}>
      <div className="taxonomy-explorer__setup">
        <section className="taxonomy-explorer__location" aria-label="分类定位">
          {fullscreen ? searchField : <WorkspaceSlot name="filters">{searchField}</WorkspaceSlot>}
          {(focused || sunburstView === 'others') && <nav className="taxonomy-explorer__path" aria-label="当前分类路径">
            <button type="button" onClick={mode === 'treemap' && focused && !focused.parentId ? returnToTreemapParent : restore}>完整范围</button>
            {focused ? breadcrumbs.map(entry => (
              <button type="button" key={entry.id} onClick={() => {
                if (mode === 'radialtree') focusRadialBranch(entry);
                else if (mode === 'treemap' && entry.id === focused.parentId) returnToTreemapParent();
                else {
                  if (entry.id !== focusId) setTreemapReturnId('');
                  setFocusId(entry.id);
                }
              }}>{entry.name}</button>
            )) : sunburstView === 'others' ? <span>Others 合并门明细</span> : null}
          </nav>}
          {searchQuery && <TaxonomyMatches key={searchQuery} matches={matches} expandable={mode === 'sankey' || radial}
            onLocate={(node, keyboard) => {
              setSearch('');
              if (keyboard) searchRef.current?.focus({ preventScroll: true });
              if (mode === 'sankey' && node.sourceMembers?.length) openSankeyBranch(node);
              else focusNode(node);
            }} />}
          <div role="status" className="taxonomy-explorer__status">
            {expansionNote ? <div>{expansionNote}</div> : null}
            {status}
          </div>
        </section>
        {fullscreen ? settings : <WorkspaceSlot name="style">{settings}</WorkspaceSlot>}

      </div>
      <section className="taxonomy-explorer__chart" aria-label="分类图形">
        <TaxonomyViewport ref={viewportRef} mode={mode} height={height}>
          {isTree ? <ZoomableChartViewport world={treeWorld} insets={radial ? RADIAL_TREE_INSETS : TREE_CAMERA_INSETS}
            navigationBottomInset={radial ? RADIAL_TREE_BOTTOM_INSET : undefined}
            navigationActions={radial ? otherActions : null}
            preview={treePreview} resetKey={JSON.stringify([mode, focusId, cameraReset])}
            overlayZoomToolbar={radial} fitTopPadding={radial ? RADIAL_TREE_OVERLAY_HEIGHT : 0}
            viewportHeight={radial ? heightSetting + RADIAL_TREE_OVERLAY_HEIGHT : treeWorld.height}
            initialNavigationOpen={false} onNavigationOpenChange={setTreePreviewOpen} wheelZoom={false}
            ariaLabel={mode === 'treemap' ? '矩形树图' : '放射树图'}>
            {({ camera }) => (
              <div className="taxonomy-tree-camera-clip">
                <div className="taxonomy-tree-camera"
                  style={{ width: treeWorld.width, transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.k})` }}>
                  {mode === 'treemap' ? <TreemapRenderer key={focusId || 'complete-treemap'}
                    option={displayOption} size={treeWorld} onReady={handleTreemapReady}
                    onClick={handleTreemapClick} exportNote={exportNote}
                    leafFocusName={focused && !focused.children?.length ? treemapLabel({ name: focused.name, data: focused }) : null}
                    onReturn={returnToTreemapParent}
                    returnHighlight={indexed.byId.get(treemapReturnId)} />
                    : <RadialTreeRenderer key={radialRenderKey}
                      option={displayOption} size={treeWorld}
                      onReady={chart => {
                        chartRef.current = { getEchartsInstance: () => chart };
                        setTreeChart(chart);
                        window.requestAnimationFrame(() => resizeChartToContainer(chart));
                      }} onClick={handleRadialClick} exportNote={exportNote} />}
                </div>
              </div>
            )}
          </ZoomableChartViewport> : <div className={className}>
            {mode === 'sunburst' ? (
              <SunburstRenderer
                chartRef={chartRef}
                option={displayOption}
                size={sunburstLayout.size}
                sizePercent={sunburstSize}
                labelsVisible={labelsVisible}
                view={sunburstView}
                onReady={handleSunburstReady}
                onClick={handleSunburstClick}
                onRootToNode={handleSunburstRootToNode}
                legendContent={(sunburstModel?.legendItems || []).flatMap(item => [
                  renderPhylumLegendRow(item),
                  ...(item.children || []).map(child => renderPhylumLegendRow(child)),
                ])}
                legendItems={sunburstModel?.legendItems || []}
                hasMergedPhyla={sunburstModel?.mergedPhyla?.length > 0}
                exportNote={exportNote}
              />
            ) : mode === 'sankey' ? (
              <SankeyRenderer
                option={displayOption}
                opts={sankeyOpts}
                constraints={sankeyCanvasConstraints}
                height={sankeyCanvasHeight}
                onClick={({ dataType, data: node }) => {
                  if (dataType !== 'node' || !node) return;
                  if (node.sourceMembers?.length) openSankeyBranch(node);
                  else inspect(node);
                }} exportNote={exportNote}
                onReady={chart => {
                  sankeyInstanceRef.current = chart;
                  setSankeyChart(chart);
                  window.requestAnimationFrame(() => resizeChartToContainer(chart));
                }}
              />
            ) : null}
          </div>}
        </TaxonomyViewport>
      </section>
      {mode === 'sankey' ? <EChartPageNavigation chart={sankeyChart} enabled={overviewVisible} ariaLabel="桑基图全局预览"
        previewKey={displayOption}
        minTopVisibleHeight={adjustsWidth && overviewVisible ? 300 : undefined}
        actions={otherActions}
      /> : null}
      {selectedNode ? <section className="taxonomy-explorer__card taxonomy-explorer__detail" aria-label="分类节点详情">
        <h4>分类节点详情</h4><p><strong>{selectedNode.label || selectedNode.name}</strong></p><p>{selectedNode.fullPath || selectedNode.pathNames?.join(' > ')}</p>
        <dl className="taxonomy-explorer__facts">
          {taxonomyValueFacts(selectedNode, semantics, selectedNode.detailParentValue ?? indexed.byId.get(selectedNode.parentId)?.value)
            .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <p>{selectedNode.aggregationKind === 'sankey_layout_compression' ? '桑基布局压缩合并' : selectedNode.isMergedPhyla ? '旭日图门级展示合并' : selectedNode.mergedCount ? '分类树长尾展示合并' : '直接展示分类节点'}</p>
        {selectedNode.sourceMembers?.length ? <><p>直接合并成员 {selectedNode.sourceMembers.length} 项；成员内可能还包含子层级聚合，点击可继续查看。</p>
          <div className="taxonomy-explorer__members">{selectedNode.sourceMembers.slice((memberPage - 1) * 30, memberPage * 30).map((node, index) => <button type="button" key={node.id || index} onClick={() => inspect(node.fullPath ? node : { ...node, detailParentValue: selectedNode.value, fullPath: `${selectedNode.fullPath || selectedNode.name} > ${node.name}` })}>{node.name} · {preciseTaxonomy(node.value)}{node.sourceMembers?.length ? '（可查看内部合并）' : ''}</button>)}</div>
          <PaginationControls page={memberPage} pageCount={Math.ceil(selectedNode.sourceMembers.length / 30)}
            onPageChange={setMemberPage} ariaLabel="合并成员分页" />
        </> : selectedNode.mergedCount ? <p>此版本未带成员结构，可在下方筛选与合并明细或完整结果查询核对成员。</p> : null}
        {selectedNode.children?.length ? <div className="taxonomy-explorer__members">{selectedNode.children.map(node => <button type="button" key={node.id || node.name} onClick={() => focusNode({ ...node, detailParentValue: selectedNode.value, fullPath: node.fullPath || `${selectedNode.fullPath || selectedNode.name} > ${node.name}` })}>{node.name} · {preciseTaxonomy(node.value)}</button>)}</div> : null}
      </section> : null}
      <ChartSupplement>
        <ResultAction kind="info" title="图表解读与聚合规则" summary={`${semantics.unit} · ${semantics.sampleCount || '未知'} 个样本`}>
          <div className="taxonomy-explorer__guide">
            <section>
              <h4>丰度与占比</h4>
              <p>当前投影按门、纲、属、物种分层。整图占比以累计值 {preciseTaxonomy(semantics.total)} 为分母，父级占比以对应父节点为分母。</p>
            </section>
            <section>
              <h4>浏览与定位</h4>
              <p>{mode === 'treemap' ? '矩形面积对应当前分支丰度。默认展示三层，点击节点可聚焦，缩放栏和全局预览可调整视野。' : mode === 'sunburst' ? '点击分支可聚焦，点击 Others 可查看合并门。使用分类路径或返回按钮可回到上一级，右下图例显示完整范围各门占比。' : mode === 'radialtree' ? '分类树显示分类归属，默认展示前三层。点击分支可聚焦，点击中心节点返回上一级，点击末端节点可查看详情。分支关系来自分类注释。' : '连线表示分类归属，线宽与累计丰度成正比。可悬停查看精确数值，点击或拖动全局预览定位。窄屏可横向滚动画布。'}</p>
              {canExpandOther ? <p>点击 Other 节点或查找结果可展开对应分支。全局预览提供分支开合操作。</p> : null}
            </section>
            <section>
              <h4>聚合口径</h4>
              <p>Other 是长尾展示合并，Unclassified 表示来源分类缺失。{mode === 'sunburst' ? '旭日图将占整图 <1% 的门合为 Others，图例保留各门原占比。' : ''}聚合保留累计数值和分类归属，原始记录可在完整结果中查询。</p>
              {aggregationRules.length ? <p>各层级在同一父节点内按累计丰度排序并保留首位，其余按下表规则筛选。</p> : null}
              {aggregationRules.length ? <DataTableViewport ariaLabel="分类层级聚合规则">
                <thead><tr>{['层级', '最多保留项数', '最低父级占比', '合并标签'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
                <tbody>{aggregationRules.map(([rank, rule]) => <tr key={rank}>
                  <th scope="row">{rank}</th><td>{rule.limit}</td><td>{preciseTaxonomy(rule.min_ratio * 100)}%</td><td>{rule.other}</td>
                </tr>)}</tbody>
              </DataTableViewport> : null}
            </section>
            <section>
              <h4>图像导出</h4>
              <p>{exportNote}。{mode === 'treemap' ? '矩形树图按导出尺寸重新布局，保留当前分支。' : mode === 'sunburst' ? '旭日图导出将完整图例放在右侧。' : ''}</p>
            </section>
          </div>
        </ResultAction>
      </ChartSupplement>
    </div>
  );
}

export default TaxonomyChart;
