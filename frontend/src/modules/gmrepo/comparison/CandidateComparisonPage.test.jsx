import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { createGmrepoComparison, getGmrepoComparisonCatalog } from '../api/comparison';
import CandidateComparisonPage from './CandidateComparisonPage';

vi.mock('../api/comparison', () => ({ createGmrepoComparison: vi.fn(), getGmrepoComparisonCatalog: vi.fn() }));
vi.mock('../evaluation/EvidenceEffectChart', () => ({ default: ({ candidates }) => {
  if (!candidates.length) throw new Error('The effect matrix requires at least one row');
  return null;
} }));

const catalog = {
  items: [{ candidateId: 'one', name: 'Test genus', cohorts: [] }],
  total: 1, cohorts: [], catalogTotal: 1, provenance: { fingerprint: 'reference' },
  primaryDerivative: { provenance: { sourceRevision: 'original', datasetSlug: 'ad-nc-species' } },
};
const button = name => screen.getByRole('button', { name });
async function mount() {
  getGmrepoComparisonCatalog.mockResolvedValue(catalog);
  render(<QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={['/reference/gmrepo/comparison?returnTo=%2Fanalysis%2Fabundance%3Fchart%3Dpca']}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <CandidateComparisonPage />
    </MemoryRouter>
  </QueryClientProvider>);
  return screen.findByRole('checkbox', { name: '选择 Test genus' });
}

test('undo restores the cleared candidates and live search keeps keyboard focus even while loading', async () => {
  const row = await mount();
  expect(screen.getByRole('link', { name: '多候选对照' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: '返回主分析' })).toHaveAttribute('href', '/analysis/abundance?chart=pca');
  expect(button('清空选择')).toBeDisabled();
  fireEvent.click(button('选择本页'));
  expect(row).toBeChecked();
  expect(button('选择本页')).toBeDisabled();
  fireEvent.click(button('清空选择'));
  expect(row).not.toBeChecked();
  expect(button('固定已选候选')).toBeDisabled();
  fireEvent.click(button('撤销清空'));
  expect(row).toBeChecked();
  const input = screen.getByRole('searchbox');
  input.focus();
  let finish;
  getGmrepoComparisonCatalog.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  fireEvent.change(input, { target: { value: 'no match' } });
  await screen.findByText('正在读取完整主外检验族…');
  expect(input).toHaveFocus();
  finish({ ...catalog, total: 0, items: [] });
  fireEvent.click(await screen.findByRole('button', { name: '清除检索' }));
  expect(input).toHaveFocus();
  expect(await screen.findByRole('checkbox', { name: '选择 Test genus' })).toBeChecked();
});

test('stopping a pending request keeps candidates and acknowledges uncertain server state', async () => {
  const row = await mount();
  createGmrepoComparison.mockImplementationOnce((params, body, { signal }) =>
    new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('stop')))));
  fireEvent.click(row);
  fireEvent.click(button('固定已选候选'));
  expect(row).toBeDisabled();
  fireEvent.click(button('停止等待'));
  await waitFor(() => expect(button('固定已选候选')).toBeEnabled());
  expect(row).toBeChecked();
  expect(screen.getByRole('alert')).toHaveTextContent('服务器可能已生成评估记录');
});

test('explains a missing published species revision without suggesting a blind retry', async () => {
  getGmrepoComparisonCatalog.mockRejectedValueOnce(new Error('This derivation requires the published MetaPhlAn 4 species revision; no fallback to another revision.'));
  render(<QueryClientProvider client={new QueryClient()}>
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <CandidateComparisonPage />
    </MemoryRouter>
  </QueryClientProvider>);
  expect(await screen.findByRole('alert')).toHaveTextContent('返回主分析核对版本');
  expect(screen.queryByRole('button', { name: '重试' })).toBeNull();
  expect(screen.queryByRole('button', { name: '固定已选候选' })).toBeNull();
});
