import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import App from './app/App';
import { fetchJson } from './shared/api/client';
import { queryClient } from './shared/api/queryClient';

// jsdom cannot parse Swiper 14's native CSS nesting; retain its real JS.
// Vendor styles and motion geometry are checked in the browser.
vi.mock('swiper/css', () => ({}));
vi.mock('swiper/css/effect-coverflow', () => ({}));
vi.mock('swiper/css/free-mode', () => ({}));

vi.mock('./shared/api/client', async importOriginal => ({
  ...await importOriginal(), fetchJson: vi.fn(),
}));

vi.mock('./analysis/abundance/BarChart', () => ({
  default: () => <div data-testid="bar-chart" />,
}));

vi.mock('./modules/species/abundance/phylum/PhylumChart', () => ({
  default: ({ featureKind, featureLabel }) => (
    <div data-testid="phylum-chart" data-feature-kind={featureKind} data-feature-label={featureLabel} />
  ),
}));

vi.mock('./modules/function/ko/contribution/KoContributionChart', () => ({
  default: ({ data }) => (
    <div data-testid="ko-contribution-chart" data-item-count={data?.items?.length || 0} />
  ),
}));

vi.mock('./modules/species/boxplot/BoxPlot', () => ({ default: () => <div data-testid="boxplot-chart" /> }));

vi.mock('./modules/species/differential-heatmap/Heatmap', () => ({ default: () => <div data-testid="heatmap-chart" /> }));

vi.mock('./modules/function/ko/detection/DetectionHeatmap', () => ({ default: () => <div data-testid="detection-chart" /> }));

vi.mock('./modules/function/ko/differential/KoLdaBarChart', () => ({ default: () => <div data-testid="lda-chart" /> }));

vi.mock('./modules/species/taxonomy/TaxonomyChart', () => ({ default: () => <div data-testid="taxonomy-chart" /> }));

vi.mock('./modules/species/ordination/PCAPlot', () => ({ default: () => <div data-testid="pca-chart" /> }));

vi.mock('./modules/species/ordination/PCoAPlot', () => ({ default: () => <div data-testid="pcoa-chart" /> }));

let datasets;
let summaries;
let analysisRuns;
const catalogUrl = '/api/analysis-runs?includeFeatureCounts=false';

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.pushState({}, '', '/analysis/abundance');
  datasets = [{
    slug: 'ad-nc-ko-abundance',
    name: 'AD vs NC KO Abundance',
    featureKind: 'ko',
  }];
  summaries = {
    'ad-nc-ko-abundance': {
      datasetName: 'AD vs NC KO Abundance',
      featureKind: 'ko',
      featureLabel: 'KO',
      totalSamples: 4,
      adSamples: 2,
      ncSamples: 2,
      totalFeatures: 3,
    },
  };
  analysisRuns = [{
    key: 'ad-nc-baseline',
    name: 'AD/NC 群落分析基线',
    isDefault: true,
    versionStatus: 'current',
    sampleCount: 4,
    artifacts: [{
      key: 'ko-abundance',
      type: 'ko_abundance',
      datasetSlug: 'ad-nc-ko-abundance',
      sampleCount: 4,
    }],
  }];

  fetchJson.mockImplementation(async url => {
    if (url === '/api/mag/datasets') {
      return { items: [{ key: 'test-cohort', name: 'Test cohort', communityResults: {
        ko: { datasetSlug: 'ad-nc-ko-abundance', runKey: 'ad-nc-baseline' },
      } }] };
    }
    if (url === catalogUrl) {
      return analysisRuns;
    }
    if (url === '/api/datasets') {
      return datasets;
    }
    if (/^\/api\/analysis-runs\/[^/]+\/samples\?/.test(url)) {
      return {
        items: [
          { sampleCode: 'S1', phenotype: 'AD' },
          { sampleCode: 'S2', phenotype: 'NC' },
        ],
        total: 2,
        limit: 500,
        offset: 0,
      };
    }
    if (/^\/api\/analysis-runs\/[^/]+\/artifacts\/[^/]+\/projections\/abundance$/.test(url)) {
      return {
        projectionKey: 'projection-1',
        featureKind: 'ko',
        featureLabel: 'KO',
        scope: { mode: 'cohort', groups: [], sampleCodes: [] },
        series: [
          { key: 'AD', label: 'AD 均值', group: 'AD', color: '#e74c3c' },
          { key: 'NC', label: 'NC 均值', group: 'NC', color: '#2ecc71' },
        ],
        items: [{ feature: 'K00001', values: { AD: { mean: 2 }, NC: { mean: 1 } } }],
        projection: {
          sampleCount: 4,
          sourceFeatureCount: 3,
          returnedFeatureCount: 1,
          mergedFeatureCount: 0,
        },
      };
    }
    const summaryMatch = url.match(/^\/api\/datasets\/([^/]+)\/summary$/);
    if (summaryMatch) {
      return summaries[summaryMatch[1]];
    }
    if (/^\/api\/datasets\/[^/]+\/charts\/species$/.test(url)) {
      return [];
    }
    throw new Error(`Unexpected URL: ${url}`);
  });
});

afterEach(() => {
  fetchJson.mockReset();
  queryClient.clear();
});

test.each([
  ['taxonomy', '物种'],
  ['ko', 'KO'],
])('keeps the optimized abundance layout mounted during %s loading', async (featureKind, featureLabel) => {
  const dataset = datasets[0];
  dataset.featureKind = featureKind;
  summaries[dataset.slug].featureKind = featureKind;
  summaries[dataset.slug].featureLabel = featureLabel;
  const baselineFetch = fetchJson.getMockImplementation();
  let releaseCatalog;
  let releaseChart;
  const catalog = new Promise(resolve => { releaseCatalog = resolve; });
  const chart = new Promise(resolve => { releaseChart = resolve; });
  fetchJson.mockImplementation(async (url, options) => {
    if (url === catalogUrl) await catalog;
    if (url.endsWith('/projections/abundance')) await chart;
    return baselineFetch(url, options);
  });

  render(<App />);
  const title = await screen.findByRole('heading', { name: `Top N ${featureLabel}丰度对比`, level: 2 }, { timeout: 10000 });
  const frame = title.closest('.chart-frame');
  const scope = screen.getByRole('group', { name: '分析范围' });
  const allSamples = within(scope).getByRole('button', { name: '全部样本' });
  const count = within(frame).getByRole('button', { name: `Top N ${featureLabel}` });
  const context = within(frame).getByRole('button', { name: '范围与口径' });
  const version = screen.getByRole('combobox', { name: '选择分析版本' });
  expect(version).toHaveTextContent('正在读取版本…');
  expect(allSamples).toBeDisabled();
  expect(count).toBeDisabled();
  expect(within(frame).getByText('等待展示结果')).toBeVisible();
  expect(frame.querySelector('.dataset-semantics-notice')).toBeNull();

  await act(async () => releaseCatalog());
  await waitFor(() => expect(allSamples).toBeEnabled());
  expect(count).toBeEnabled();
  expect(within(frame).getByText('等待展示结果')).toBeVisible();
  expect(within(frame).queryByTestId('bar-chart')).not.toBeInTheDocument();

  await act(async () => releaseChart());
  expect(await within(frame).findByTestId('bar-chart')).toBeVisible();
  expect(within(frame).getByRole('button', { name: '范围与口径' })).toBe(context);
  expect(within(frame).getByText('基于 4 个样本')).toBeVisible();
}, 15000);

test('switches chart types without showing the previous projection in the new layout', async () => {
  datasets[0].featureKind = 'taxonomy';
  summaries[datasets[0].slug].featureKind = 'taxonomy';
  summaries[datasets[0].slug].featureLabel = '物种';
  const baselineFetch = fetchJson.getMockImplementation();
  let releaseComposition;
  const composition = new Promise(resolve => { releaseComposition = resolve; });
  fetchJson.mockImplementation(async (url, options) => {
    if (url.endsWith('/projections/abundance')) {
      return {
        ...await baselineFetch(url, options),
        runKey: analysisRuns[0].key,
        artifactKey: analysisRuns[0].artifacts[0].key,
        payload: { items: [] },
      };
    }
    if (url.endsWith('/projections/composition')) {
      await composition;
      return { payload: { items: [] }, projection: { sampleCount: 2, projectionUnit: 'categories' } };
    }
    return baselineFetch(url, options);
  });

  render(<App />);
  await screen.findByTestId('bar-chart');
  fireEvent.click(screen.getByRole('button', { name: /^门级组成/ }));
  const chart = await screen.findByRole('region', { name: /门级组成.*图表区域/ });
  expect(within(chart).getByText('等待展示结果')).toBeVisible();
  expect(within(chart).queryByTestId('phylum-chart')).toBeNull();
  await act(async () => releaseComposition());
  expect(await within(chart).findByTestId('phylum-chart')).toBeVisible();
});

test('bootstrap failure is not an empty dataset and retry restores both catalogs', async () => {
  const normal = fetchJson.getMockImplementation();
  let unavailable = true;
  fetchJson.mockImplementation((url, options) => {
    if (unavailable && ['/api/datasets', catalogUrl].includes(url)) return Promise.reject(new Error('无法连接后端服务，请检查后端进程及 API 代理配置后重试。'));
    return normal(url, options);
  });
  render(<App />);
  expect(await screen.findByText('分析数据加载失败', {}, { timeout: 10000 })).toBeVisible();
  expect(screen.queryByText('暂无已发布分析数据')).not.toBeInTheDocument();
  unavailable = false;
  fireEvent.click(screen.getByRole('button', { name: '重试', exact: true }));
  expect(await screen.findByTestId('bar-chart')).toBeVisible();
  expect(screen.queryByText('分析数据加载失败')).not.toBeInTheDocument();
}, 15000);

test('dataset failure is displayed even while the analysis run request is pending', async () => {
  const normal = fetchJson.getMockImplementation();
  fetchJson.mockImplementation((url, options) => {
    if (url === '/api/datasets') return Promise.reject(new Error('数据集目录请求失败'));
    if (url === catalogUrl) return new Promise(() => {});
    return normal(url, options);
  });
  render(<App />);
  expect(await screen.findByText('数据集目录请求失败')).toBeVisible();
  expect(screen.queryByText('暂无已发布分析数据')).not.toBeInTheDocument();
});

test('run catalog failure is not hidden by a successfully empty dataset catalog', async () => {
  datasets = [];
  const normal = fetchJson.getMockImplementation();
  fetchJson.mockImplementation((url, options) => url === catalogUrl ? Promise.reject(new Error('分析运行目录请求失败')) : normal(url, options));
  render(<App />);
  expect(await screen.findByText('分析运行目录请求失败')).toBeVisible();
  expect(screen.queryByText('暂无已发布分析数据')).not.toBeInTheDocument();
});

test('empty state requires successful dataset and run catalog responses', async () => {
  datasets = []; analysisRuns = [];
  render(<App />);
  expect(await screen.findByText('暂无已发布分析数据')).toBeVisible();
  expect(screen.queryByText('分析数据加载失败')).not.toBeInTheDocument();
});

test.each(['/api/datasets', catalogUrl])('invalid %s payload is not treated as an empty catalog', async endpoint => {
  datasets = []; analysisRuns = [];
  const normal = fetchJson.getMockImplementation();
  fetchJson.mockImplementation((url, options) => url === endpoint ? Promise.resolve(null) : normal(url, options));
  render(<App />);
  expect(await screen.findByText(/目录响应格式无效/)).toBeVisible();
  expect(screen.queryByText('暂无已发布分析数据')).not.toBeInTheDocument();
});

test('shows the four supported chart tabs for KO datasets', async () => {
  render(<App />);

  expect(
    await screen.findByText('KO 检出率探索', {}, { timeout: 10_000 })
  ).toBeTruthy();

  expect(screen.getAllByText('丰度对比').length).toBeGreaterThan(0);
  expect(screen.getByText('高丰度 KO')).toBeTruthy();
  expect(screen.getByText('KO 检出率探索')).toBeTruthy();
  expect(screen.getByText('KO 差异特征')).toBeTruthy();
  const navigation = within(screen.getByRole('navigation', { name: '图表导航' }));
  await waitFor(() => {
    const reference = new URL(navigation.getByRole('link', { name: 'GMrepo 参考菌属' }).href);
    expect(reference.pathname).toBe('/reference/gmrepo');
    expect(reference.searchParams.get('section')).toBe('genera');
    expect(new URLSearchParams(window.location.search).get('dataset')).toBe('ad-nc-ko-abundance');
    expect(reference.searchParams.get('returnTo')).toBe(window.location.pathname + window.location.search);
  });
  expect(screen.queryByText(/群落功能当前支持/)).not.toBeInTheDocument();
  expect(screen.queryByText('差异热图')).toBeNull();
  expect(screen.queryByText('丰度箱线图')).toBeNull();
  expect(screen.queryByText('分类层级图')).toBeNull();
  expect(screen.queryByText('KO PCA')).toBeNull();
  expect(screen.queryByText('KO PCoA')).toBeNull();
  // The first workspace render includes cold lazy imports and coverage instrumentation.
}, 15_000);

test('loads the selected revision facts without showing another dataset name', async () => {
  datasets = [
    { slug: 'ad-nc-ko-abundance', name: 'KO', featureKind: 'ko', currentRevision: 'ko-rev' },
    { slug: 'ad-nc-species', name: 'Species', featureKind: 'taxonomy', currentRevision: 'species-rev' },
  ];
  summaries['ad-nc-species'] = {
    datasetSlug: 'ad-nc-species', datasetName: 'Species', featureKind: 'taxonomy',
    featureLabel: '物种', totalSamples: 4, adSamples: 2, ncSamples: 2, totalFeatures: 6,
  };
  analysisRuns[0].artifacts[0].datasetRevision = 'ko-rev';
  analysisRuns[0].artifacts.push({
    key: 'species-abundance', type: 'species_abundance', datasetSlug: 'ad-nc-species',
    datasetRevision: 'species-rev', sampleCount: 4,
  });
  const initialFetch = fetchJson.getMockImplementation();
  let resolveSpecies;
  const description = (slug, revision, datasetName) => ({
    datasetSlug: slug, datasetName, datasetRevision: revision, sourceSha256: 'a'.repeat(64),
    featureKind: slug === 'ad-nc-species' ? 'taxonomy' : 'ko',
    featureLabel: slug === 'ad-nc-species' ? '物种' : 'KO',
    sampleCount: 4, featureCount: 6, groupCounts: { AD: 2, NC: 2 },
    abundanceScale: 'unknown', normalization: 'unknown', sampleIdPrefixes: [],
    groupMapping: {}, missingValuePolicy: 'error',
    cohortSource: {
      cohortId: slug, repository: 'NGDC GSA',
      studyAccession: slug === 'ad-nc-species' ? 'CRA-SPECIES' : 'CRA-KO',
      studyUrl: 'https://ngdc.cncb.ac.cn/gsa/browse/CRA014435',
      projectAccession: 'PRJCA022804',
      projectUrl: 'https://ngdc.cncb.ac.cn/bioproject/browse/PRJCA022804',
      verifiedOn: '2026-10-01',
      publication: {
        title: 'Metagenomic analysis characterizes stage-specific gut microbiota in Alzheimer\'s disease',
        journal: 'Molecular Psychiatry', year: 2025,
        doi: '10.1038/s41380-025-02973-7',
        url: 'https://www.nature.com/articles/s41380-025-02973-7',
        relationship: 'raw_reads_deposited_in_project',
      },
    },
  });
  fetchJson.mockImplementation((url, options) => {
    if (url === '/api/datasets/ad-nc-ko-abundance/revisions/ko-rev/description') {
      return Promise.resolve(description('ad-nc-ko-abundance', 'ko-rev', 'KO data revision'));
    }
    if (url === '/api/datasets/ad-nc-species/revisions/species-rev/description') {
      return new Promise(resolve => { resolveSpecies = resolve; });
    }
    return initialFetch(url, options);
  });

  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: '数据说明' }));
  expect(document.querySelector('.sidebar')).not.toContainElement(screen.getByRole('button', { name: '数据说明' }));
  expect(screen.getByRole('button', { name: '数据说明' })).toHaveAttribute('aria-expanded', 'true');
  expect(await screen.findByText('KO data revision')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'CRA-KO' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /群落物种/ }));
  await waitFor(() => expect(resolveSpecies).toBeTypeOf('function'));
  expect(screen.queryByText('KO data revision')).toBeNull();
  expect(screen.queryByRole('link', { name: 'CRA-KO' })).toBeNull();
  await act(async () => {
    resolveSpecies(description('ad-nc-species', 'species-rev', 'Species data revision'));
  });
  expect(await screen.findByText('Species data revision')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'CRA-SPECIES' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Metagenomic analysis characterizes/ })).toBeInTheDocument();
  expect(screen.getAllByText('丰度尺度：未提供 · 标准化方法：未提供').length).toBeGreaterThan(0);
});

test('stores the selected scientific scope in the URL and requests a group projection', async () => {
  render(<App />);
  const ncButton = await screen.findByRole('button', { name: 'NC 组' });
  await waitFor(() => expect(ncButton).toBeEnabled());

  fireEvent.click(ncButton);

  await waitFor(() => {
    const params = new URLSearchParams(window.location.search);
    expect(params.get('scope')).toBe('group');
    expect(params.get('group')).toBe('NC');
  });
  await waitFor(() => {
    expect(fetchJson).toHaveBeenCalledWith(
      '/api/analysis-runs/ad-nc-baseline/artifacts/ko-abundance/projections/abundance',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          scope: { mode: 'group', groups: ['NC'], sampleCodes: [] },
        }),
      })
    );
  });
});

test('shows the cohort, selected analysis version, and artifact sample coverage', async () => {
  render(<App />);

  await waitFor(() => {
    expect(screen.getByRole('combobox', { name: '选择分析版本' })).toHaveTextContent('AD/NC 群落分析基线（当前）');
    expect(screen.getByText('运行 4 样本 · 当前结果覆盖 4')).toBeTruthy();
  });

  expect(screen.getByText('分析版本')).toBeTruthy();
  expect(screen.getByText('AD/NC 队列')).toBeTruthy();
  expect(screen.queryByText('预计算数据')).toBeNull();
});

test('keeps an explicitly linked historical analysis version and its artifact', async () => {
  const previous = analysisRuns[0];
  analysisRuns.push({ ...previous, key: 'ad-nc-historical', isDefault: false, versionStatus: 'historical',
    artifacts: [{ ...previous.artifacts[0], key: 'historical-ko' }] });
  window.history.pushState({}, '', '/analysis/abundance?run=ad-nc-historical&dataset=ad-nc-ko-abundance');
  render(<App />);

  await waitFor(() => {
    expect(screen.getByRole('combobox', { name: '选择分析版本' })).toHaveTextContent('AD/NC 群落分析基线（历史）');
    expect(fetchJson).toHaveBeenCalledWith('/api/analysis-runs/ad-nc-historical/artifacts/historical-ko/projections/abundance', expect.anything());
  });
  expect(new URLSearchParams(window.location.search).get('run')).toBe('ad-nc-historical');
});

const resultRequests = () => fetchJson.mock.calls.filter(([url]) => /\/(projections|charts)\//.test(url));

test.each([
  ['run=retired', '分析版本', '打开可用版本'],
  ['run=ad-nc-baseline&run=retired', '分析版本', '打开可用版本'],
  ['dataset=retired', '数据集', '打开可用版本'],
  ['scope=group&group=INVALID', '分组无效', '查看全部样本'],
  ['scope=group&group=AD&group=NC', '分组无效', '查看全部样本'],
  ['scope=subset&samples=S1,S2,missing', '找不到 1 个指定样本', '查看全部样本'],
  ['scope=subset&samples=S1,S2,', '重复或缺失', '查看全部样本'],
  ['scope=subset&samples=S1,S1', '重复或缺失', '查看全部样本'],
  ['chart=not-real', '不支持图表', '打开丰度图'],
  ['chart=toString', '不支持图表', '打开丰度图'],
  ['chart=boxplot', '不支持图表', '打开丰度图'],
  ['chart=species&chart=detection', '不支持图表', '打开丰度图'],
])('preserves invalid link %s until explicit recovery and blocks result requests', async (search, reason, recovery) => {
  window.history.pushState({}, '', '/analysis/abundance?' + search);
  render(<App />);
  expect(await screen.findByRole('alert')).toHaveTextContent(reason);
  expect(window.location.search).toBe('?' + search);
  expect(screen.queryByTestId('bar-chart')).toBeNull();
  expect(screen.queryByText(/完整结果查询与下载/)).toBeNull();
  const nav = screen.getByRole('navigation', { name: '图表导航' });
  within(nav).queryAllByRole('button').forEach(button => fireEvent.mouseEnter(button));
  expect(resultRequests()).toHaveLength(0);
  if (recovery === '打开可用版本') {
    expect(within(nav).queryAllByRole('button')).toHaveLength(0);
    expect(fetchJson.mock.calls.some(([url]) => /\/samples\?|\/summary$/.test(url))).toBe(false);
  }
  fireEvent.click(screen.getByRole('button', { name: recovery }));
  expect(await screen.findByTestId('bar-chart')).toBeVisible();
  expect(resultRequests()).toHaveLength(1);
  expect(resultRequests()[0][1].body.scope.mode).toBe('cohort');
  expect(new URLSearchParams(window.location.search).get('run')).toBe('ad-nc-baseline');
});

test('back to the original invalid link cannot show a cached fallback response or overwrite that chart memory', async () => {
  const original = '?scope=sample&samples=removed';
  window.history.pushState({}, '', '/analysis/abundance' + original);
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: '查看全部样本' }, { timeout: 5000 }));
  await screen.findByTestId('bar-chart');
  const recovered = window.location.search;
  await act(async () => window.history.back());
  expect(await screen.findByRole('alert')).toHaveTextContent('removed');
  expect(window.location.search).toBe(original);
  expect(screen.queryByTestId('bar-chart')).toBeNull();
  expect(resultRequests()).toHaveLength(1);
  await act(async () => window.history.forward());
  expect(await screen.findByTestId('bar-chart')).toBeVisible();
  expect(window.location.search).toBe(recovered);
});

test('waits for the chart catalog before normalizing an unavailable deep link or requesting its projection', async () => {
  const original = '?chart=detection';
  const summary = Promise.withResolvers();
  const normal = fetchJson.getMockImplementation();
  fetchJson.mockImplementation((url, options) => url.endsWith('/summary') ? summary.promise : normal(url, options));
  window.history.pushState({}, '', '/analysis/abundance' + original);
  render(<App />);
  await waitFor(() => expect(fetchJson.mock.calls.some(([url]) => url.includes('/samples?'))).toBe(true));
  await act(async () => summary.resolve({ ...summaries[datasets[0].slug], availableArtifacts: ['species'] }));
  expect(await screen.findByRole('alert')).toHaveTextContent('不支持图表');
  expect(resultRequests()).toHaveLength(0);
  expect(window.location.search).toBe(original);
});

function prepareSpeciesCharts(search) {
  datasets = [{ slug: 'species-data', name: 'Species', featureKind: 'taxonomy' }];
  summaries['species-data'] = { ...summaries['ad-nc-ko-abundance'], featureKind: 'taxonomy', featureLabel: '物种' };
  analysisRuns[0].artifacts = [{ key: 'species-matrix', type: 'species_abundance', datasetSlug: 'species-data', datasetRevision: 'rev1' }];
  const normal = fetchJson.getMockImplementation();
  fetchJson.mockImplementation(async (url, options) => {
    if (url.includes('/samples?')) return { items: ['AD', 'NC', 'AD', 'NC'].map((phenotype, index) => ({ phenotype, sampleCode: 'S' + (index + 1) })) };
    if (url.endsWith('/projections/boxplot')) return {
      projectionKey: 'boxplot', scope: options.body.scope, projection: { sampleCount: 2 }, payload: { items: [] },
    };
    if (url.endsWith('/projections/abundance')) return {
      ...await normal(url, options), featureKind: 'taxonomy', featureLabel: '物种', scope: options.body.scope,
    };
    return normal(url, options);
  });
  window.history.pushState({}, '', '/analysis/abundance?chart=species&' + search);
}

test.each([
  ['scope=group&group=AD', { mode: 'group', groups: ['AD'], sampleCodes: [] }],
  ['scope=subset&samples=S2,S3', { mode: 'subset', groups: [], sampleCodes: ['S2', 'S3'] }],
  ['scope=sample&samples=S2', { mode: 'cohort', groups: [], sampleCodes: [] }],
])('prefetch and first boxplot use the same compatible sample scope for %s and the boxplot ranking', async (search, scope) => {
  prepareSpeciesCharts(search);
  render(<App />);
  await screen.findByTestId('bar-chart');
  const boxplot = screen.getByRole('button', { name: /^丰度箱线图/ });
  fireEvent.mouseEnter(boxplot);
  const boxplotRequests = () => resultRequests().filter(([url]) => url.endsWith('/boxplot'));
  await waitFor(() => expect(boxplotRequests()).toHaveLength(1));
  expect(boxplotRequests()[0][1].body).toMatchObject({ scope, topN: 30 });
  fireEvent.click(boxplot);
  expect(await screen.findByTestId('boxplot-chart')).toBeVisible();
  expect(boxplotRequests()).toHaveLength(1);
  expect(new URLSearchParams(window.location.search).get('scope')).toBe(scope.mode);
});

test('a remembered boxplot scope wins over new abundance selections, including hover prefetch', async () => {
  prepareSpeciesCharts('scope=group&group=AD');
  window.sessionStorage.setItem('admeta:projection-state:v1:ad-nc-baseline:rev1:boxplot', JSON.stringify({
    scope: { mode: 'group', groups: ['NC'], sampleCodes: [] }, topN: 12, parameters: {},
  }));
  render(<App />);
  await screen.findByTestId('bar-chart');
  const boxplot = screen.getByRole('button', { name: /^丰度箱线图/ });
  fireEvent.focus(boxplot);
  fireEvent.click(boxplot);
  await screen.findByTestId('boxplot-chart');
  expect(resultRequests().filter(([url]) => url.endsWith('/boxplot')).map(([, options]) => options.body))
    .toEqual([expect.objectContaining({ scope: { mode: 'group', groups: ['NC'], sampleCodes: [] }, topN: 12 })]);
  const params = new URLSearchParams(window.location.search);
  expect(params.get('group')).toBe('NC');
  expect(params.get('topN')).toBe('12');
});

test('reports a missing analysis run without misreporting insufficient samples', async () => {
  analysisRuns = [];

  render(<App />);

  expect(
    await screen.findByText('尚未登记分析运行，请先同步分析运行清单。')
  ).toBeTruthy();
  expect(screen.getByText('尚未登记分析运行')).toBeTruthy();
  expect(screen.getByText('配置未完成')).toBeTruthy();
  expect(screen.queryByText(/至少需要.+样本/)).toBeNull();
  expect(fetchJson.mock.calls.some(([url]) => /\/analysis-runs\/[^/]+\/samples\?/.test(url)))
    .toBe(false);
});

test('keeps the workspace label and subtitle on the same branding row', async () => {
  render(<App />);

  const workspaceLabel = await screen.findByText('分析工作区');
  const subtitle = screen.getByText('群落物种与功能分析');

  expect(screen.getByRole('link', { name: 'AD-Meta 首页' })).toBeTruthy();
  expect(screen.getByText('AD-Meta')).toBeTruthy();
  expect(workspaceLabel.parentElement).toBe(subtitle.parentElement);
  expect(workspaceLabel.parentElement).toHaveClass('workspace-branding__context');
});

test('toggles the global color-blind-friendly chart preference', async () => {
  render(<App />);

  const toggle = await screen.findByRole('checkbox', { name: '色盲友好' });
  expect(toggle).toBeChecked();

  fireEvent.click(toggle);

  expect(toggle).not.toBeChecked();
  expect(window.localStorage.getItem('ad-meta:accessibility:colorblind-v1')).toBe('false');
  expect(document.documentElement.dataset.colorBlindFriendly).toBe('false');
});

test('does not show KO differential tab for taxonomy datasets', async () => {
  datasets = [{
    slug: 'ad-nc-species',
    name: 'AD vs NC Species',
    featureKind: 'taxonomy',
  }];
  analysisRuns = [{
    key: 'ad-nc-baseline',
    name: 'AD/NC 群落分析基线',
    sampleCount: 4,
    artifacts: [{
      key: 'species-abundance',
      type: 'species_abundance',
      datasetSlug: 'ad-nc-species',
      sampleCount: 4,
    }],
  }];
  summaries = {
    'ad-nc-species': {
      datasetName: 'AD vs NC Species',
      featureKind: 'taxonomy',
      featureLabel: '物种',
      totalSamples: 4,
      adSamples: 2,
      ncSamples: 2,
      totalFeatures: 3,
    },
  };

  render(<App />);

  await waitFor(() => {
    expect(screen.getByText('差异热图')).toBeTruthy();
  });

  expect(screen.queryByText('KO 差异特征')).toBeNull();
});

test('separates the desktop sidebar and main content into independent scroll regions', async () => {
  render(<App />);

  await waitFor(() => {
    expect(screen.getByText('高丰度 KO')).toBeTruthy();
  });

  expect(document.querySelector('aside.sidebar')?.getAttribute('data-scroll-region')).toBe('sidebar');
  expect(document.querySelector('main.main-content')?.getAttribute('data-scroll-region')).toBe('main');
  expect(document.querySelector('.mobile-result-jump')?.getAttribute('href')).toBe('#analysis-results');
  expect(document.querySelector('main.main-content')?.id).toBe('analysis-results');
});

test('switches MAG inside the analysis workspace and synchronizes its navigation', async () => {
  render(<App />);

  // Wait for bootstrap selection and its URL normalization before navigating.
  await screen.findByTestId('bar-chart', {}, { timeout: 10000 });
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /群落功能/ })).toBeTruthy();
    expect(new URLSearchParams(window.location.search).get('run')).toBe('ad-nc-baseline');
    expect(new URLSearchParams(window.location.search).get('dataset')).toBe('ad-nc-ko-abundance');
  });

  expect(screen.getByRole('button', { name: /物种-功能联合/ })).toBeEnabled();
  const magButton = screen.getByRole('button', { name: /MAG 解析/ });
  expect(screen.queryByRole('link', { name: /MAG 解析/ })).toBeNull();

  fireEvent.click(magButton);

  // The MAG route loads a large lazy module on its first navigation.
  expect(await screen.findByLabelText('MAG 模块数据就绪度', {}, { timeout: 10000 })).toBeTruthy();
  expect(document.querySelector('.app-subtitle')?.textContent).toBe('MAG 解析');
  expect(screen.getByRole('navigation', { name: '图表导航' })).toBeTruthy();
  expect(window.location.pathname).toBe('/analysis/abundance');
  expect(new URLSearchParams(window.location.search).get('domain')).toBe('mag');
  expect(screen.getByRole('button', { name: /丰度与候选列表/ })).toHaveClass('nav-item--active');

  fireEvent.click(screen.getByRole('button', { name: /群落功能/ }));

  await screen.findByText('高丰度 KO');
  expect(new URLSearchParams(window.location.search).has('domain')).toBe(false);
});

test('uses the dedicated KO contribution projection instead of taxonomy composition', async () => {
  render(<App />);

  await waitFor(() => {
    expect(screen.getByText('高丰度 KO')).toBeTruthy();
  });

  fetchJson.mockImplementation(async url => {
    if (url === catalogUrl) return analysisRuns;
    if (url === '/api/datasets') return datasets;
    if (/^\/api\/analysis-runs\/[^/]+\/samples\?/.test(url)) {
      return {
        items: [
          { sampleCode: 'AD-1', phenotype: 'AD' },
          { sampleCode: 'AD-2', phenotype: 'AD' },
          { sampleCode: 'AD-3', phenotype: 'AD' },
          { sampleCode: 'NC-1', phenotype: 'NC' },
          { sampleCode: 'NC-2', phenotype: 'NC' },
          { sampleCode: 'NC-3', phenotype: 'NC' },
        ],
        total: 6,
        limit: 500,
        offset: 0,
      };
    }
    if (/^\/api\/analysis-runs\/[^/]+\/artifacts\/[^/]+\/projections\/ko_contribution$/.test(url)) {
      return {
        projectionKey: 'ko-contribution-test',
        payload: {
          series: [{ key: 'AD', label: 'AD 均值', color: '#e74c3c' }],
          items: [{ feature: 'K00001', values: { AD: 0.2 } }],
          sourceFeatureCount: 3,
          omittedFeatureCount: 2,
          coverageBySeries: { AD: 0.2 },
        },
        projection: { sampleCount: 4, sourceFeatureCount: 3, returnedFeatureCount: 1, mergedFeatureCount: 0 },
      };
    }
    const summaryMatch = url.match(/^\/api\/datasets\/([^/]+)\/summary$/);
    if (summaryMatch) return summaries[summaryMatch[1]];
    if (/^\/api\/datasets\/[^/]+\/charts\/species$/.test(url)) return [];
    throw new Error(`Unexpected URL: ${url}`);
  });

  fireEvent.click(screen.getByText('高丰度 KO'));

  await waitFor(() => {
    expect(screen.getByTestId('ko-contribution-chart')).toBeTruthy();
  });

  expect(screen.getByTestId('ko-contribution-chart').getAttribute('data-item-count')).toBe('1');
  expect(fetchJson).toHaveBeenCalledWith(
    '/api/analysis-runs/ad-nc-baseline/artifacts/ko-abundance/projections/ko_contribution',
    expect.objectContaining({ method: 'POST' })
  );
});

test('restores dataset and chart selection from a shareable deep link', async () => {
  window.history.pushState(
    {},
    '',
    '/analysis/abundance?dataset=ad-nc-ko-abundance&chart=differential_ko'
  );
  summaries['ad-nc-ko-abundance'].availableArtifacts = [
    'species',
    'phylum',
    'detection',
    'differential_ko',
  ];
  fetchJson.mockImplementation(async url => {
    if (url === catalogUrl) return analysisRuns;
    if (url === '/api/datasets') return datasets;
    if (/^\/api\/analysis-runs\/[^/]+\/samples\?/.test(url)) {
      return {
        items: [
          { sampleCode: 'AD-1', phenotype: 'AD' },
          { sampleCode: 'AD-2', phenotype: 'AD' },
          { sampleCode: 'AD-3', phenotype: 'AD' },
          { sampleCode: 'NC-1', phenotype: 'NC' },
          { sampleCode: 'NC-2', phenotype: 'NC' },
          { sampleCode: 'NC-3', phenotype: 'NC' },
        ],
        total: 6,
        limit: 500,
        offset: 0,
      };
    }
    if (/^\/api\/analysis-runs\/[^/]+\/artifacts\/[^/]+\/projections\/differential_ko$/.test(url)) {
      return {
        projectionKey: 'differential-test',
        payload: { items: [] },
        projection: { sampleCount: 4, sourceFeatureCount: 3, returnedFeatureCount: 0, mergedFeatureCount: 0 },
      };
    }
    if (url.endsWith('/summary')) return summaries['ad-nc-ko-abundance'];
    throw new Error(`Unexpected URL: ${url}`);
  });

  render(<App />);
  await screen.findByRole('navigation', { name: '图表导航' }, { timeout: 10_000 });
  await waitFor(() => expect(screen.getByTestId('lda-chart')).toBeTruthy(), { timeout: 3000 });
  expect(new URLSearchParams(window.location.search).get('dataset')).toBe('ad-nc-ko-abundance');
  expect(new URLSearchParams(window.location.search).get('chart')).toBe('differential_ko');
}, 15_000);
