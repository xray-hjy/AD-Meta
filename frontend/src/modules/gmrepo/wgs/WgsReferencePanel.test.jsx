import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { test, vi } from 'vitest';
import { fetchJson } from '../../../shared/api/client';
import WgsReferencePanel from './WgsReferencePanel';

vi.mock('../../../shared/api/client', () => ({ fetchJson: vi.fn() }));

const catalog = { fingerprint: 'wgs-revision', projectId: 'PRJTEST', sampleCount: 2,
  groupCounts: { preclinical_AD: 1, biomarker_negative_CN: 1 } };

function mount(entry) {
  const client = new QueryClient();
  fetchJson.mockClear();
  return render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[entry]}><WgsReferencePanel /></MemoryRouter>
  </QueryClientProvider>);
}

test('paginates the entire local directory without another request', async () => {
  fetchJson.mockResolvedValue({ ...catalog, featureCounts: { genus: 0, species: 505 }, total: 505,
    items: Array.from({ length: 505 }, (_, index) => ({ featureId: `s-${index + 1}`, name: `Species ${index + 1}`,
      level: 'species', clade: `k__Bacteria|g__Example|s__Species_${index + 1}` })) });
  mount('/reference/gmrepo?section=wgs&wgsLevel=species&wgsPage=5');
  const row = await screen.findByRole('button', { name: 'Species 33' });
  const pager = within(screen.getByRole('navigation', { name: '候选对象分页' }));
  expect(pager.getByRole('button', { name: '第 4 页' })).toBeVisible();
  expect(pager.getByRole('button', { name: '第 64 页' })).toBeVisible();
  fireEvent.click(pager.getByRole('button', { name: '下一页' }));
  expect(row).not.toBeInTheDocument();
  expect(pager.getByRole('button', { name: '第 6 页' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('button', { name: 'Species 41' })).toBeVisible();
  expect(fetchJson).toHaveBeenCalledTimes(1);
});

test('ranks name prefixes first and previews a genus before browsing its species', async () => {
  const items = [
    { featureId: 'genus-1', name: 'Otherbac', level: 'genus', clade: 'k__Bacteria|g__Otherbac' },
    { featureId: 'genus-2', name: 'Bacteroides', level: 'genus', clade: 'k__Bacteria|g__Bacteroides' },
    { featureId: 'species-1', name: 'Bacteroides uniformis', level: 'species', clade: 'k__Bacteria|g__Bacteroides|s__Bacteroides_uniformis' },
  ];
  fetchJson.mockResolvedValue({ ...catalog, featureCounts: { genus: 2, species: 1 }, total: 3, items });
  mount('/reference/gmrepo?section=wgs');
  const input = await screen.findByRole('combobox', { name: '查找对象' });
  fireEvent.input(input, { inputType: 'insertText', target: { value: 'bac' } });
  const [first] = await screen.findAllByRole('option');
  expect(first).toHaveTextContent('Bacteroides');
  expect(screen.queryByRole('option', { name: /Otherbac/ })).not.toBeInTheDocument();

  fireEvent.keyDown(input, { key: 'Escape' });
  fireEvent.click(await screen.findByRole('button', { name: '浏览对象目录' }));
  const dialog = within(await screen.findByRole('dialog', { name: '选择研究对象' }));
  fireEvent.click(dialog.getByRole('button', { name: /Bacteroides/ }));
  expect(dialog.getByText('genus-2')).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: '浏览该属的物种' }));
  expect(dialog.getByText('Bacteroides 属下的物种')).toBeVisible();
  expect(dialog.getByRole('button', { name: /Bacteroides uniformis/ })).toBeVisible();
  expect(fetchJson).toHaveBeenCalledTimes(1);
});
