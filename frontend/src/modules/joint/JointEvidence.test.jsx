import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import JointEvidence from './JointEvidence';
import useMagReleases from '../mag/releases/useMagReleases';
import { loadJointMagCarriers } from './jointMagCarriers';

vi.mock('../mag/releases/useMagReleases', () => ({ default: vi.fn() }));
vi.mock('./jointMagCarriers', async importOriginal => ({ ...await importOriginal(), loadJointMagCarriers: vi.fn() }));

const release = {
  key: 'mag-release',
  modules: { metabolism: 'functional-revision' },
  communityResults: { ko: { revision: 'ko-revision', datasetSlug: 'ko-data' } },
};

function renderEvidence(koId, releases = [release]) {
  useMagReleases.mockReturnValue({ data: { items: releases } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>
    <JointEvidence runKey="run" cohortKey="cohort" koRevision="ko-revision" koId={koId}
      kos={[{ id: koId, name: koId }]} />
  </QueryClientProvider>);
}

test('a measured zero keeps source and pathway context without illustrative MAG results', async () => {
  loadJointMagCarriers.mockResolvedValueOnce({ total: 0, testFamily: 872, items: [] });
  renderEvidence('K00001');
  expect(await screen.findByText('0 / 872 个代表 MAG 有注释记录')).toBeVisible();
  expect(screen.getByText(/本次 MAG 发布未查到 K00001/)).toBeVisible();
  expect(screen.getByText(/不能由此判断群落中缺少该功能/)).toHaveTextContent('DiTing');
  expect(screen.queryByRole('region', { name: 'MAG 图形总览' })).toBeNull();
  expect(screen.queryByRole('navigation', { name: 'MAG 证据视图' })).toBeNull();
  expect(screen.queryByRole('button', { name: '下载 MAG 数据' })).toBeNull();
  expect(screen.getByText('DiTing 通路关联')).toBeVisible();
  fireEvent.click(screen.getByText('注释来源与发布版本'));
  expect(screen.getByText('ko-revision')).toBeVisible();
  expect(screen.getByText('functional-revision')).toBeVisible();
});

test('the overview identifies all previews as examples once and opens the selected KO data', async () => {
  loadJointMagCarriers.mockResolvedValueOnce({ total: 1, testFamily: 3, items: [{ magId: 'MAG01', geneCount: 2 }] });
  renderEvidence('K02004');
  const gallery = await screen.findByRole('region', { name: 'MAG 图形总览' });
  const cards = within(gallery).getAllByRole('button');
  expect(cards).toHaveLength(5);
  expect(screen.getByText('图形示例，选择视图查看 K02004 的结果')).toBeVisible();
  cards.forEach(card => expect(card.querySelector('.chart-view-gallery__preview svg')).toBeInTheDocument());
  fireEvent.click(within(gallery).getByRole('button', { name: 'MAG 明细' }));
  expect(screen.getByRole('rowheader', { name: 'MAG01' })).toBeVisible();
  expect(screen.queryByText(/图形示例/)).toBeNull();
});

test('unavailable releases and failed requests are distinct from a zero count', async () => {
  const missing = renderEvidence('K00001', []);
  expect(screen.getByText(/尚无对应的 MAG 功能注释发布/)).toBeVisible();
  expect(screen.queryByText(/本次 MAG 发布未查到/)).toBeNull();
  missing.unmount();
  loadJointMagCarriers.mockRejectedValueOnce(new Error('连接中断')).mockResolvedValueOnce({ total: 0, items: [] });
  renderEvidence('K00001');
  expect(await screen.findByRole('alert')).toHaveTextContent('连接中断');
  expect(screen.queryByText(/本次 MAG 发布未查到/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(await screen.findByText(/本次 MAG 发布未查到/)).toBeVisible();
});
