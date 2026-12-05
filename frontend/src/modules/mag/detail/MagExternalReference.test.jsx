import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getGmrepoCatalog, getGmrepoMagMapping } from '../../../analysis/evidence-links/referenceApi';
import MagExternalReference from './MagExternalReference';

vi.mock('../../../analysis/evidence-links/referenceApi', () => ({ getGmrepoCatalog: vi.fn(), getGmrepoMagMapping: vi.fn() }));

const fixture = {
  subjectType: 'mag', subjectId: 'member_123', sourceRevision: 'mag-v1',
  referenceRevision: 'ref-v1', representativeMag: 'rep_456',
};

function mount() {
  const client = new QueryClient();
  return render(<MemoryRouter initialEntries={['/analysis/mag?dataset=cohort1']}>
    <QueryClientProvider client={client}>
      <MagExternalReference magId="member_123" revision="mag-v1" overview={{ capabilities: { crosswalk: true } }} />
    </QueryClientProvider>
  </MemoryRouter>);
}

beforeEach(() => {
  vi.resetAllMocks();
  getGmrepoCatalog.mockResolvedValue({ provenance: { fingerprint: 'ref-v1' } });
});

test('links a clustered MAG to a versioned genus assessment', async () => {
  getGmrepoMagMapping.mockResolvedValue({ ...fixture, status: 'mapped', genus: { name: 'Bacteroides' }, reasons: [] });
  mount();
  const link = await screen.findByRole('link', { name: '查看属级参考' });
  expect(screen.getByText('分类对应来自聚类代表 MAG rep_456。')).toBeVisible();
  expect(getGmrepoMagMapping).toHaveBeenCalledWith({ subjectId: 'member_123', sourceRevision: 'mag-v1', revision: 'ref-v1' }, expect.anything());
  expect(Object.fromEntries(new URL(link.href).searchParams)).toMatchObject({
    subjectType: 'mag', subjectId: 'member_123', sourceRevision: 'mag-v1', revision: 'ref-v1', returnTo: '/analysis/mag?dataset=cohort1',
  });
});

test('keeps the reference directory separate from a disabled unmatched MAG action', async () => {
  getGmrepoMagMapping.mockResolvedValue({ ...fixture, status: 'no_reference_match', reasons: ['当前快照没有对应菌属。'] });
  mount();
  expect(await screen.findByRole('button', { name: '暂无对应' })).toBeDisabled();
  expect(screen.getByRole('link', { name: '浏览 GMrepo 参考菌属' }).getAttribute('href')).toMatch(/^\/reference\/gmrepo\?/);
  expect(screen.queryByRole('link', { name: '查看属级参考' })).toBeNull();
});

test('shows a local explanation for a MAG pending classification review', async () => {
  getGmrepoMagMapping.mockResolvedValue({ ...fixture, status: 'needs_review', reasons: ['分类归属存在歧义。'] });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: '分类待核查，查看原因' }));
  const explanation = await screen.findByRole('dialog', { name: '分类待核查' });
  expect(explanation).toHaveAccessibleDescription('分类归属存在歧义。');
  expect(screen.queryByRole('link', { name: '查看属级参考' })).toBeNull();
});
