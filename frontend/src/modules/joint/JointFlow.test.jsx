import { jointResponses as responses } from '../../test/workspaceExamples';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { fetchJson } from '../../shared/api/client';
import JointWorkspace from './JointWorkspace';

vi.mock('../../shared/api/client', async original => ({ ...await original(), fetchJson: vi.fn() }));
vi.mock('../../analysis/session/runs/useAnalysisRuns', () => ({ default: () => ({ data: [] }) }));
vi.mock('../../shared/charts/echarts/CartesianEChart', () => ({
  default: ({ ariaLabel, option }) => <div role="img" aria-label={ariaLabel} data-series={option.series.length} />,
}));

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }), putImageData() {},
    save() {}, restore() {}, scale() {}, rect() {}, clip() {}, beginPath() {}, moveTo() {}, lineTo() {},
    stroke() {}, strokeRect() {}, strokeText() {}, fillText() {},
    measureText: text => ({ width: text.length * 7 }), fillRect() {}, clearRect() {}, drawImage() {}, setTransform() {},
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA==');
  fetchJson.mockClear();
  fetchJson.mockImplementation(async path => responses[path.split('?')[0].split('/').at(-1)]);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function openView(view) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MemoryRouter initialEntries={['/?domain=joint&jointView=' + view + '&jointSpecies=sp1&jointKo=K00001']}>
    <QueryClientProvider client={client}><JointWorkspace datasets={[]} /></QueryClientProvider>
  </MemoryRouter>);
}

async function button(name) {
  const label = await screen.findByText(name, { selector: 'button, button span, button strong' }, { timeout: 8000 });
  return label.closest('button');
}

test('paired ordination can combine and split both layers', async () => {
  openView('summary');
  fireEvent.click(await button('合图'));
  expect(await button('合图')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(await button('分图'));
  expect(await button('分图')).toHaveAttribute('aria-pressed', 'true');
});

test('coverage switches the denominator and exposes batch details', async () => {
  openView('cohorts');
  fireEvent.click(await button('比例'));
  fireEvent.click(await button('批次构成'));
  fireEvent.click(await button(/批次构成明细/));
  expect(await screen.findByRole('table')).toBeVisible();
});

test.each([['detection', '各层检出数据'], ['batch', '批次关联数据']])('%s loads the linked pair and its data table', async (view, label) => {
  openView(view);
  fireEvent.click(await button(view === 'batch' ? '逐批排除' : '样本数'));
  const toggle = await button(new RegExp(label));
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(within(await screen.findByRole('table')).getAllByRole('row').length).toBeGreaterThan(1);
});

test.each(['heatmap', 'dots', 'slope'])('association %s shares the pair pool', async kind => {
  openView('association-' + kind);
  fireEvent.click(await button('展开对象池'));
  const tabs = await screen.findByRole('group', { name: '对象池分类' });
  fireEvent.click(within(tabs).getByText('KO'));
  expect(within(tabs).getByText('KO').closest('button')).toHaveAttribute('aria-pressed', 'true');
  expect(await button('收起对象池')).toBeVisible();
});
