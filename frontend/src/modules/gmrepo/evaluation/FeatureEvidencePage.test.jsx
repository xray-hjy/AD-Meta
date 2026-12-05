import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import * as api from '../api/evaluation';
import { getGmrepoGenera } from '../api/reference';
import { listDatasets } from '../../../analysis/datasets/datasets';
import { getMagDatasets } from '../../../analysis/cohorts/magCatalog';
import { getGmrepoCatalog } from '../../../analysis/evidence-links/referenceApi';
import FeatureEvidencePage from './FeatureEvidencePage';

vi.mock('../../../analysis/evidence-links/referenceApi', () => ({ getGmrepoCatalog: vi.fn() }));
vi.mock('../api/reference', () => ({ getGmrepoGenera: vi.fn() }));
vi.mock('../api/evaluation', () => ({ resolveGmrepoSubject: vi.fn(), getGmrepoEvaluation: vi.fn(), getGmrepoEvaluationPackage: vi.fn(), gmrepoReportUrl: vi.fn(), gmrepoReplayUrl: vi.fn() }));
vi.mock('../../../analysis/datasets/datasets', () => ({ listDatasets: vi.fn() }));
vi.mock('../../../analysis/cohorts/magCatalog', () => ({ getMagDatasets: vi.fn() }));
vi.mock('../genera/GenusWorkspace', () => ({ default: ({ params, sourceRevision }) => <div>分布对象 {params.get('analysisGenus')} · 主版本 {sourceRevision} · 队列 {params.get('analysisCohort')}</div> }));
const genus = { featureId: 'NCBI:570', name: 'Klebsiella', domain: 'Bacteria' };

beforeEach(() => {
  vi.clearAllMocks();
  listDatasets.mockResolvedValue([{ slug: 'ad-nc-species', name: '物种相对丰度', currentRevision: 'source-fixed' }]);
  getMagDatasets.mockResolvedValue({ items: [{ key: 'ad-nc-mag', name: 'AD/NC MAG 数据', release: 'mag-current' }] });
  getGmrepoCatalog.mockResolvedValue({ provenance: { fingerprint: 'ref-fixed', version: 'ref-v1' } });
  getGmrepoGenera.mockResolvedValue({ items: [genus] });
  api.resolveGmrepoSubject.mockResolvedValue({ status: 'mapped', subjectType: 'species', subjectId: '1', subjectName: 'Klebsiella pneumoniae', sourceRevision: 'source-fixed', datasetSlug: 'ad-nc-species', mappingLevel: 'genus_background', genus, reasons: ['属级背景，不是物种复现'], mappingMethod: '域一致对应' });
  api.getGmrepoEvaluation.mockResolvedValue({ genus, familySize: 322, methods: { version: 'rank-v1' }, summary: { rulesVersion: 'summary-v1', observations: [{ id: 'scope', text: '两队列可检验，独立性待核查', evidenceIds: ['P1', 'P2'] }] }, cohorts: [] });
  api.gmrepoReportUrl.mockReturnValue('/api/references/gmrepo/report');
});

function mount(path) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><FeatureEvidencePage /></MemoryRouter></QueryClientProvider>);
}

test('resolves the source feature and fixed version before loading external evidence', async () => {
  mount('/reference/gmrepo/evidence?subjectType=species&subjectId=1&sourceRevision=source-fixed&revision=ref-fixed&returnTo=%2Fanalysis%2Fabundance%3Fchart%3Dboxplot&sourceScope=%7B%22group%22%3A%22AD%22%7D');
  expect(await screen.findByText('Klebsiella pneumoniae')).toBeVisible();
  expect(await screen.findByText('两队列可检验，独立性待核查')).toBeVisible();
  await waitFor(() => expect(api.getGmrepoEvaluation).toHaveBeenCalledWith(expect.objectContaining({ genus: 'NCBI:570', sourceRevision: 'source-fixed', revision: 'ref-fixed' }), expect.anything()));
  expect(screen.getByRole('heading', { level: 1, name: 'Klebsiella pneumoniae' })).toBeVisible();
  expect(screen.queryByText('EXTERNAL EVIDENCE EVALUATION')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText(/对象与版本详情/));
  expect(screen.getByText('菌属参考', { exact: true })).toBeVisible();
  expect(screen.getByRole('link', { name: '返回主分析' })).toHaveAttribute('href', '/analysis/abundance?chart=boxplot');
  expect(screen.getByRole('link', { name: '多候选对照' })).toHaveAttribute('href', expect.stringContaining('sourceRevision=source-fixed'));
  expect(await screen.findByText(/分布对象 NCBI:570/)).toBeVisible();
});

test('reads an archived evaluation by id without generating a current replacement', async () => {
  api.getGmrepoEvaluationPackage.mockResolvedValue({ payload: { subject: {
    subjectType: 'species', subjectId: '1', subjectName: 'Klebsiella pneumoniae', sourceRevision: 'source-old',
    datasetSlug: 'ad-nc-species', status: 'mapped', mappingLevel: 'genus_background', genus, reasons: [],
  }, sourceContext: { sourceChart: 'scope-original', scope: { group: 'NC' } }, evaluation: {
    genus, provenance: { fingerprint: 'ref-old', version: 'old-reference' }, generatedAt: '2026-10-01T17:30:00Z', cohorts: [], methods: { version: 'rank-v1' },
    summary: { rulesVersion: 'v1', observations: [{ id: 'scope', text: '归档结果，不重算', evidenceIds: [] }] }, familySize: 322,
  } }, currentStatus: { status: 'historical', currentUse: 'requires_reevaluation', reasons: ['代码已变化'] } });
  mount('/reference/gmrepo/evidence?evaluationId=abc&sourceChart=wrong-chart&sourceRevision=wrong-revision');
  expect(await screen.findByText('归档结果，不重算')).toBeVisible();
  expect(screen.getByText('历史评估')).toBeVisible();
  expect(screen.getByRole('button', { name: '多候选对照' })).toBeDisabled();
  expect(screen.getByText(/当前依赖已变化/)).toBeVisible();
  expect(screen.getAllByText('2026-10-02 01:30（北京时间）')[0]).toBeVisible();
  expect(screen.getByText('old-reference')).toBeVisible();
  expect(screen.getAllByText('source-old')[0]).toBeVisible();
  expect(screen.getByRole('link', { name: '对象评估' })).toHaveAttribute('href', expect.stringContaining('/reference/gmrepo/evidence?evaluationId=abc'));
  expect(screen.queryByText('wrong-revision')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText(/对象与版本详情/));
  expect(screen.getByText(/来源图：scope-original/)).toBeVisible();
  expect(getGmrepoCatalog).not.toHaveBeenCalled();
  expect(api.gmrepoReportUrl).toHaveBeenLastCalledWith({ evaluationId: 'abc', genus: 'NCBI:570' });
  expect(api.resolveGmrepoSubject).not.toHaveBeenCalled();
  expect(api.getGmrepoEvaluation).not.toHaveBeenCalled();
  expect(getGmrepoGenera).not.toHaveBeenCalled();
});

test('unresolved source never renders an arbitrary default genus or quantitative evidence', async () => {
  api.resolveGmrepoSubject.mockResolvedValue({ status: 'unresolved', subjectName: 'MAG1', sourceRevision: 'mag-fixed', mappingLevel: 'none', genus: null, reasons: ['缺少可靠 NCBI 属路径'] });
  mount('/reference/gmrepo/evidence?subjectType=mag&subjectId=MAG1&sourceRevision=mag-fixed&revision=ref-fixed');
  expect(await screen.findByText('缺少可靠 NCBI 属路径')).toBeVisible();
  expect(api.getGmrepoEvaluation).not.toHaveBeenCalled();
  expect(screen.queryByText('外部队列比较')).not.toBeInTheDocument();
  expect(screen.queryByText('历史版本')).not.toBeInTheDocument();
});

test('a verified MAG release keeps the historical label independently of the species background slug', async () => {
  api.resolveGmrepoSubject.mockResolvedValue({ status: 'mapped', subjectType: 'mag', subjectId: 'MAG1', subjectName: 'MAG1',
    sourceRevision: 'mag-fixed', datasetSlug: 'ad-nc-species', mappingLevel: 'genus_background', genus, reasons: [] });
  mount('/reference/gmrepo/evidence?subjectType=mag&subjectId=MAG1&sourceRevision=mag-fixed&revision=ref-fixed');
  expect(await screen.findByText('历史版本')).toBeVisible();
  expect(screen.getByText('AD/NC MAG 数据')).toBeVisible();
  expect(screen.getAllByText('mag-fixed')[0]).toBeVisible();
  expect(listDatasets).not.toHaveBeenCalled();
});

test('without a subject requires an explicit selection', async () => {
  mount('/reference/gmrepo/evidence?revision=ref-fixed');
  expect(await screen.findByRole('heading', { level: 1, name: '参考菌属检索' })).toBeVisible();
  expect(await screen.findByRole('heading', { name: '参考菌属目录' })).toBeVisible();
  expect(api.resolveGmrepoSubject).not.toHaveBeenCalled();
  expect(api.getGmrepoEvaluation).not.toHaveBeenCalled();
});

test('selecting a cohort updates the distribution without replacing the original subject or source version', async () => {
  const cohort = (id, allowed) => ({ projectId: id, platform: '16S', audit: { groupCounts: { AD: 10, NC: 12 }, adjustedCount: 0,
    unadjustedStatus: allowed ? 'eligible' : 'blocked', reviewNote: '研究核查记录', unadjustedReasons: allowed ? [] : ['参与者待核对'] },
    statistic: allowed ? { rankBiserial: 0.3, qValue: 0.2 } : null });
  api.getGmrepoEvaluation.mockResolvedValue({ genus, familySize: 322, methods: { version: 'rank-v1' },
    summary: { rulesVersion: 'rules-v1', observations: [] }, cohorts: [cohort('P1', true), cohort('P2', false)] });
  mount('/reference/gmrepo/evidence?subjectType=species&subjectId=1&sourceRevision=source-fixed&revision=ref-fixed');
  const button = await screen.findByRole('button', { name: '查看 P2 分布' });
  expect(button.closest('tr')).toHaveTextContent('仅描述');
  fireEvent.click(button);
  expect(await screen.findByText(/队列 P2/)).toBeVisible();
  expect(screen.getByRole('heading', { level: 1, name: 'Klebsiella pneumoniae' })).toBeVisible();
  expect(button.closest('tr')).toHaveAttribute('aria-selected', 'true');
  expect(api.getGmrepoEvaluation).toHaveBeenLastCalledWith(expect.objectContaining({ genus: 'NCBI:570', sourceRevision: 'source-fixed' }), expect.anything());
});

test('the fixed report uses the evaluation id and captures the original source context', async () => {
  const baseline = await api.getGmrepoEvaluation();
  const evaluationId = 'a'.repeat(64);
  listDatasets.mockResolvedValue([{ slug: 'ad-nc-species', name: '物种相对丰度', currentRevision: 'new-source' }]);
  api.getGmrepoEvaluation.mockResolvedValue({ ...baseline, evaluationId, generatedAt: '2026-10-15T02:05:00Z', snapshotStatus: { status: 'current' } });
  mount('/reference/gmrepo/evidence?subjectType=species&subjectId=1&sourceRevision=source-fixed&revision=ref-fixed&sourceChart=boxplot&sourceScope=%7B%22group%22%3A%22AD%22%7D');
  await screen.findByRole('link', { name: '导出评估报告' });
  await waitFor(() => expect(api.gmrepoReportUrl).toHaveBeenLastCalledWith(expect.objectContaining({ evaluationId })));
  expect(api.getGmrepoEvaluation).toHaveBeenLastCalledWith(expect.objectContaining({ subjectType: 'species', subjectId: '1', sourceChart: 'boxplot', sourceScope: '{"group":"AD"}' }), expect.anything());
  expect(await screen.findByText('历史版本')).toBeVisible();
  expect(screen.getByText('当前评估')).toBeVisible();
  expect(screen.getByText('主数据版本')).toBeVisible();
  expect(screen.getByText('GMrepo 参考版本')).toBeVisible();
  expect(screen.getByText('2026-10-15 10:05（北京时间）')).not.toBeVisible();
  fireEvent.click(screen.getByText(/对象与版本详情/));
  expect(screen.getByText('2026-10-15 10:05（北京时间）')).toBeVisible();
  expect(screen.getByText('规则版本')).toBeVisible();
  expect(screen.getByText(evaluationId)).toBeVisible();
  expect(screen.getByRole('link', { name: '按此 ID 读取归档评估' })).toHaveAttribute('href', `/reference/gmrepo/evidence?evaluationId=${evaluationId}`);

  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const writeText = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    fireEvent.click(screen.getByRole('button', { name: '复制评估 ID' }));
    expect(await screen.findByText('已复制评估 ID')).toBeVisible();
    expect(writeText).toHaveBeenCalledWith(evaluationId);
  } finally {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
    else delete navigator.clipboard;
  }
});
