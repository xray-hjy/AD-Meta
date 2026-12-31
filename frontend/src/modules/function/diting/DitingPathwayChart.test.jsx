import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import DitingPathwayChart from './DitingPathwayChart';
import { getDitingPathways } from '../api/diting';

vi.mock('../api/diting', async original => ({ ...await original(), getDitingPathways: vi.fn() }));
vi.mock('../../../shared/charts/echarts/CartesianEChart', () => ({
  default: ({ option }) => <div data-testid="series">{option.series.length}</div>,
}));
vi.mock('../../../shared/charts/echarts/renderEChartPreview', () => ({ default: () => '' }));

const samples = Array.from({ length: 8 }, (_, i) => ({ id: 'S' + i, group: i < 4 ? 'AD' : 'NC' }));
const items = Array.from({ length: 8 }, (_, i) => ({
  id: 'P' + i, name: 'Pathway ' + i, mean: 3.5 + i, values: samples.map((_, index) => i + index),
  groups: { AD: { mean: 1.5 + i, median: 1.5 + i, detected: i ? 4 : 3, count: 4 },
    NC: { mean: 5.5 + i, median: 5.5 + i, detected: 4, count: 4 } },
  effect: -1, ci: [-1, -0.6], pValue: 0.04, qValue: 0.7,
}));

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  getDitingPathways.mockResolvedValue({ samples, items, preprocessing: { standardKoCount: 4, additionalFunctionalGenes: [] } });
});
afterEach(() => vi.unstubAllGlobals());

test.each(['overview', 'effects', 'distribution'])('%s shows all candidates, filters the results table and updates focus', async mode => {
  render(<QueryClientProvider client={new QueryClient()}>
    <MemoryRouter><DitingPathwayChart slug="demo" revision="r1" mode={mode} /></MemoryRouter>
  </QueryClientProvider>);
  const summary = await screen.findByLabelText('聚焦通路统计摘要');
  expect(summary).toHaveTextContent('Pathway 7');
  const search = screen.getByLabelText('搜索通路候选');
  fireEvent.change(search, { target: { value: 'Pathway 2' } });
  fireEvent.click(screen.getByText('完整通路结果'));
  const table = await screen.findByLabelText('DiTing 完整通路统计');
  expect(within(table).getAllByRole('row')).toHaveLength(2);
  fireEvent.click(within(table).getByText('Pathway 2'));
  expect(summary).toHaveTextContent('Pathway 2');
  fireEvent.change(search, { target: { value: 'unknown' } });
  fireEvent.click(screen.getByText('清空搜索'));
  expect(search).toHaveValue('');
});
