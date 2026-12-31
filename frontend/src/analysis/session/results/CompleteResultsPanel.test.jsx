import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { getCompleteResults } from './completeResults';
import { getGmrepoSpeciesMappings } from '../../evidence-links/referenceApi';
import { EvidenceContext } from '../../evidence-links/EvidenceLink';
import { listDatasets } from '../../datasets/datasets';
import CompleteResultsPanel from './CompleteResultsPanel';
import { selectOption } from '../../../test/selectOption';

vi.mock('./completeResults', async importOriginal => ({ ...await importOriginal(), getCompleteResults: vi.fn() }));
vi.mock('../../evidence-links/referenceApi', () => ({ getGmrepoSpeciesMappings: vi.fn() }));
vi.mock('../../datasets/datasets', () => ({ listDatasets: vi.fn() }));

test('lazy loads full results, paginates, resets search and exports all matching rows', async () => {
  getCompleteResults.mockImplementation(async (_run, _artifact, params) => ({
    total: params.query ? 1 : 900, columns: ['sampleCode', 'featureId', 'abundance'], datasetRevision: 'rev-a', abundanceScale: 'percent', normalization: 'none',
    items: [{ sampleCode: `sample-${params.offset}`, featureId: 'MAG1', abundance: 0 }],
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(<QueryClientProvider client={client}><CompleteResultsPanel runKey="r1" artifactKey="a1" /></QueryClientProvider>);
  expect(getCompleteResults).not.toHaveBeenCalled();
  fireEvent.click(within(result.container).getByRole('button', { name: '完整结果与下载' }));
  await screen.findByText('sample-0');
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  await screen.findByText('sample-300');
  expect(getCompleteResults).toHaveBeenLastCalledWith('r1', 'a1', expect.objectContaining({ limit: 300, offset: 300 }), expect.anything());
  fireEvent.change(screen.getByLabelText('完整结果搜索'), { target: { value: 'CRR' } });
  fireEvent.click(screen.getByRole('button', { name: '查询完整结果' }));
  await waitFor(() => expect(getCompleteResults).toHaveBeenLastCalledWith('r1', 'a1', expect.objectContaining({ offset: 0, query: 'CRR' }), expect.anything()));
  await screen.findByText('sample-0');
  const href = screen.getByRole('link', { name: '下载全部匹配结果 CSV' }).getAttribute('href');
  expect(href).toContain('query=CRR');
  expect(href).not.toContain('offset');
  expect(screen.getByText(/不会补零/)).toBeTruthy();
});

test('species result rows link the exact feature, source version and artifact to external evaluation', async () => {
  listDatasets.mockResolvedValue([{ slug: 'ad-nc-species', currentRevision: 'fixed-revision' }]);
  getGmrepoSpeciesMappings.mockResolvedValue({ referenceRevision: 'gmrepo-version', items: {
    1937: { status: 'mapped', genusId: 'NCBI:816', genusName: 'Bacteroides' },
    1950: { status: 'no_reference_match', reason: '当前参考快照没有可靠对应。' },
    1959: { status: 'needs_review', reason: '存在多个候选菌属。' },
  } });
  getCompleteResults.mockResolvedValue({
    total: 4, featureKind: 'species', datasetSlug: 'ad-nc-species', datasetRevision: 'fixed-revision',
    columns: ['sampleCode', 'featureId', 'featureName', 'abundance'], abundanceScale: 'percent', normalization: 'none',
    items: [
      { sampleCode: 'CRR1', featureId: 1937, featureName: 'Bacteroides uniformis', abundance: 0.2 },
      { sampleCode: 'CRR2', featureId: 1937, featureName: 'Bacteroides uniformis', abundance: 0.1 },
      { sampleCode: 'CRR1', featureId: 1950, featureName: 'Bacteroides fragilis', abundance: 0.5 },
      { sampleCode: 'CRR1', featureId: 1959, featureName: 'GGB12345', abundance: 0.1 },
    ],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(<MemoryRouter initialEntries={['/analysis/abundance?chart=boxplot']}>
    <QueryClientProvider client={client}><CompleteResultsPanel runKey="species-run" artifactKey="species-matrix" /></QueryClientProvider>
  </MemoryRouter>);
  fireEvent.click(within(result.container).getByRole('button', { name: '完整结果与下载' }));
  await screen.findByText('已选 0 个物种');
  const firstRow = result.container.querySelector('tbody tr');
  const link = await within(firstRow.querySelector('.complete-species-evidence')).findByRole('link', { name: '查看属级参考', exact: true });
  expect(getGmrepoSpeciesMappings).toHaveBeenCalledTimes(1);
  expect(getGmrepoSpeciesMappings).toHaveBeenCalledWith(expect.objectContaining({ subjectIds: ['1937', '1950', '1959'] }), expect.anything());
  const unmatched = within(result.container.querySelector('tbody tr:nth-child(3) .complete-species-evidence'));
  expect(unmatched.getByRole('button', { name: '暂无对应' })).toBeDisabled();
  expect(unmatched.queryByRole('link')).toBeNull();
  const review = within(result.container.querySelector('tbody tr:last-child .complete-species-evidence'));
  expect(screen.queryByText('存在多个候选菌属。')).toBeNull();
  const reviewButton = review.getByRole('button', { name: '分类待核查，查看原因' });
  fireEvent.click(reviewButton);
  const explanation = await screen.findByRole('dialog', { name: '分类待核查' });
  expect(explanation).toHaveAccessibleDescription('存在多个候选菌属。');
  expect(review.queryByText('存在多个候选菌属。')).toBeNull();
  expect(reviewButton).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(reviewButton);
  expect(reviewButton).toHaveAttribute('aria-expanded', 'false');
  expect(review.queryByRole('link')).toBeNull();
  const params = new URL(link.getAttribute('href'), 'http://localhost').searchParams;
  expect(Object.fromEntries(params)).toMatchObject({ subjectType: 'species', subjectId: '1937',
    sourceRevision: 'fixed-revision', revision: 'gmrepo-version', datasetSlug: 'ad-nc-species', runKey: 'species-run', artifactKey: 'species-matrix',
    returnTo: '/analysis/abundance?chart=boxplot' });
  expect(JSON.parse(params.get('sourceScope')).source).toContain('单行不代表总体差异');
  expect(screen.getByRole('button', { name: '查看属级对照' })).toBeDisabled();
  const [first, same] = screen.getAllByRole('checkbox', { name: /Bacteroides uniformis/ });
  fireEvent.click(first);
  expect(same).toBeChecked();
  expect(screen.getByText('已选 1 个物种')).toBeVisible();
  const target = new URL(screen.getByRole('link', { name: '查看属级对照' }).href);
  expect(target.searchParams.get('speciesIds')).toBe('1937');
  fireEvent.click(same);
  expect(first).not.toBeChecked();
  fireEvent.click(first);
  fireEvent.click(screen.getByRole('checkbox', { name: /Bacteroides fragilis/ }));
  expect(screen.getByText('已选 2 个物种')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '清空' }));
  expect(screen.getByRole('button', { name: '查看属级对照' })).toBeDisabled();
});

test('historical results keep individual reference links and withhold batch selection', async () => {
  listDatasets.mockResolvedValue([{ slug: 'ad-nc-species', currentRevision: 'published-current' }]);
  getCompleteResults.mockResolvedValue({ total: 1, featureKind: 'species', datasetSlug: 'ad-nc-species', datasetRevision: 'published-old',
    columns: ['sampleCode', 'featureId', 'featureName'],
    items: [{ sampleCode: 'CRR1', featureId: 1937, featureName: 'Bacteroides uniformis' }],
  });
  getGmrepoSpeciesMappings.mockResolvedValue({ referenceRevision: 'gmrepo-version', items: { 1937: { status: 'mapped', genusName: 'Bacteroides' } } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(<MemoryRouter><QueryClientProvider client={client}>
    <CompleteResultsPanel runKey="historical-run" artifactKey="species-matrix" />
  </QueryClientProvider></MemoryRouter>);
  fireEvent.click(within(container).getByRole('button', { name: '完整结果与下载' }));
  expect(await screen.findByText(/历史版本暂不支持多候选定量对照/)).toBeVisible();
  expect(screen.queryByRole('checkbox', { name: /加入属级对照/ })).not.toBeInTheDocument();
  const link = await within(container.querySelector('tbody .complete-species-evidence')).findByRole('link', { name: '查看属级参考' });
  expect(new URL(link.href).searchParams.get('sourceRevision')).toBe('published-old');
  expect(screen.getByRole('link', { name: '下载全部匹配结果 CSV' })).toBeVisible();
});

test('shows one retry for a pending mapping batch and pins the recovered reference', async () => {
  getGmrepoSpeciesMappings.mockResolvedValueOnce({ referenceRevision: 'old-ref', items: {
    1937: { status: 'pending' },
    1950: { status: 'pending' },
  } }).mockResolvedValueOnce({ referenceRevision: 'new-ref', items: {
    1937: { status: 'mapped', genusId: 'NCBI:816', genusName: 'Bacteroides' },
    1950: { status: 'no_reference_match' },
  } });
  getCompleteResults.mockResolvedValue({ total: 2, featureKind: 'species', datasetRevision: 'species-rev',
    columns: ['sampleCode', 'featureId'],
    items: [{ sampleCode: 'CRR1', featureId: 1937 }, { sampleCode: 'CRR1', featureId: 1950 }],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(<MemoryRouter><QueryClientProvider client={client}>
    <CompleteResultsPanel runKey="pending-run" artifactKey="species-matrix" />
  </QueryClientProvider></MemoryRouter>);
  fireEvent.click(within(container).getByRole('button', { name: '完整结果与下载' }));
  const retry = await screen.findByRole('button', { name: '重新核查参考' });
  expect(screen.queryByRole('button', { name: '暂无对应' })).toBeNull();
  fireEvent.click(retry);
  const row = within(container.querySelector('tbody .complete-species-evidence'));
  const link = await row.findByRole('link', { name: '查看属级参考' });
  expect(new URL(link.href).searchParams.get('revision')).toBe('new-ref');
});

const koPage = {
  featureKind: 'ko', datasetRevision: 'ko-release', abundanceScale: 'normalized_abundance', normalization: 'upstream',
  columns: ['sampleCode', 'phenotype', 'featureId', 'featureName', 'pathway', 'module', 'abundance'],
  items: [{ sampleCode: 'S01', phenotype: 'NC', featureId: 'K00001', featureName: 'ADH', abundance: 2 }],
  total: 403, groupCounts: { AD: 400, NC: 3 },
};

function openResults(runKey) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(<QueryClientProvider client={client}><CompleteResultsPanel runKey={runKey} artifactKey="matrix" /></QueryClientProvider>);
  fireEvent.click(within(result.container).getByRole('button', { name: '完整结果与下载' }));
  return result;
}

const download = () => screen.queryByRole('link', { name: /^下载.* CSV$/ });
const submitSearch = () => fireEvent.click(screen.getByRole('button', { name: '查询完整结果' }));

test('distinguishes cross-field AD text from an exact group and downloads only the confirmed full match', async () => {
  const next = Promise.withResolvers();
  getCompleteResults.mockResolvedValueOnce(koPage).mockReturnValueOnce(next.promise)
    .mockResolvedValueOnce({ ...koPage, items: [{ ...koPage.items[0], phenotype: 'AD' }], total: 400, groupCounts: { AD: 400, NC: 0 } });
  openResults('keyword');
  await screen.findByText('S01');
  expect(screen.getAllByRole('columnheader').map(cell => cell.textContent))
    .toEqual(['样本 ID', '分组', 'KO 编号', 'KO 名称', '通路', '模块', '标准化丰度（原值）']);
  fireEvent.change(screen.getByLabelText('完整结果搜索'), { target: { value: ' AD ' } });
  expect(screen.getByText(/修改尚未应用/)).toBeVisible();
  expect(screen.getByText(/只看 AD 组时请使用分组筛选/)).toBeVisible();
  expect(download()).toBeNull();
  submitSearch();
  expect(screen.getByText('正在查询完整结果…')).toBeVisible();
  expect(screen.queryByText('S01')).toBeNull();
  expect(download()).toBeNull();
  next.resolve(koPage);
  await screen.findByText('S01');
  expect(screen.getByText('AD 400 条 · NC 3 条')).toBeVisible();
  expect(download()).toHaveAccessibleDescription(/共匹配 403 条/);
  expect(new URL(download().href).searchParams.get('query')).toBe('AD');
  fireEvent.click(screen.getByRole('button', { name: '改用 AD 分组查询' }));
  await screen.findByText('AD 400 条 · NC 0 条');
  expect(screen.getByLabelText('完整结果搜索')).toHaveValue('');
  expect(screen.getByRole('button', { name: 'AD 组' })).toHaveAttribute('aria-pressed', 'true');
  expect(Object.fromEntries(new URL(download().href).searchParams)).toMatchObject({ phenotype: 'AD', query: '' });
  expect(download()).toHaveAccessibleDescription(/共匹配 400 条/);
  expect(download()).toHaveAccessibleName('下载 AD 组 · 400 条 CSV');
});

test('combines group and exact IDs with a keyword and retains them through retry, sorting and export', async () => {
  const filtered = { ...koPage, total: 1, groupCounts: { AD: 0, NC: 1 } };
  getCompleteResults.mockResolvedValueOnce(koPage).mockRejectedValueOnce(new Error('连接中断')).mockResolvedValue(filtered);
  openResults('exact');
  await screen.findByText('S01');
  fireEvent.click(screen.getByRole('button', { name: 'NC 组' }));
  fireEvent.change(screen.getByLabelText('样本 ID（精确）'), { target: { value: ' S01' } });
  fireEvent.change(screen.getByLabelText('特征 ID（精确）'), { target: { value: 'K00001 ' } });
  fireEvent.change(screen.getByLabelText('完整结果搜索'), { target: { value: 'ADH' } });
  submitSearch();
  expect(await screen.findByRole('alert')).toHaveTextContent('连接中断');
  expect(download()).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  await screen.findByText('S01');
  const exact = { phenotype: 'NC', sampleCode: 'S01', featureId: 'K00001', query: 'ADH' };
  expect(getCompleteResults).toHaveBeenLastCalledWith('exact', 'matrix', expect.objectContaining({ ...exact, offset: 0 }), expect.anything());
  selectOption(screen.getByRole('combobox', { name: '结果排序' }), 'abundance');
  await screen.findByText('S01');
  expect(Object.fromEntries(new URL(download().href).searchParams)).toEqual({ ...exact, sortBy: 'abundance', sortDirection: 'asc' });
  fireEvent.click(screen.getByRole('button', { name: '全部' }));
  expect(download()).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '撤销修改' }));
  expect(download()).toHaveAccessibleDescription(/共匹配 1 条/);
  expect(screen.getByRole('button', { name: 'NC 组' })).toHaveAttribute('aria-pressed', 'true');
});

test('provides a reset for zero matches and renders the actual taxonomy order field', async () => {
  const page = { ...koPage, columns: ['sampleCode', 'taxOrder'], featureKind: 'taxonomy', items: [{ sampleCode: 'S01', taxOrder: 'Order01', featureId: 3 }] };
  getGmrepoSpeciesMappings.mockResolvedValue({ items: {} });
  getCompleteResults.mockResolvedValueOnce(page).mockResolvedValueOnce({ ...page, total: 0, groupCounts: { AD: 0, NC: 0 }, items: [] })
    .mockResolvedValue(page);
  openResults('empty');
  expect(await screen.findByRole('columnheader', { name: '目' })).toBeVisible();
  fireEvent.change(screen.getByLabelText('特征 ID（精确）'), { target: { value: 'unknown-id' } });
  submitSearch();
  expect(await screen.findByText(/没有匹配的完整结果/)).toBeVisible();
  expect(download()).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '重置筛选' }));
  expect(await screen.findByText('Order01')).toBeVisible();
  await waitFor(() => expect(download()).not.toBeNull());
  expect(new URL(download().href).searchParams.get('featureId')).toBe('');
});

test('only imports an explicit chart group into the draft and never treats a subset as a whole group', async () => {
  getCompleteResults.mockResolvedValue(koPage);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const panel = scope => <QueryClientProvider client={client}>
    <EvidenceContext.Provider value={{ scope: { scope, topN: 20 } }}>
      <CompleteResultsPanel runKey="chart-group" artifactKey="matrix" />
    </EvidenceContext.Provider>
  </QueryClientProvider>;
  const { container, rerender } = render(panel({ mode: 'subset', groups: ['NC'], sampleCodes: ['S01', 'S02'] }));
  fireEvent.click(within(container).getByRole('button', { name: '完整结果与下载' }));
  await screen.findByText('S01');
  expect(screen.queryByRole('button', { name: /仅带入本图/ })).toBeNull();
  rerender(panel({ mode: 'group', groups: ['NC'] }));
  expect(new URL(download().href).searchParams.get('phenotype')).toBe('');
  fireEvent.change(screen.getByLabelText('特征 ID（精确）'), { target: { value: 'K00001' } });
  fireEvent.click(screen.getByRole('button', { name: '仅带入本图 NC 组，查询后生效' }));
  expect(screen.getByText(/修改尚未应用/)).toBeVisible();
  expect(getCompleteResults.mock.lastCall[2].phenotype).toBe('');
  expect(download()).toBeNull();
  submitSearch();
  await screen.findByText('S01');
  expect(Object.fromEntries(new URL(download().href).searchParams))
    .toEqual({ phenotype: 'NC', query: '', featureId: 'K00001', sampleCode: '', sortBy: 'sampleCode', sortDirection: 'asc' });
});
