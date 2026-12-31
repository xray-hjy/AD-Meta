import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { fetchJson } from '../../shared/api/client';
import JointSampleAnalysis from './JointSampleAnalysis';
import { sampleCatalog } from './jointSampleCatalog';

vi.mock('../../shared/api/client', async original => ({ ...await original(), fetchJson: vi.fn() }));
vi.mock('./jointSampleCatalog', async original => {
  const actual = await original();
  return { ...actual, sampleCatalog: vi.fn(actual.sampleCatalog) };
});

it('defers the sample catalogs and keeps the selection filter on reopening', async () => {
  const context = {
    runKey: 'run',
    species: [{ id: 'one', name: 'Species one' }, { id: 'two', name: 'Species two' }],
    kos: [{ id: 'K00001' }, { id: 'K00002' }],
  };
  fetchJson.mockResolvedValueOnce({
    species: [{ id: 'one', abundance: 0.1 }],
    kos: [{ id: 'K00001', abundance: 12 }],
  });
  render(<QueryClientProvider client={new QueryClient()}>
    <JointSampleAnalysis context={context} sampleCode="sample-1" onOpen={vi.fn()} />
  </QueryClientProvider>);

  const toggle = screen.getByRole('button', { name: '用此样本继续分析' });
  expect(fetchJson).not.toHaveBeenCalled();
  expect(sampleCatalog).not.toHaveBeenCalled();
  fireEvent.click(toggle);
  expect(await screen.findByText('物种（1）')).toBeVisible();
  expect(screen.getByText('KO（1）')).toBeVisible();
  expect(screen.getByRole('button', { name: '同步并打开' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: '仅看该样本已检出' }));
  fireEvent.click(toggle);
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(toggle);
  expect(screen.getByText('物种（2）')).toBeVisible();
  expect(screen.getByText('KO（2）')).toBeVisible();
  expect(fetchJson).toHaveBeenCalledTimes(1);
  expect(sampleCatalog).toHaveBeenCalledTimes(2);
});
