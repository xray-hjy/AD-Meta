import { selectOption } from '../../../test/selectOption';
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import * as api from '../api/mag';
import { getMagDatasets } from '../../../analysis/cohorts/magCatalog';
import { getMagReleases } from '../releases/magReleaseApi';
import { ApiError } from '../../../shared/api/client';
import MagWorkspacePage from './MagWorkspacePage';

// These workspace integration cases perform several renders and user actions.
// Multi-step MAG cases take 16–19 s under jsdom with coverage, before CI contention.
vi.setConfig({ testTimeout: 45_000 });
// Lazy chart imports can exceed Testing Library's one-second default on Windows.
configure({ asyncUtilTimeout: 5_000 });

vi.mock('../../../analysis/cohorts/magCatalog', () => ({ getMagDatasets: vi.fn() }));
vi.mock('../releases/magReleaseApi', () => ({ getMagReleases: vi.fn() }));
vi.mock('../api/mag', async importOriginal => ({ ...await importOriginal(),
  getMagOverview: vi.fn(), getMagFeatures: vi.fn(), getMagSelectedFeatures: vi.fn(), getMagDistribution: vi.fn(), getMagHeatmap: vi.fn(), getMagSamples: vi.fn(),
  getMagTaxonomy: vi.fn(), getMagQuality: vi.fn(), getMagLineageClusters: vi.fn(), getMagLineageCluster: vi.fn(),
  getMagLineage: vi.fn(), getMagCrosswalk: vi.fn(), getMagCatalog: vi.fn(), getMagRobustness: vi.fn(),
}));
vi.mock('../charts/MagCharts', () => ({ default: ({ view, data, onSelect, onSampleSelect, distributionFocus }) => <div data-testid={`chart-${view}`} data-focus={distributionFocus ? 'focus' : 'full'} data-mag-ids={view === 'features' ? data.items.map(row => row.magId).join(',') : data.feature?.magId}>
  {view === 'distribution' && data.samples.length ? <button onClick={() => onSampleSelect(data.samples[0].sampleId)}>选择样本点</button> : null}
  {view === 'features' ? <button onClick={() => onSelect(data.items[0].magId)}>查看图中 MAG</button> : null}
</div> }));
vi.mock('../lineage/MagLineageOverview', () => ({ default: () => <div data-testid="lineage-overview" /> }));
vi.mock('../charts/MagResearchChart', () => ({ default: () => <div data-testid="lineage-scatter" /> }));

const audit = { version: 'test-cohort', analysisVersion: 'test-source-statistics', dataFingerprint: 'sha123', requestFingerprint: 'scope123', sampleCount: 185,
  groupCounts: { AD: 122, NC: 63 }, magCount: 872, testedFeatureCount: 872, filters: { abundanceThresholdPercent: 0 }, sampleIds: ['CRR1'],
  sources: [{ file: 'artifact:abundance', sha256: 'abcdef123456' }], warnings: [] };
const item = { magId: 'MAG_A', lengthBp: 1000, adMeanPercent: 2, ncMeanPercent: 1, qValue: 0.1 };
const clusterSummary = { clusterId: '100_1', representativeMag: 'MAG_A', memberCount: 2, sourceSampleCount: 2,
  adMemberCount: 1, ncMemberCount: 1, sourceGroups: ['CHN', 'CHN2'], aniMin: 0.949, aniMax: 1,
  alignmentCoverageMin: 0.5, alignmentCoverageMax: 1, below095AniCount: 1, gtdbSpecies: 'Species A',
  completenessPercent: 95, contaminationPercent: 2, mappingStatus: 'matched_exact_ncbi_species_taxid' };
const member = { clusterId: '100_1', representativeMag: 'MAG_A', memberMag: 'MEMBER_A', isRepresentative: false,
  clusterMemberCount: 2, representativeSourceSampleId: 'CRR2', representativeSampleName: 's2', representativeSampleAccession: 'a2',
  representativeDisease: 'AD', representativeGroup: 'CHN2', representativeHpcBatch: '2', memberSourceSampleId: 'CRR1',
  memberSampleName: 's1', memberSampleAccession: 'a1', memberDisease: 'NC', memberGroup: 'CHN', memberHpcBatch: '1',
  memberToRepAni: 0.949, memberToRepAlignmentCoverage: 0.5, aniDirection: 'representative_reference__member_query',
  memberCompletenessPercent: 90, memberContaminationPercent: 3, representativeCompletenessPercent: 95,
  representativeContaminationPercent: 2, representativeScore: 85, secondaryClusterDistanceThreshold: 0.05,
  equivalentAniThreshold: 0.95, clusterMethod: 'average', comparisonAlgorithm: 'fastANI', primaryCluster: '100' };
const crosswalkItem = { magId: 'MAG_A', gtdbSpecies: 'Species A', gtdbReferenceAccession: 'GCA_1', ncbiSpeciesTaxid: '123',
  ncbiOrganismName: 'Species A', krakenSpeciesName: 'Species A', mappingStatus: 'matched_exact_ncbi_species_taxid' };

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  getMagDatasets.mockResolvedValue({ items: [{ key: 'test-cohort', name: 'Test cohort', release: 'sha123', communityResults: { species: { datasetSlug: 'ad-nc-species' }, ko: { datasetSlug: 'ad-nc-ko-abundance' } } }] });
  getMagReleases.mockResolvedValue({ items: [{ key: 'sha123', createdAt: '2026-10-20', isCurrent: true }] });
  api.getMagOverview.mockImplementation(async scope => ({ provenance: { ...audit, sampleCount: scope.ageMin === '120' ? 0 : 185 },
    batches: [], capabilities: { taxonomy: true, quality: true, lineage: true, crosswalk: true }, options: { genders: ['F', 'M'], batches: ['1', '2'], ageMin: 60, ageMax: 89 } }));
  api.getMagFeatures.mockImplementation(async params => ({ provenance: audit, total: params.query ? 1 : 872, items: [{ ...item, magId: params.offset ? 'MAG_B' : 'MAG_A' }] }));
  api.getMagDistribution.mockResolvedValue({ provenance: audit, feature: item, samples: [], boxes: [] });
  api.getMagRobustness.mockImplementation(async ({ revision }) => ({ status: 'unavailable', release: revision }));
  api.getMagHeatmap.mockResolvedValue({ provenance: audit, magIds: ['MAG_A'], features: [item],
    samples: [{ sampleId: 'CRR1', disease: 'AD', batch: '1' }], values: [[2]], displayValues: [[Math.log10(3)]], selection: '丰度概览',
    settings: { colorMode: 'abundance' }, warnings: [], methods: {}, constantMagIds: [],
    selectionAudit: { sourceCount: 872, matchedCount: 872, displayedCount: 1, omittedCount: 871, exclusions: [] } });
  api.getMagSamples.mockResolvedValue({ provenance: audit, items: [] });
  api.getMagTaxonomy.mockResolvedValue({ provenance: audit, rank: 'phylum', topN: 20, items: [{ label: 'Bacillota', count: 2, percent: 66.7 }], totalMagCount: 3,
    distinctTaxonCount: 2, resolvedMagCount: 3, unresolvedMagCount: 0, method: 'GTDB-Tk', version: null, versionNote: '待补' });
  api.getMagQuality.mockResolvedValue({ provenance: audit, items: [{ magId: 'MAG_A', completenessPercent: 95, contaminationPercent: 2, contigN50Bp: 500,
    genomeSizeBp: 1000, totalContigs: 10, inReferenceBand: true }], summary: { totalMagCount: 3, referenceBandCount: 2, completenessMinPercent: 80,
    completenessMaxPercent: 95, contaminationMinPercent: 2, contaminationMaxPercent: 6 }, referenceBand: { label: '参考区间（非 MIMAG 高质量判定）' }, method: 'CheckM2', version: '1.1.0' });
  api.getMagLineageClusters.mockResolvedValue({ provenance: audit, items: [clusterSummary], total: 1, limit: 300, offset: 0,
    summary: { memberMagCount: 8548, representativeMagCount: 872, secondaryClusterCount: 872, sourceSampleCount: 185, below095AniCount: 24 } });
  api.getMagLineageCluster.mockResolvedValue({ provenance: audit, cluster: clusterSummary, items: [member], total: 2, limit: 300, offset: 0 });
  api.getMagLineage.mockImplementation(async id => ({ provenance: audit, queriedMagId: id, queryRole: id === 'MEMBER_A' ? 'member' : 'representative', cluster: clusterSummary,
    member: { ...member, memberMag: id, representativeMag: id === 'MEMBER_A' ? 'MAG_A' : id }, crosswalk: crosswalkItem }));
  api.getMagCatalog.mockResolvedValue({ provenance: audit, scopeKind: 'catalog', total: 2, items: ['MAG_A', 'MAG_B'].map(magId => ({ magId,
    taxonomy: { species: 'Species A', genus: 'Genus A', phylum: 'Bacillota', closestAni: 99, closestAf: 0.8 },
    quality: { completenessPercent: 95, contaminationPercent: 2, gcContent: 0.5, contigN50Bp: 500, genomeSizeBp: 1000, totalContigs: 10 } })) });
  api.getMagCrosswalk.mockResolvedValue({ provenance: audit, items: [crosswalkItem], total: 872, limit: 300, offset: 0,
    statusCounts: { matched_exact_ncbi_species_taxid: 266, ncbi_species_taxid_not_observed_in_reads: 577, no_gtdb_reference: 29 } });
});

const datasets = [
  { slug: 'ad-nc-species', featureKind: 'taxonomy' },
  { slug: 'ad-nc-ko-abundance', featureKind: 'ko' },
];

function chooseMagCount(value) {
  fireEvent.click(screen.getByLabelText('图表显示 MAG 数', { selector: 'button' }));
  const panel = screen.getByRole('dialog');
  if (value === '0') fireEvent.click(within(panel).getByRole('button', { name: '全部匹配' }));
  else fireEvent.change(within(panel).getByRole('spinbutton', { name: '自定义 Top N' }), { target: { value } });
  fireEvent.submit(panel.querySelector('form'));
}

function mount(props = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><MagWorkspacePage datasets={datasets} onDatasetChange={vi.fn()} onDomainChange={vi.fn()} {...props} /></MemoryRouter></QueryClientProvider>);
}

test('keeps the MAG work area in place while the overview and comparison are pending', async () => {
  let finishOverview;
  let finishComparison;
  api.getMagOverview.mockImplementationOnce(() => new Promise(resolve => { finishOverview = resolve; }));
  api.getMagFeatures.mockImplementation(params => params.limit === 20
    ? new Promise(resolve => { finishComparison = resolve; })
    : Promise.resolve({ provenance: audit, total: 1, items: [item] }));
  mount();
  const scope = screen.getByRole('form', { name: 'MAG 样本筛选' });
  expect(within(scope).getByRole('button', { name: '应用筛选' })).toBeDisabled();
  const dataDescription = screen.getByRole('button', { name: '数据与分析口径' });
  expect(dataDescription).toBeVisible();
  fireEvent.click(dataDescription);
  const descriptionPending = within(screen.getByRole('region', { name: 'MAG 数据集信息' })).getByRole('status');
  expect(descriptionPending).toHaveTextContent('正在读取 MAG 数据与样本范围');
  expect(descriptionPending.querySelector('.brand-loader img[src*="microbrain-logo"]')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'MAG 构建与解析流程' })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('group', { name: 'MAG 完整上下游流程' })).toBeNull();
  expect(screen.getByRole('region', { name: 'MAG 丰度对比' })).toHaveTextContent('正在准备 MAG 数据与样本范围');

  await waitFor(() => expect(finishOverview).toBeTypeOf('function'));
  finishOverview({ provenance: audit, batches: [], capabilities: {}, options: { genders: [], batches: [] } });
  const rank = await screen.findByRole('combobox', { name: '图表排名依据' });
  const section = screen.getByRole('region', { name: 'MAG 丰度对比' });
  expect(document.querySelector('.abundance-head__filters')).toContainElement(rank);
  expect(section).toHaveTextContent('正在读取 MAG 图表结果');
  expect(document.querySelector('.abundance-head__meta .chart-context-bar')).toHaveTextContent('185 个样本');
  expect(within(scope).getByRole('button', { name: '应用筛选' })).toBeEnabled();
  expect(screen.queryByTestId('chart-features')).not.toBeInTheDocument();

  await waitFor(() => expect(finishComparison).toBeTypeOf('function'));
  finishComparison({ provenance: audit, total: 1, items: [item] });
  await screen.findByTestId('chart-features');
  expect(screen.getByRole('region', { name: 'MAG 丰度对比' })).toBe(section);
  expect(document.querySelector('.abundance-head__filters')).toContainElement(rank);
  expect(section).not.toHaveTextContent('正在读取 MAG 图表结果');
});

test('automatically recovers from one transient overview timeout without a retry click', async () => {
  api.getMagOverview.mockRejectedValueOnce(new ApiError('请求超时，请重试', { kind: 'timeout' }));
  mount();
  await waitFor(() => expect(api.getMagOverview).toHaveBeenCalledTimes(2), { timeout: 3000 });
  await screen.findByTestId('chart-features');
  expect(screen.queryByText('数据读取失败')).not.toBeInTheDocument();
});

test('keeps a linked historical MAG release selected when the version list groups the same source inventory', async () => {
  const historicalRelease = 'linked-historical-release';
  sessionStorage.setItem('admeta:evidence:mag-return', JSON.stringify({ datasetKey: 'test-cohort', release: historicalRelease }));
  mount();

  const version = await screen.findByRole('combobox', { name: '选择分析版本' });
  await waitFor(() => expect(version).toHaveTextContent('MAG 分析（历史）'));
  expect(api.getMagOverview).toHaveBeenCalledWith(expect.objectContaining({ release: historicalRelease }), expect.anything());
  fireEvent.click(version);
  expect(screen.getAllByRole('option').map(option => option.textContent.trim())).toEqual(['MAG 分析（当前）']);
});

test('does not automatically retry MAG validation failures', async () => {
  api.getMagOverview.mockRejectedValue(new ApiError('MAG 数据校验失败', { kind: 'server', status: 503 }));
  mount();
  await screen.findByText('MAG 数据校验失败');
  expect(api.getMagOverview).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: '重试', exact: true })).toBeVisible();
});

test('keeps data and processing controls in the single workspace header', async () => {
  api.getMagOverview.mockResolvedValue({ provenance: { ...audit, sampleCount: 1, excludedSampleCount: 184, groupCounts: { AD: 1, NC: 0 } },
    batches: [], capabilities: { taxonomy: true, quality: true, lineage: true }, options: { genders: [], batches: [] } });
  const { container } = mount();
  const toggle = await screen.findByRole('button', { name: '数据与分析口径' });
  expect(container.querySelector('.sidebar')).not.toContainElement(toggle);
  expect(container.querySelectorAll('.main-content .chart-frame')).toHaveLength(1);
  const flow = within(container.querySelector('.abundance-head__title')).getByRole('button', { name: 'MAG 构建与解析流程' });
  expect(flow).toHaveAttribute('aria-expanded', 'false');
  expect(container.querySelector('.mag-processing')).toBeNull();
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('region', { name: 'MAG 数据集信息' })).toBeNull();
  fireEvent.click(toggle);
  const info = screen.getByRole('region', { name: 'MAG 数据集信息' });
  expect(flow).toHaveAttribute('aria-expanded', 'false');
  expect((await within(info).findByText('全量样本数')).nextElementSibling).toHaveTextContent('185');
  expect(within(info).getByText('当前筛选范围').nextElementSibling).toHaveTextContent('1 个样本AD 1 / NC 0');
  expect(within(info).getByText('全量样本数').nextElementSibling).toHaveTextContent('以样本来源记录为准');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('region', { name: 'MAG 数据集信息' })).toBeNull();
});

test('all MAG selection pages the complete ranked collection independently of the result page', async () => {
  const rows = Array.from({ length: 872 }, (_, i) => ({ ...item, magId: `MAG_${i}` }));
  api.getMagFeatures.mockImplementation(async params => ({ provenance: audit, total: rows.length,
    items: rows.slice(params.offset, params.offset + params.limit), rankedIds: rows.map(row => row.magId) }));
  mount();
  await screen.findByTestId('chart-features');
  chooseMagCount('0');
  await waitFor(() => expect(screen.getByTestId('chart-features').dataset.magIds.split(',')).toHaveLength(50));
  expect(screen.getByText(/1–50 项 \/ 共 872 项/)).toBeVisible();
  fireEvent.click(within(screen.getByLabelText('排名结果分页')).getByRole('button', { name: '下一页' }));
  await waitFor(() => expect(screen.getByTestId('chart-features').dataset.magIds.split(',')[0]).toBe('MAG_50'));
  expect(api.getMagFeatures).toHaveBeenCalledWith(expect.objectContaining({ limit: 50, offset: 50, rankLimit: 0, sortBy: 'meanPercent' }), expect.anything());
  expect(screen.getByLabelText('图表显示 MAG 数')).toHaveTextContent('全部 MAG');
  fireEvent.click(screen.getByRole('button', { name: '展开对象池' }));
  expect(screen.getByLabelText('对象面板 Top N MAG')).toHaveTextContent('全部 MAG');
});

test('preserves overview expansion and selected workflow step while sample scope refreshes', async () => {
  const complete = { ...audit, excludedSampleCount: 0,
    processing: { sampleCount: 185, assessedBins: 9133, qualifiedBins: 8548, representativeMags: 872 },
    modules: { samples: { groupCounts: { AD: 122, NC: 63 } }, lineage: { parameters: { completeness: 50, contamination: 10 } } } };
  let finish;
  api.getMagOverview.mockImplementation(scope => scope.batch === '2' ? new Promise(resolve => { finish = resolve; }) : Promise.resolve({
    provenance: complete, batches: [], capabilities: { quality: true, lineage: true }, options: { genders: [], batches: ['1', '2'] },
  }));
  mount();
  await screen.findByTestId('chart-features');
  fireEvent.click(screen.getByRole('button', { name: '数据与分析口径' }));
  const flow = screen.getByRole('button', { name: 'MAG 构建与解析流程' });
  fireEvent.click(flow);
  const graph = screen.getByRole('group', { name: 'MAG 完整上下游流程' });
  fireEvent.click(within(graph).getByRole('button', { name: /质量评估与筛选/ }));
  fireEvent.click(flow);
  expect(screen.queryByRole('group', { name: 'MAG 完整上下游流程' })).toBeNull();
  fireEvent.click(flow);
  expect(within(graph).getByRole('button', { name: /质量评估与筛选/ })).toHaveAttribute('aria-expanded', 'true');
  selectOption(screen.getByLabelText('HPC_Batch'), '2');
  fireEvent.click(screen.getByRole('button', { name: '应用筛选' }));
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  expect(screen.getByRole('region', { name: '数据与分析口径' })).toHaveAttribute('aria-busy', 'true');
  expect(within(graph).getByRole('button', { name: /质量评估与筛选/ })).toHaveAttribute('aria-expanded', 'true');
  finish({ provenance: { ...complete, sampleCount: 12, excludedSampleCount: 173, groupCounts: { AD: 7, NC: 5 } },
    batches: [], capabilities: { quality: true, lineage: true }, options: { genders: [], batches: ['1', '2'] } });
  await waitFor(() => expect(screen.getByRole('region', { name: '数据与分析口径' })).toHaveAttribute('aria-busy', 'false'));
  expect(screen.getByRole('button', { name: '数据与分析口径' })).toHaveAttribute('aria-expanded', 'true');
  expect(within(graph).getByRole('button', { name: /质量评估与筛选/ })).toHaveAttribute('aria-expanded', 'true');
  expect(within(graph).getByRole('button', { name: /分箱与整合/ })).toHaveTextContent('9,133');
  expect(screen.getByText('当前筛选范围').nextElementSibling).toHaveTextContent('12 个样本AD 7 / NC 5');
});

test('uses button-based module switching and keeps the MAG analysis navigation in sync', async () => {
  const onDatasetChange = vi.fn();
  mount({ onDatasetChange });
  await screen.findByTestId('chart-features');

  expect(screen.queryByRole('link', { name: /MAG 解析/ })).toBeNull();
  expect(screen.getByRole('button', { name: /MAG 解析/ }).getAttribute('aria-current')).toBe('page');
  const summary = screen.getByText('MAG总数').closest('.metric-grid');
  expect(summary).toBeTruthy();
  expect(within(summary).getByText('总样本数')).toBeTruthy();
  expect(within(summary).getByText('AD 组')).toBeTruthy();
  expect(within(summary).getByText('NC 组')).toBeTruthy();

  expect(document.querySelector('.app-subtitle')).toHaveTextContent('MAG 解析');
  expect(screen.getByText('Test cohort', { selector: '.topbar-product__cohort' })).toBeTruthy();
  expect(screen.getByRole('combobox', { name: '选择分析版本' })).toHaveTextContent('MAG 分析（当前）');
  expect(screen.getByText('结果已就绪')).toHaveClass('topbar-status');
  expect(screen.getByText('运行 185 样本 · 当前结果覆盖 185')).toHaveClass('topbar-context__scope');
  expect(screen.getByRole('checkbox', { name: '色盲友好' }).closest('label')).toHaveClass('colorblind-toggle');
  expect(screen.queryByRole('button', { name: '刷新数据' })).toBeNull();

  const navigation = screen.getByRole('navigation', { name: '图表导航' });
  expect(within(navigation).getByText('丰度分析')).toBeTruthy();
  expect(within(navigation).getByText('注释解析')).toBeTruthy();
  expect(within(navigation).getByText('质量与来源')).toBeTruthy();
  expect(within(navigation).getByText('技术质控')).toBeTruthy();
  expect(within(navigation).getByRole('button', { name: /MAG 分类/ })).not.toBeDisabled();
  expect(within(navigation).getByRole('button', { name: /MAG 功能注释.*规划中/ })).toBeDisabled();
  expect(within(navigation).getByRole('button', { name: /MAG 质量/ })).not.toBeDisabled();
  expect(within(navigation).getByRole('button', { name: /来源与去冗余/ })).not.toBeDisabled();
  expect(within(navigation).getByRole('button', { name: /丰度与候选列表/ })).toHaveClass('nav-item--active');
  expect(within(navigation).getByRole('button', { name: /映射与丰度阈值/ })).not.toBeDisabled();
  expect(navigation.querySelectorAll('.nav-item')).toHaveLength(9);
  expect(screen.getByText('已接入：丰度分析、MAG分类、MAG质量、来源与去冗余、技术质控')).toBeTruthy();
  expect(screen.queryByText(/独立外部队列验证/)).toBeNull();
  expect(screen.getByText('待接入：MAG 层面的 KO / CAZyme 等结果')).toBeTruthy();

  fireEvent.click(within(document.querySelector('.sidebar')).getByRole('button', { name: /群落功能/ }));
  expect(onDatasetChange).toHaveBeenCalledWith('ad-nc-ko-abundance', expect.objectContaining({ datasetSlug: 'ad-nc-ko-abundance' }));
});

function openTable(name) {
  const footer = within(document.querySelector('.chart-frame__audit'));
  fireEvent.click(footer.getByRole('button', { name, exact: true }));
}

function activeTable() {
  return within(document.querySelector('.result-dialog[open]'));
}

function closeTable() {
  fireEvent.click(activeTable().getByRole('button', { name: '关闭面板' }));
}

test('loads real-contract entry, pins revision, paginates and opens selected distribution', async () => {
  mount();
  await screen.findByTestId('chart-features');
  expect(api.getMagFeatures).toHaveBeenCalledWith(expect.objectContaining({ revision: 'sha123', limit: 300 }), expect.anything());
  openTable('MAG 结果列表');
  fireEvent.click(activeTable().getByRole('button', { name: '下一页' }));
  await activeTable().findByRole('button', { name: 'MAG_B' });
  fireEvent.click(activeTable().getByRole('button', { name: 'MAG_B' }));
  await screen.findByRole('dialog', { name: 'MAG_B' });
  await waitFor(() => expect(screen.getByRole('button', { name: '查看分布图' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '查看分布图' }));
  await screen.findByTestId('chart-distribution');
  expect(api.getMagDistribution).toHaveBeenLastCalledWith('MAG_B', expect.objectContaining({ revision: 'sha123' }), expect.anything());
});

test('applies a MAG outside the current ranking and carries it from candidates to distribution and heatmap', async () => {
  api.getMagSelectedFeatures.mockResolvedValue({ provenance: audit, items: [{ ...item, magId: 'MAG_B' }], total: 1 });
  mount();
  const chart = await screen.findByTestId('chart-features');
  const panel = within(screen.getByRole('complementary', { name: '研究对象工作区' }));
  expect(panel.getByRole('button', { name: '展开对象池' })).toHaveAttribute('aria-expanded', 'false');
  openTable('MAG 结果列表');
  fireEvent.click(activeTable().getByRole('button', { name: '下一页', exact: true }));
  fireEvent.click(await activeTable().findByRole('button', { name: '加入对象池 MAG_B' }));
  expect(panel.getByRole('button', { name: '收起对象池' })).toHaveAttribute('aria-expanded', 'true');
  expect(chart).toHaveAttribute('data-mag-ids', 'MAG_A');
  fireEvent.click(panel.getByRole('checkbox', { name: '参与绘图 MAG_A' }));
  fireEvent.click(panel.getByRole('button', { name: '应用选择' }));
  await waitFor(() => expect(chart).toHaveAttribute('data-mag-ids', 'MAG_B'));
  expect(api.getMagSelectedFeatures).toHaveBeenLastCalledWith(expect.objectContaining({ revision: 'sha123' }), ['MAG_B'], expect.anything());
  expect(screen.getByLabelText('图表显示 MAG 数', { selector: 'button' })).toHaveTextContent('Top N');
  openTable('MAG 结果列表');
  fireEvent.click(activeTable().getByRole('button', { name: '查看 MAG_B 分布' }));
  await screen.findByTestId('chart-distribution');
  expect(api.getMagDistribution).toHaveBeenLastCalledWith('MAG_B', expect.objectContaining({ revision: 'sha123' }), expect.anything());
  fireEvent.click(panel.getByRole('button', { name: '用已应用对象绘制热图' }));
  await waitFor(() => expect(api.getMagHeatmap).toHaveBeenLastCalledWith(expect.objectContaining({ revision: 'sha123',
    heatmapMode: 'candidate', candidateKind: 'manual', heatmapIds: 'MAG_B', topN: 0 }), expect.anything()));
  fireEvent.click(screen.getByText('恢复默认', { selector: 'button' }));
  await waitFor(() => expect(api.getMagHeatmap).toHaveBeenLastCalledWith(expect.objectContaining({ revision: 'sha123',
    heatmapMode: 'abundance', heatmapIds: '', topN: 20 }), expect.anything()));
  fireEvent.click(within(document.querySelector('.sidebar')).getByRole('button', { name: /丰度与候选列表/ }));
  expect(await screen.findByTestId('chart-features')).toHaveAttribute('data-mag-ids', 'MAG_B');
  chooseMagCount('20');
  await waitFor(() => expect(screen.getByTestId('chart-features')).toHaveAttribute('data-mag-ids', 'MAG_A'));
  expect(panel.getByRole('checkbox', { name: '参与绘图 MAG_B' })).not.toBeChecked();
  api.getMagHeatmap.mockClear();
  fireEvent.click(within(document.querySelector('.sidebar')).getByRole('button', { name: /样本丰度热图/ }));
  expect(await screen.findByRole('combobox', { name: '选行方式' })).toHaveTextContent('丰度概览');
  expect(api.getMagHeatmap).not.toHaveBeenCalledWith(expect.objectContaining({ heatmapIds: 'MAG_B' }), expect.anything());
});

test('keeps chart selection independent of list pagination and sorting, with separate Top N export metadata', async () => {
  mount();
  const chart = await screen.findByTestId('chart-features');
  expect(chart).toHaveAttribute('data-mag-ids', 'MAG_A');
  openTable('MAG 结果列表');
  fireEvent.click(activeTable().getByRole('button', { name: '下一页' }));
  await activeTable().findByRole('button', { name: 'MAG_B' });
  expect(chart).toHaveAttribute('data-mag-ids', 'MAG_A');
  selectOption(screen.getByLabelText('列表排序'), 'qValue');
  await waitFor(() => expect(api.getMagFeatures).toHaveBeenCalledWith(expect.objectContaining({ limit: 300, offset: 0, sortBy: 'qValue', direction: 'asc' }), expect.anything()));
  expect(chart).toHaveAttribute('data-mag-ids', 'MAG_A');
  closeTable();
  fireEvent.click(screen.getByLabelText('图表显示 MAG 数', { selector: 'button' }));
  fireEvent.change(screen.getByRole('spinbutton', { name: '自定义 Top N' }), { target: { value: '50' } });
  fireEvent.click(screen.getByRole('button', { name: '应用', exact: true }));
  selectOption(screen.getByLabelText('图表排名依据'), 'ncMeanPercent');
  await waitFor(() => expect(api.getMagFeatures).toHaveBeenCalledWith(expect.objectContaining({ limit: 50, offset: 0, sortBy: 'ncMeanPercent', direction: 'desc' }), expect.anything()));
  fireEvent.click(screen.getByText('方法、样本范围与运行时输入溯源'));
  const auditPanel = activeTable();
  expect(auditPanel.getByRole('heading', { name: '运行版本与核验' })).toBeVisible();
  expect(auditPanel.queryByRole('region', { name: '输入文件校验清单' })).not.toBeInTheDocument();
  fireEvent.click(auditPanel.getByRole('button', { name: '输入文件校验（1）' }));
  expect(auditPanel.getByRole('columnheader', { name: 'SHA-256' })).toBeVisible();
  expect(auditPanel.getByRole('rowheader', { name: 'artifact:abundance' })).toBeVisible();
  fireEvent.click(auditPanel.getByRole('button', { name: '当前样本 ID（1）' }));
  expect(auditPanel.getByRole('list', { name: '当前样本 ID' })).toHaveTextContent('CRR1');
  const exportLink = auditPanel.getByRole('link', { name: '下载分析溯源 JSON' }).getAttribute('href');
  expect(exportLink).toContain('topN=50');
  expect(exportLink).toContain('chartSortBy=ncMeanPercent');
  expect(exportLink).toContain('sortBy=qValue');
});

test('pins the chosen MAG across list pagination, search and sample scope changes, and opens its source', async () => {
  mount();
  await screen.findByTestId('chart-features');
  fireEvent.click(screen.getByRole('button', { name: '查看图中 MAG' }));
  await screen.findByRole('dialog');
  await waitFor(() => expect(screen.getByRole('button', { name: '查看分布图' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '查看分布图' }));
  await screen.findByTestId('chart-distribution');
  openTable('MAG 结果列表');
  fireEvent.click(activeTable().getByRole('button', { name: '下一页' }));
  await waitFor(() => expect(api.getMagFeatures).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 300 }), expect.anything()));
  expect(screen.getByLabelText('选择 MAG')).toHaveValue('MAG_A');
  closeTable();
  fireEvent.change(screen.getByLabelText('MAG 搜索'), { target: { value: 'MAG_B' } });
  fireEvent.click(screen.getByRole('button', { name: '搜索', exact: true }));
  expect(screen.getByLabelText('选择 MAG')).toHaveValue('MAG_A');
  selectOption(screen.getByLabelText('HPC_Batch'), '2');
  fireEvent.click(screen.getByRole('button', { name: '应用筛选' }));
  await waitFor(() => expect(api.getMagDistribution).toHaveBeenLastCalledWith('MAG_A', expect.objectContaining({ batch: '2' }), expect.anything()));
  await screen.findByTestId('chart-distribution');
  expect(screen.getByRole('region', { name: '所选 MAG 证据摘要' })).toHaveTextContent('BH-FDR');
  fireEvent.click(screen.getByRole('button', { name: '查看该 MAG 来源与去冗余' }));
  await waitFor(() => expect(api.getMagLineage).toHaveBeenCalledWith('MAG_A', expect.objectContaining({ revision: 'sha123' }), expect.anything()));
  expect(await screen.findByLabelText('聚类 / 代表 MAG / GTDB 物种')).toHaveValue('MAG_A');
});

test('folds the plot and evidence together while keeping the sample list independently available', async () => {

  api.getMagDistribution.mockResolvedValue({ provenance: audit, feature: item, boxes: [],
    samples: [{ sampleId: 'CRR_SAMPLE', disease: 'AD', age: 70, gender: 'F', batch: '1', abundancePercent: 2 }] });
  mount();
  await screen.findByTestId('chart-features');
  fireEvent.click(screen.getByRole('button', { name: '查看图中 MAG' }));
  await screen.findByRole('dialog');
  await waitFor(() => expect(screen.getByRole('button', { name: '查看分布图' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '查看分布图' }));
  const chart = await screen.findByTestId('chart-distribution');
  const evidence = screen.getByRole('region', { name: '所选 MAG 证据摘要' });
  const plotSection = chart.closest('.result-section');
  const plot = within(plotSection);
  const plotToggle = plot.getByRole('button', { name: '收起MAG 分布与证据' });
  const sampleToggle = screen.getByRole('button', { name: '样本丰度明细' });
  expect(sampleToggle).toHaveAttribute('aria-expanded', 'false');
  expect(evidence.closest('.result-section')).toBe(plotSection);
  expect(chart.compareDocumentPosition(evidence) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(plotSection.compareDocumentPosition(sampleToggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(plotToggle).queryByText('MAG_A')).toBeNull();
  const header = within(document.querySelector('.abundance-head'));
  const identity = header.getByText('GTDB 分类未解析');
  expect(identity).toBeVisible();
  expect(identity).toHaveAttribute('title', 'MAG_A');
  expect(evidence.querySelectorAll('.mag-stat-grid > *')).toHaveLength(6);
  expect(screen.queryByLabelText('图像格式')).toBeNull();
  fireEvent.click(plotToggle);
  expect(chart).not.toBeVisible();
  expect(evidence).not.toBeVisible();
  expect(identity).toBeVisible(); // Header context stays available while the plot is folded.
  fireEvent.click(sampleToggle);
  const samples = screen.getByRole('region', { name: 'MAG 样本数据' });
  expect(within(samples).getByText('CRR_SAMPLE')).toBeVisible();
  expect(header.getByRole('button', { name: '查看该 MAG 来源与去冗余' })).toBeVisible();
  closeTable();
  expect(samples).not.toBeInTheDocument();
  fireEvent.click(plotToggle);
  expect(screen.getByTestId('chart-distribution')).toBe(chart);
  expect(header.getByLabelText('选择 MAG')).toHaveValue('MAG_A');
  expect(evidence).toBeVisible();
  expect(sampleToggle).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(sampleToggle);
  expect(screen.getByRole('region', { name: 'MAG 样本数据' })).toBeVisible();
  closeTable();
  expect(sessionStorage.getItem('admeta:mag:distribution:fold')).toBe('expanded');

});

test('keeps the chart settings and list page when reopening results with the chart folded', async () => {
  mount();
  await screen.findByTestId('chart-features');
  chooseMagCount('50');
  const footer = within(document.querySelector('.chart-frame__audit'));
  const trigger = footer.getByRole('button', { name: 'MAG 结果列表' });
  expect(trigger.closest('.chart-frame__audit')).toBeTruthy();
  expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  expect(screen.queryByLabelText('列表排序')).toBeNull();
  fireEvent.click(trigger);
  selectOption(screen.getByLabelText('列表排序'), 'qValue');
  await waitFor(() => expect(api.getMagFeatures).toHaveBeenCalledWith(expect.objectContaining({ limit: 300, sortBy: 'qValue' }), expect.anything()));
  fireEvent.click(activeTable().getByRole('button', { name: '下一页' }));
  const row = await activeTable().findByRole('button', { name: 'MAG_B', exact: true });
  const chart = screen.getByTestId('chart-features');
  const plot = within(chart.closest('.result-section'));
  closeTable();
  fireEvent.click(plot.getByRole('button', { name: '收起MAG 丰度对比' }));
  expect(chart).not.toBeVisible();
  expect(row).not.toBeInTheDocument();
  expect(plot.getByRole('button', { name: '展开MAG 丰度对比' })).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(trigger);
  expect(activeTable().getByRole('button', { name: 'MAG_B', exact: true })).toBeVisible();
  expect(activeTable().getByRole('link', { name: '下载全部候选 CSV' })).toBeVisible();
  closeTable();
  fireEvent.click(plot.getByRole('button', { name: '展开MAG 丰度对比' }));
  expect(screen.getByTestId('chart-features')).toBe(chart);
  expect(chart).toBeVisible();
  expect(screen.queryByRole('dialog', { name: 'MAG 结果列表' })).toBeNull();
  expect(screen.getByLabelText('图表显示 MAG 数')).toHaveTextContent('Top 50');
  fireEvent.click(trigger);
  expect(screen.getByLabelText('列表排序')).toHaveTextContent('BH-FDR');
  expect(activeTable().getByRole('button', { name: 'MAG_B', exact: true })).toBeVisible();
  expect(activeTable().getByRole('button', { name: '第 2 页' })).toHaveAttribute('aria-current', 'page');
});

test('remembers independent folding states when returning to the MAG workspace', async () => {
  const first = mount();
  await screen.findByTestId('chart-features');
  fireEvent.click(screen.getByRole('button', { name: '收起MAG 丰度对比' }));
  first.unmount();
  mount();
  expect(await screen.findByRole('button', { name: '展开MAG 丰度对比' })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByTestId('chart-features')).toBeNull();
  openTable('MAG 结果列表');
  expect(screen.getByRole('region', { name: 'MAG 候选列表，可横向滚动' })).toBeVisible();
  closeTable();
  fireEvent.click(screen.getByRole('button', { name: '展开MAG 丰度对比' }));
  expect(await screen.findByTestId('chart-features')).toBeVisible();
});

test.each(['features', 'distribution'])('keeps the %s chart visible when the candidate page fails and can retry the page', async view => {
  const normalFeatures = api.getMagFeatures.getMockImplementation();
  let failPage = true;
  api.getMagFeatures.mockImplementation(params => {
    if (params.offset && failPage) return Promise.reject(new Error('候选页暂时不可用'));
    return normalFeatures(params);
  });
  mount();
  await screen.findByTestId('chart-features');
  if (view === 'distribution') {
    fireEvent.click(screen.getByRole('button', { name: '查看图中 MAG' }));
    await screen.findByRole('dialog');
    await waitFor(() => expect(screen.getByRole('button', { name: '查看分布图' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '查看分布图' }));
    await screen.findByTestId('chart-distribution');
    }
  openTable('MAG 结果列表');
  fireEvent.click(activeTable().getByRole('button', { name: '下一页' }));
  await screen.findByText('MAG 列表加载失败：候选页暂时不可用');
  expect(screen.getByTestId(`chart-${view}`)).toHaveAttribute('data-mag-ids', 'MAG_A');
  failPage = false;
  fireEvent.click(screen.getByRole('button', { name: '重试', exact: true }));
  if (view === 'features') await activeTable().findByRole('button', { name: 'MAG_B', exact: true });
  else await waitFor(() => expect(screen.queryByText('MAG 列表加载失败：候选页暂时不可用')).toBeNull());
  expect(screen.queryByText('MAG 列表加载失败：候选页暂时不可用')).toBeNull();
  expect(screen.getByTestId(`chart-${view}`)).toHaveAttribute('data-mag-ids', 'MAG_A');
});

test('applies shared filters and threshold to charts and downloads, not on each keystroke', async () => {
  mount();
  await screen.findByTestId('chart-features');
  const nav = within(document.querySelector('.sidebar'));
  selectOption(screen.getByLabelText('HPC_Batch'), '2');
  fireEvent.change(screen.getByLabelText('丰度阈值（%）'), { target: { value: '0.01' } });
  expect(api.getMagOverview).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: '应用筛选' }));
  await waitFor(() => expect(api.getMagFeatures).toHaveBeenLastCalledWith(expect.objectContaining({ batch: '2', abundanceThresholdPercent: '0.01', offset: 0 }), expect.anything()));
  await screen.findByTestId('chart-features');
  openTable('MAG 结果列表');
  expect(screen.getByRole('link', { name: '下载所选样本 × 全部 MAG' }).getAttribute('href')).toContain('abundanceThresholdPercent=0.01');
  closeTable();
  fireEvent.click(nav.getByRole('button', { name: /样本丰度热图/ }));
  await screen.findByTestId('chart-heatmap');
  fireEvent.click(screen.getByRole('button', { name: '显示 MAG 数' }));
  fireEvent.change(screen.getByLabelText('自定义热图 MAG 数量'), { target: { value: '50' } });
  fireEvent.click(screen.getByRole('button', { name: '确认数量' }));
  fireEvent.click(screen.getByRole('button', { name: '应用设置' }));
  await waitFor(() => expect(api.getMagHeatmap).toHaveBeenLastCalledWith(expect.objectContaining({ topN: 50, batch: '2' }), expect.anything()));
  fireEvent.click(nav.getByRole('button', { name: /映射与丰度阈值/ }));
  await screen.findByTestId('chart-mapping');
  fireEvent.click(nav.getByRole('button', { name: /MAG 分类/ }));
  await screen.findByTestId('chart-taxonomy');
  expect(screen.queryByLabelText('MAG 样本筛选')).toBeNull();
  expect(screen.getByRole('link', { name: '下载完整分类 CSV' }).getAttribute('href')).toContain('/downloads/taxonomy?revision=sha123');
  selectOption(screen.getByLabelText('分类层级'), 'species');
  await waitFor(() => expect(api.getMagTaxonomy).toHaveBeenLastCalledWith(expect.objectContaining({ rank: 'species', topN: 20 }), expect.anything()));
  fireEvent.click(nav.getByRole('button', { name: /MAG 质量/ }));
  await screen.findByTestId('chart-quality');
  fireEvent.click(screen.getByRole('button', { name: '质量参考区间与判读' }));
  expect(screen.getByText('参考区间（非 MIMAG 高质量判定）；图中阈值不替代包含 rRNA/tRNA 等条件的完整 MIMAG 质量标准。')).toBeTruthy();
  closeTable();
  expect(screen.getByRole('link', { name: '下载完整质量 CSV' }).getAttribute('href')).toContain('/downloads/quality?revision=sha123');
});

test('search resets pagination and applies the same query to complete candidate export', async () => {
  mount();
  await screen.findByTestId('chart-features');
  openTable('MAG 结果列表');
  fireEvent.click(activeTable().getByRole('button', { name: '下一页' }));
  await activeTable().findByRole('button', { name: 'MAG_B' });
  closeTable();
  fireEvent.change(screen.getByLabelText('MAG 搜索'), { target: { value: 'MAG_A' } });
  fireEvent.click(screen.getByRole('button', { name: '搜索', exact: true }));
  openTable('MAG 结果列表');
  await screen.findByRole('button', { name: 'MAG_A' });
  expect(api.getMagFeatures).toHaveBeenLastCalledWith(expect.objectContaining({ query: 'MAG_A', offset: 0 }), expect.anything());
  expect(screen.getByRole('link', { name: '下载全部候选 CSV' }).getAttribute('href')).toContain('query=MAG_A');
});

test('keeps column presets local to display, remembers them, and places controls in their own sections', async () => {
  const first = mount();
  await screen.findByTestId('chart-features');
  openTable('MAG 结果列表');
  const list = screen.getByRole('region', { name: 'MAG 候选列表，可横向滚动' });
  const section = screen.getByRole('dialog', { name: 'MAG 结果列表' });
  expect(within(section).getByLabelText('列表排序')).toBeTruthy();
  expect(screen.getByLabelText('图表显示 MAG 数').closest('.result-section')).not.toBe(section);
  const exportHref = screen.getByRole('link', { name: '下载全部候选 CSV' }).getAttribute('href');
  const requests = api.getMagFeatures.mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: '列设置' }));
  const dialog = screen.getByRole('dialog', { name: '列表列设置' });
  fireEvent.click(within(dialog).getByRole('button', { name: '质量', exact: true }));
  expect(within(list).queryByRole('columnheader', { name: 'AD 均值 %' })).toBeNull();
  expect(within(list).getByRole('columnheader', { name: '完整度 %' })).toBeTruthy();
  expect(within(list).getAllByRole('columnheader')).toHaveLength(5);
  expect(within(list).getByRole('columnheader', { name: 'MAG ID（查看 MAG 研究证据）' })).toHaveClass('mag-feature-table__identity');
  expect(within(dialog).getByRole('checkbox', { name: 'MAG ID 研究证据' })).toBeDisabled();
  expect(screen.getByRole('link', { name: '下载全部候选 CSV' })).toHaveAttribute('href', exportHref);
  expect(api.getMagFeatures).toHaveBeenCalledTimes(requests);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: '列表列设置' })).toBeNull();
  expect(section).toBeVisible();
  expect(screen.getByRole('button', { name: '列设置' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: /列表方向：降序/ }));
  await waitFor(() => expect(api.getMagFeatures).toHaveBeenCalledWith(expect.objectContaining({ limit: 300, direction: 'asc' }), expect.anything()));
  expect(screen.getByTestId('chart-features')).toHaveAttribute('data-mag-ids', 'MAG_A');
  first.unmount();
  mount();
  await screen.findByTestId('chart-features');
  openTable('MAG 结果列表');
  expect(within(screen.getByRole('region', { name: 'MAG 候选列表，可横向滚动' })).getAllByRole('columnheader')).toHaveLength(5);
});

test('shows active classification query and clears it for both list and chart without changing Top N', async () => {
  mount();
  await screen.findByTestId('chart-features');
  chooseMagCount('50');
  fireEvent.change(screen.getByLabelText('MAG 搜索'), { target: { value: 'Roseburia' } });
  fireEvent.click(screen.getByRole('button', { name: '搜索', exact: true }));
  await waitFor(() => expect(api.getMagFeatures).toHaveBeenCalledWith(expect.objectContaining({ query: 'Roseburia', limit: 50, offset: 0 }), expect.anything()));
  expect(api.getMagFeatures).toHaveBeenCalledWith(expect.objectContaining({ query: 'Roseburia', limit: 300, offset: 0 }), expect.anything());
  openTable('MAG 结果列表');
  expect(screen.getByRole('link', { name: '下载全部候选 CSV' }).getAttribute('href')).toContain('query=Roseburia');
  closeTable();
  fireEvent.click(screen.getByRole('button', { name: '清除搜索' }));
  await waitFor(() => expect(api.getMagFeatures).toHaveBeenCalledWith(expect.objectContaining({ query: '', limit: 50, offset: 0 }), expect.anything()));
  expect(screen.getByLabelText('MAG 搜索')).toHaveValue('');
  expect(screen.getByLabelText('图表显示 MAG 数')).toHaveTextContent('Top 50');
});

test('empty scope is explicit and invalid age order is not submitted', async () => {
  mount();
  await screen.findByTestId('chart-features');
  fireEvent.change(screen.getByLabelText('最低年龄'), { target: { value: '120' } });
  fireEvent.change(screen.getByLabelText('最高年龄'), { target: { value: '60' } });
  fireEvent.click(screen.getByRole('button', { name: '应用筛选' }));
  expect(screen.getByRole('alert').textContent).toContain('最低年龄不能大于');
  expect(api.getMagOverview).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('最高年龄'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: '应用筛选' }));
  await screen.findByText('当前图表暂无可展示数据');
});

test('invalid data package is shown as an error with no false chart or download', async () => {
  api.getMagOverview.mockRejectedValue(new Error('MAG 数据校验失败：请联系数据维护负责人'));
  mount();
  await screen.findByText(/MAG 数据校验失败/);
  expect(screen.queryByTestId('chart-features')).toBeNull();
  expect(screen.queryByRole('link', { name: '下载全部候选 CSV' })).toBeNull();
});

test('renders paginated lineage, evidence chain and explicit crosswalk states', async () => {
  mount();
  await screen.findByTestId('chart-features');
  fireEvent.click(screen.getByRole('button', { name: /来源与去冗余/ }));

  expect(await screen.findByText('8,548')).toBeTruthy();
  expect(screen.getByText('24')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '来源范围' }));
  await waitFor(() => expect(screen.getByText(/来源组沿用元数据 Group/)).toBeVisible());
  fireEvent.click(screen.getByRole('button', { name: '下载数据' }));
  const downloads = screen.getByRole('dialog', { name: '下载数据' });
  expect(within(downloads).getByRole('link', { name: '下载去冗余关系 CSV' }).getAttribute('href')).toContain('revision=sha123');
  expect(within(downloads).getByRole('link', { name: '下载分类对应 CSV' }).getAttribute('href')).toContain('revision=sha123');
  fireEvent.keyDown(downloads, { key: 'Escape' });
  expect(await screen.findByRole('button', { name: 'MEMBER_A' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'MEMBER_A' }));
  expect(await screen.findByRole('region', { name: '单 MAG 证据链' })).toHaveTextContent('实际 ANI 0.949');
  expect(screen.getByRole('region', { name: '单 MAG 证据链' })).toHaveTextContent('跨队列验证');
  expect(screen.getByRole('region', { name: 'MAG 物种 crosswalk，可横向滚动' })).toHaveTextContent('精确匹配');
  expect(api.getMagLineageClusters).toHaveBeenCalledWith(expect.objectContaining({ limit: 300, offset: 0 }), expect.anything());
  expect(api.getMagLineageCluster).toHaveBeenCalledWith('100_1', expect.objectContaining({ limit: 300 }), expect.anything());
});

test('MAG details preserve the chart and list page while distinguishing member abundance from representative abundance', async () => {
  mount();
  const chart = await screen.findByTestId('chart-features');
  openTable('MAG 结果列表');
  fireEvent.click(activeTable().getByRole('button', { name: '下一页' }));
  const row = await activeTable().findByRole('button', { name: 'MAG_B', exact: true });
  fireEvent.click(row);
  const drawer = await screen.findByRole('dialog', { name: 'MAG_B' });
  await waitFor(() => expect(api.getMagDistribution).toHaveBeenCalledWith('MAG_B', expect.anything(), expect.anything()));
  fireEvent.click(within(drawer).getByRole('tab', { name: '分类证据' }));
  expect(await within(drawer).findByText('最近参考', { exact: true })).toBeTruthy();
  fireEvent.click(within(drawer).getByRole('button', { name: '关闭 MAG 详情' }));
  expect(screen.getByTestId('chart-features')).toBe(chart);
  expect(activeTable().getByRole('button', { name: 'MAG_B', exact: true })).toBe(row);
  expect(activeTable().getByRole('button', { name: '第 2 页' })).toHaveAttribute('aria-current', 'page');
  closeTable();
  fireEvent.click(screen.getByRole('button', { name: /来源与去冗余/ }));
  // This view is lazy-loaded. Wait for its member request before repeatedly
  // traversing the full workspace's accessibility tree for the row button.
  await waitFor(() => expect(api.getMagLineageCluster).toHaveBeenCalled());
  fireEvent.click(await screen.findByRole('button', { name: 'MEMBER_A', exact: true }));
  const memberDrawer = await screen.findByRole('dialog');
  expect(await within(memberDrawer).findByText(/当前成员未单独进入代表 MAG 丰度矩阵/)).toHaveTextContent('MAG_A');
  await waitFor(() => expect(api.getMagDistribution).toHaveBeenLastCalledWith('MAG_A', expect.anything(), expect.anything()));
  fireEvent.click(within(memberDrawer).getByRole('tab', { name: '质量与组装' }));
  expect(within(memberDrawer).getByText(/以下组装指标属于代表 MAG/)).toHaveTextContent('MAG_A');
});

test('joins optional adjusted columns by MAG ID and uses complete-cohort evidence in the drawer', async () => {
  const revised = { status: 'ready', release: audit.dataFingerprint,
    summary: { release: audit.dataFingerprint, projectAccession: 'PRJCA022804', sampleCount: 185, cohortSampleCount: 185,
      testedAdjusted: 872, testedUnadjusted: 872, belowFdrAdjusted: 0, fdrAlpha: 0.05,
      covariates: ['age', 'gender', 'batch'], covariateNotes: [], batchSourceColumn: 'HPC_Batch' } };
  const unadjusted = { status: 'estimated', beta: 0.321, ciLow: -0.37, ciHigh: 1.01, pValue: 0.201, qValue: 0.716 };
  const adjusted = { status: 'estimated', beta: -0.124, ciLow: -1.15, ciHigh: 0.913, pValue: 0.38, qValue: 0.824 };
  api.getMagRobustness.mockImplementation(async ({ magId }) => magId ? { ...revised,
    association: { magId, adCount: 122, ncCount: 63, unadjusted, adjusted },
    sensitivity: [{ excludedBatch: '3', adCount: 91, ncCount: 54, estimate: { status: 'unavailable', reason: '测试设计秩不足' } }],
  } : { ...revised, items: [{ magId: 'MAG_B', beta: 0.098, qValue: 0.599 }, { magId: 'MAG_A', beta: -0.124, qValue: 0.824 }] });
  mount();
  await screen.findByTestId('chart-features');
  expect(screen.queryByRole('button', { name: /研究拓展/ })).toBeNull();
  expect(screen.queryByRole('columnheader', { name: /校正 β/ })).toBeNull();
  openTable('MAG 结果列表');
  fireEvent.click(screen.getByRole('button', { name: '显示协变量校正' }));
  expect(await screen.findByRole('columnheader', { name: /校正 β.*完整队列/ })).toBeVisible();
  const table = screen.getByRole('region', { name: /MAG 候选列表/ });
  const candidate = within(table).getByRole('button', { name: 'MAG_A', exact: true });
  expect(within(candidate.closest('tr')).getByTitle('-0.124')).toHaveTextContent('-0.124');
  fireEvent.click(candidate);
  const drawer = await screen.findByRole('dialog', { name: 'MAG_A' });
  expect(await within(drawer).findByText(/完整队列 · 185 样本 · AD 122 \/ NC 63/)).toBeVisible();
  expect(within(drawer).getAllByText('未达 FDR 阈值 0.05')).toHaveLength(2);
  expect(within(drawer).getByText(/无法估计 · 测试设计秩不足/)).toBeInTheDocument();
  expect(api.getMagRobustness.mock.calls.map(([params]) => params)).toEqual([
    { revision: audit.dataFingerprint }, { revision: audit.dataFingerprint, magId: 'MAG_A' },
  ]);
});


test('focus changes the view only and a sample click opens and locates its detail row', async () => {
  api.getMagDistribution.mockResolvedValue({ provenance: audit, feature: item,
    samples: [{ sampleId: 'CRR1', disease: 'AD', abundancePercent: 0.000123456789, age: 70, gender: 'F', batch: '2' }],
    boxes: [{ group: 'AD', values: [0, 0, 0, 0, 0] }] });


  mount();
  await screen.findByTestId('chart-features');
  fireEvent.click(screen.getByRole('button', { name: '查看图中 MAG' }));
  await screen.findByRole('dialog');
  await waitFor(() => expect(screen.getByRole('button', { name: '查看分布图' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '查看分布图' }));
  const chart = await screen.findByTestId('chart-distribution');
  const calls = api.getMagDistribution.mock.calls.length;
  const rangeControls = within(document.querySelector('.abundance-head__filters')).getByRole('group', { name: '分布显示范围' });
  expect(rangeControls.closest('header')).toHaveClass('abundance-head');
  fireEvent.click(within(rangeControls).getByRole('button', { name: '放大主体' }));
  expect(chart).toHaveAttribute('data-focus', 'focus');
  expect(api.getMagDistribution).toHaveBeenCalledTimes(calls);
  fireEvent.click(within(rangeControls).getByRole('button', { name: '完整范围' }));
  expect(chart).toHaveAttribute('data-focus', 'full');
  fireEvent.click(screen.getByRole('button', { name: '选择样本点' }));
  await screen.findByRole('dialog', { name: '样本丰度明细' });
  expect(screen.getByRole('button', { name: '下载当前 MAG 样本丰度 CSV' })).toBeVisible();
  expect(screen.getByRole('cell', { name: 'CRR1', exact: true }).closest('tr')).toHaveClass('mag-sample-selected');
  closeTable();
  fireEvent.click(screen.getByRole('button', { name: '结果排序与下载' }));
  const menu = screen.getByRole('dialog', { name: 'MAG 结果排序与下载' });
  expect(within(menu).queryByRole('button', { name: '下一页' })).toBeNull();
});
