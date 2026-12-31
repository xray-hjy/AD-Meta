import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { ColorVisionProvider } from '../../../shared/accessibility/ColorVisionContext';
import TaxonomyChart from './TaxonomyChart';

const mockEChartsProps = vi.hoisted(() => vi.fn());

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => vi.unstubAllGlobals());

vi.mock('./TaxonomyEChart', () => ({
  __esModule: true,
  default: props => {
    const React = require('react');
    mockEChartsProps(props);
    return React.createElement('div', { 'data-testid': 'echarts' });
  },
}));

vi.mock('../../../shared/charts/viewport/useAvailableViewport', () => ({
  default: () => ({ width: 1228, height: 1180 }),
}));

vi.mock('../../../shared/charts/echarts/EChartPageNavigation', () => ({
  default: ({ actions }) => actions,
}));

vi.mock('../../../shared/charts/viewport/pageChartGeometry', () => ({
  navigatePageChart: vi.fn(),
  pageChartGeometry: vi.fn(),
}));

const sankeyPayload = {
  kind: 'taxonomy_sankey',
  source: 'taxonomy',
  nodes: [
    {
      name: 'phylum',
      label: 'Firmicutes',
      rank: 'phylum',
      depth: 0,
      value: 10,
      mergedCount: 0,
    },
    {
      name: 'phylum/other-species',
      label: 'Other species',
      rank: 'species',
      depth: 1,
      value: 3,
      mergedCount: 4,
    },
  ],
  links: [
    {
      source: 'phylum',
      target: 'phylum/other-species',
      value: 3,
    },
  ],
  layout: {
    width: 2200,
    height: 16_000,
    nodeGap: 14,
    maxDepth: 3,
    maxColumnCount: 160,
  },
};

const sunburstPayload = [
  {
    name: 'Bacteroidota',
    value: 10,
    children: [
      { name: 'Bacteroidia', value: 8 },
      { name: 'Other classes', value: 2 },
    ],
  },
];

beforeEach(() => {
  mockEChartsProps.mockClear();
});

test.each(['treemap', 'sunburst', 'radialtree', 'sankey'])('%s 搜索定位后收起列表，键盘焦点返回搜索框', mode => {
  const sankey = mode === 'sankey';
  render(<TaxonomyChart data={sankey ? sankeyPayload : sunburstPayload} mode={mode} />);
  const search = screen.getByRole('searchbox', { name: '查找分类名称或路径' });
  fireEvent.change(search, { target: { value: sankey ? 'firmicutes' : 'bacteroidota' } });
  const results = screen.getByRole('region', { name: '分类查找结果' });
  fireEvent.click(within(results).getAllByRole('button')[0]);
  expect(results).not.toBeInTheDocument();
  expect(search).toHaveValue('');
  expect(search).toHaveFocus();
  expect(screen.getByLabelText('分类定位')).toHaveTextContent(sankey ? '已高亮桑基节点' : 'Bacteroidota');
});

test('可定位第 30 项以后的分类，修改检索词会回到首屏', () => {
  const data = Array.from({ length: 35 }, (_, i) => ({ name: `Taxon_${i + 1}`, value: 35 - i }));
  render(<TaxonomyChart data={data} mode="treemap" />);
  const search = screen.getByRole('searchbox', { name: '查找分类名称或路径' });
  const query = value => fireEvent.change(search, { target: { value } });
  const results = () => within(screen.getByRole('region', { name: '分类查找结果' }));
  query('Taxon');
  expect(results().getByRole('status')).toHaveTextContent('1–30');
  fireEvent.click(results().getByRole('button', { name: '下一页' }));
  expect(results().getByRole('status')).toHaveTextContent('31–35');
  expect(results().getAllByRole('button', { name: /^Taxon_/ })).toHaveLength(5);
  query('Taxon_');
  expect(results().getByRole('status')).toHaveTextContent('1–30');
  query('Taxon_99');
  expect(results().getByRole('status')).toHaveTextContent('没有匹配');
  query('Taxon');
  fireEvent.click(results().getByRole('button', { name: '下一页' }));
  fireEvent.click(results().getByRole('button', { name: /^Taxon_35\s*·\s*1$/ }));
  expect(screen.getByLabelText('分类定位')).toHaveTextContent('Taxon_35');
});

test('keeps treemap lineage colors through drill-down and reordering', () => {
  const species = ['uniformis', 'ovatus', 'stercoris', 'fragilis'].map((name, index) => ({
    name: `Bacteroides_${name}`, value: 5 - index, rank: 'species',
  }));
  const other = { name: 'Other species', value: 6, rank: 'species', mergedCount: 26 };
  const genus = { name: 'Bacteroides', value: 20, children: [...species, other] };
  const phylum = {
    name: 'Bacteroidetes', value: 20, children: [{ name: 'Bacteroidia', value: 20, children: [genus] }],
  };
  const firmicutes = { name: 'Firmicutes', value: 25 };
  const chart = data => <TaxonomyChart data={data} mode="treemap" />;
  const { rerender } = render(chart([firmicutes, phylum]));
  const props = () => mockEChartsProps.mock.calls.at(-1)[0];
  const series = () => props().option.series[0];
  const genusInOverview = () => series().data.find(node => node.name === phylum.name).children[0].children[0];
  const fills = node => Object.fromEntries(node.children.map(child => [child.name, child.itemStyle.color]));
  const overviewGenus = genusInOverview();
  const overviewFills = fills(overviewGenus);

  act(() => props().onEvents.click({ data: overviewGenus }));
  const focused = series().data[0];
  expect(focused.itemStyle.color).toBe(overviewGenus.itemStyle.color);
  expect(fills(focused)).toEqual(overviewFills);
  expect(new Set(species.map(node => overviewFills[node.name])).size).toBe(species.length);
  const aggregate = focused.children.find(node => node.name === other.name);
  expect(species.map(node => overviewFills[node.name])).not.toContain(aggregate.itemStyle.color);
  expect(aggregate.itemStyle.decal).toBeUndefined();
  expect(series().label.formatter({ name: aggregate.name, data: aggregate })).toBe('其他物种（26）');

  const leaf = focused.children[0];
  act(() => props().onEvents.click({ data: leaf }));
  expect(series().data[0].name).toBe(leaf.name);
  fireEvent.click(screen.getByRole('button', { name: `返回上一级，当前分类 ${leaf.name}` }));
  expect(series().data[0].name).toBe(genus.name);

  const headerTarget = {
    textConfig: { layoutRect: { x: 0, y: 0, width: 200, height: 20 } },
    transformCoordToLocal: (x, y) => [x, y],
  };
  const clickFocused = offsetY => act(() => props().onEvents.click({
    data: series().data[0],
    event: {
      offsetX: 24,
      offsetY,
      target: { parent: { __hostTarget: headerTarget } },
    },
  }));
  clickFocused(80);
  expect(series().data[0].name).toBe('Bacteroides');
  for (const parent of ['Bacteroidia', 'Bacteroidetes', 'Firmicutes']) {
    clickFocused(10);
    expect(series().data[0].name).toBe(parent);
  }
  expect(series().data).toHaveLength(2);
  expect(fills(genusInOverview())).toEqual(overviewFills);
  const reorderedPhylum = {
    ...phylum,
    children: [{ ...phylum.children[0], children: [{ ...genus, children: [...genus.children].reverse() }] }],
  };
  rerender(chart([reorderedPhylum, firmicutes]));
  expect(fills(genusInOverview())).toEqual(overviewFills);
});

test('uses bounded rendering settings for dense sankey projections', () => {
  render(<TaxonomyChart data={sankeyPayload} mode="sankey" />);

  expect(screen.getByTestId('echarts')).toBeTruthy();
  const props = mockEChartsProps.mock.calls.at(-1)[0];
  expect(props.style.height).toBe(14_440);
  expect(props.option.animation).toBe(false);
  expect(props.option.series[0]).toMatchObject({ id: 'taxonomy-sankey', layoutIterations: 0 });
  expect(props.opts.renderer).toBe('canvas');
  expect(props.opts.devicePixelRatio).toBeLessThanOrEqual(1.5);
  expect(props.autoResize).toBe(false);
  expect(props.option.aria.decal.show).toBe(true);
  expect(props.option.aria.decal.decals).toHaveLength(3);
  const series = props.option.series[0];
  expect(series.emphasis).toMatchObject({ focus: 'adjacency', lineStyle: { color: 'source' } });
  expect(series.links[0].lineStyle.color).toBe(series.levels[0].itemStyle.color);
  expect(props.exportConfig.prepareOption(props.option).series[0].links).toEqual(sankeyPayload.links);
  expect(sankeyPayload.links[0]).not.toHaveProperty('lineStyle');
  expect(props.option.tooltip.transitionDuration).toBe(0);
  expect(props.exportConfig).toMatchObject({
    fileName: 'taxonomy-sankey',
    format: 'png',
    minWidth: 1228,
    minHeight: 14_440,
  });
  expect(props.frameActions).toBe(true);
});

test('clicking Other opens only that lineage with original values and can switch or collapse it', () => {
  const siblingId = 'phylum/other-class-sibling';
  const data = {
    ...sankeyPayload,
    nodes: [
      { ...sankeyPayload.nodes[0], value: 8 },
      { ...sankeyPayload.nodes[1], rank: 'class', label: 'Other classes', sourceMembers: [
        { name: 'Hidden class', rank: 'class', value: 3, children: [
          { name: 'Other genera', rank: 'genus', value: 3, sourceMembers: [
            { name: 'Hidden genus', rank: 'genus', value: 2 },
            { name: 'Another genus', rank: 'genus', value: 1 },
          ] },
        ] },
      ] },
      { name: siblingId, label: 'Other sibling classes', rank: 'class', depth: 1, value: 5,
        fullPath: 'Firmicutes > Other sibling classes', sourceMembers: [
          { name: 'Sibling class', rank: 'class', value: 4 },
          { name: 'Second sibling', rank: 'class', value: 1 },
        ] },
    ],
    links: [...sankeyPayload.links, { source: 'phylum', target: siblingId, value: 5 }],
  };
  render(<TaxonomyChart data={data} mode="sankey" />);
  const props = () => mockEChartsProps.mock.calls.at(-1)[0];
  const series = () => props().option.series[0];
  const clickNode = name => act(() => props().onEvents.click({
    dataType: 'node', data: series().data.find(node => node.name === name),
  }));
  const collapsed = series().data;
  expect(screen.queryByRole('button', { name: '收起当前 Other' })).toBeNull();
  expect(collapsed).toHaveLength(3);
  clickNode(sankeyPayload.nodes[1].name);
  expect(series().data.map(node => node.fullPath)).toEqual([
    'Firmicutes', 'Firmicutes > Hidden class',
    'Firmicutes > Hidden class > Hidden genus', 'Firmicutes > Hidden class > Another genus',
    'Firmicutes > Other sibling classes',
  ]);
  expect(series().links.map(link => link.value)).toEqual([3, 2, 1, 5]);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Hidden genus' } });
  expect(screen.getByRole('button', { name: /Firmicutes > Hidden class > Hidden genus/ })).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Other sibling classes' } });
  fireEvent.click(screen.getByRole('button', { name: /Firmicutes > Other sibling classes/ }));
  expect(series().data.some(node => node.name === sankeyPayload.nodes[1].name)).toBe(true);
  expect(series().data.some(node => node.label === 'Hidden genus')).toBe(false);
  expect(series().links.map(link => link.value)).toEqual([3, 4, 1]);
  fireEvent.click(screen.getByRole('button', { name: '展开全部 Other' }));
  expect(series().data.map(node => node.label)).toEqual([
    'Firmicutes', 'Hidden class', 'Hidden genus', 'Another genus', 'Sibling class', 'Second sibling',
  ]);
  expect(series().links.map(link => link.value)).toEqual([3, 2, 1, 4, 1]);
  fireEvent.click(screen.getByRole('button', { name: '收起全部 Other' }));
  expect(series().data).toEqual(collapsed);
  clickNode(siblingId);
  fireEvent.click(screen.getByRole('button', { name: '收起当前 Other' }));
  expect(series().data).toEqual(collapsed);
});

test('keeps adjacency emphasis and removes only decals when color-blind mode is off', () => {
  render(
    <ColorVisionProvider initialEnabled={false}>
      <TaxonomyChart data={sankeyPayload} mode="sankey" />
    </ColorVisionProvider>
  );

  const props = mockEChartsProps.mock.calls.at(-1)[0];
  expect(props.option.series[0].emphasis.focus).toBe('adjacency');
  expect(props.option.aria.decal.show).toBe(false);
  expect(props.option.series[0].links).toEqual(sankeyPayload.links);
  expect(props.option.hoverLayerThreshold).toBe(1);
});

test('keeps ancestor emphasis and the reusable color-blind palette on the sunburst', () => {
  render(<TaxonomyChart data={sunburstPayload} mode="sunburst" />);

  const props = mockEChartsProps.mock.calls.at(-1)[0];
  expect(props.option.hoverLayerThreshold).toBe(1);
  expect(props.option.series[0].emphasis.focus).toBe('ancestor');
  expect(props.option.aria.decal.show).toBe(true);
  expect(props.option.aria.decal.decals).toHaveLength(3);
  expect(props.exportConfig).toMatchObject({
    fileName: 'taxonomy-sunburst-overview',
    format: 'svg',
  });
  expect(props.frameActions).toBe(true);
  const exportedOption = props.exportConfig.prepareOption(props.option);
  expect(exportedOption.series[0].center).toEqual([520, 500]);
  expect(exportedOption.series[0].radius[1]).toBeLessThan(370);
  expect(exportedOption.graphic).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: 'group' }),
  ]));
});

test('shows merged category counts in sankey tooltips', () => {
  render(<TaxonomyChart data={sankeyPayload} mode="sankey" />);

  const props = mockEChartsProps.mock.calls.at(-1)[0];
  const tooltip = props.option.tooltip.formatter({
    dataType: 'node',
    name: 'phylum/other-species',
    data: sankeyPayload.nodes[1],
  });
  expect(tooltip).toContain('Other species');
  expect(tooltip).toContain('合并小分类: 4');
});
