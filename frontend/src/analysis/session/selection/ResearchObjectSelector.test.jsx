import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, test, vi } from 'vitest';
import ResearchObjectSelector from './ResearchObjectSelector';

const { scopedFeatures } = vi.hoisted(() => ({ scopedFeatures: vi.fn() }));
vi.mock('../scope/useScopedFeatures', () => ({ default: (...args) => scopedFeatures(...args) }));
const scope = { mode: 'cohort', groups: [], sampleCodes: [] };
const candidates = ['Alpha_species', 'Beta_species'].map((name, index) => ({
  featureId: `feature-${index}`, fullName: `k__Bacteria|s__${name}`, shortName: name,
  rank: index + 1, detectedSampleCount: 8 - index, prevalence: .8 - index * .1,
}));
const ranked = { mode: 'ranked', ranking: 'mean_abundance', limit: 30, items: [] };

function Selector({ initial = ranked, ...props }) {
  const [value, setValue] = useState(initial);
  const [client] = useState(() => new QueryClient());
  return <QueryClientProvider client={client}>
    <ResearchObjectSelector runKey="run" artifactKey="artifact" scope={scope} value={value} onChange={setValue} {...props} />
  </QueryClientProvider>;
}

beforeEach(() => { scopedFeatures.mockReset(); scopedFeatures.mockReturnValue({
  data: { items: candidates, total: 2, sourceFeatureCount: 9460 }, loading: false, fetching: false, error: null,
}); });

test.each([[1401, 1000, 2000], [3353, 3000, 4000], [10500, 10000, 11000]])(
  'limits the Top N presets for %i source species', async (sourceFeatureCount, last, next) => {
    render(<Selector sourceFeatureCount={sourceFeatureCount} />);
    const control = screen.getByRole('combobox', { name: '参与计算的物种数' });
    fireEvent.click(control);
    const largest = await screen.findByRole('option', { name: `Top ${last}` });
    expect(screen.queryByRole('option', { name: `Top ${next}` })).toBeNull();
    fireEvent.pointerDown(largest, { pointerType: 'mouse', button: 0 });
    fireEvent.click(largest);
    expect(control).toHaveTextContent(`Top ${last}`);
  },
);

test('includes ranked results in the pool and carries them into custom selection', () => {
  render(<Selector plottedItems={candidates} />);
  expect(screen.getByLabelText('参与计算的物种数')).toHaveTextContent('Top 30');
  expect(screen.getByText(/平均丰度降序排名，包含零值/)).toBeVisible();
  expect(screen.getByText('对象池 2 个物种')).toBeVisible();
  expect(screen.getByRole('combobox', { name: '池内状态' })).toBeVisible();
  expect(screen.getByRole('checkbox', { name: '参与绘图 Alpha_species' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: '自定义物种' }));
  expect(screen.getByText('对象池 2 个物种')).toBeVisible();
  expect(screen.getByRole('button', { name: '添加到对象池 Alpha_species' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: '参与绘图 Alpha_species' }));
  expect(screen.getByText('待绘图 1 个')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '按丰度排名' }));
  expect(screen.getByRole('checkbox', { name: '参与绘图 Alpha_species' })).toBeChecked();
});

test('separates pool membership, draft plotting, and the actual rendered collection', () => {
  render(<Selector initial={{ ...ranked, mode: 'explicit', items: candidates }} plottedItems={[candidates[0]]} isDirty dirtyCount={2} />);
  expect(screen.getByText('当前图表 1 个物种')).toBeVisible();
  expect(screen.getByText('待绘图 2 个')).toBeVisible();
  expect(screen.getByText('有 2 项修改尚未应用')).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', { name: '参与绘图 Alpha_species' }));
  expect(screen.getByText('待绘图 1 个')).toBeVisible();
  expect(screen.getByText('对象池 2 个物种')).toBeVisible();
  expect(screen.getByText('当前图表 1 个物种')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '从对象池移除 Alpha_species' }));
  expect(screen.getByText('对象池 1 个物种')).toBeVisible();
});

test('filters only the pool and batch toggles remain explicit about covering the entire pool', () => {
  render(<Selector initial={{ ...ranked, mode: 'explicit', items: candidates }} isDirty />);
  fireEvent.change(screen.getByRole('searchbox', { name: '池内搜索' }), { target: { value: 'Alpha' } });
  const pool = screen.getByRole('list', { name: '对象池列表' });
  expect(within(pool).getAllByRole('listitem')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: '全池暂不绘图' }));
  expect(screen.getByText('待绘图 0 个')).toBeVisible();
  expect(screen.getByRole('button', { name: '应用选择' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '全池参与绘图' }));
  expect(screen.getByText('待绘图 2 个')).toBeVisible();
  expect(screen.getByRole('button', { name: '应用选择' })).toBeEnabled();
  expect(screen.getByText('对象池 2 个物种')).toBeVisible();
});

test('batch checks and unchecks matching pool items across pages while preserving other items', () => {
  const items = [
    { ...candidates[0], included: true },
    { ...candidates[1], included: false },
    ...Array.from({ length: 55 }, (_, index) => ({
      featureId: `k-match-${index + 1}`, shortName: `KO ${index + 1}`, included: index === 0,
    })),
  ];
  render(<Selector initial={{ ...ranked, mode: 'explicit', items }} featureLabel="KO" filterBulkSelection showRankedControls={false} />);
  const search = screen.getByRole('searchbox', { name: '池内搜索' });
  fireEvent.change(search, { target: { value: 'k-match' } });
  expect(screen.getByText('匹配 55 项 · 已勾选 1 项')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '勾选匹配项' }));
  expect(screen.getByText('匹配 55 项 · 已勾选 55 项')).toBeVisible();
  fireEvent.click(within(screen.getByRole('navigation', { name: '对象池分页' })).getByRole('button', { name: '下一页' }));
  expect(screen.getByRole('checkbox', { name: '参与绘图 KO 55' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: '取消勾选匹配项' }));
  expect(screen.getByRole('checkbox', { name: '参与绘图 KO 55' })).not.toBeChecked();
  expect(screen.getByText('匹配 55 项 · 已勾选 0 项')).toBeVisible();
  fireEvent.change(search, { target: { value: '' } });
  expect(screen.getByRole('checkbox', { name: '参与绘图 Alpha_species' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: '参与绘图 Beta_species' })).not.toBeChecked();
  expect(screen.getByRole('button', { name: '全池参与绘图' })).toBeEnabled();
});

test('applies a batch operation to the intersection of pool search and status', async () => {
  const items = [...candidates, { ...candidates[0], featureId: 'other', shortName: 'Gamma', fullName: 'Gamma' }];
  render(<Selector initial={{ ...ranked, mode: 'explicit', items }} plottedItems={[candidates[0]]} filterBulkSelection />);
  const search = screen.getByRole('searchbox', { name: '池内搜索' });
  fireEvent.change(search, { target: { value: 'species' } });
  fireEvent.click(screen.getByRole('combobox', { name: '池内状态' }));
  const hidden = await screen.findByRole('option', { name: '未展示' });
  fireEvent.pointerDown(hidden, { pointerType: 'mouse', button: 0 });
  fireEvent.click(hidden);
  expect(screen.getByText('匹配 1 项 · 已勾选 1 项')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '取消勾选匹配项' }));
  expect(screen.getByRole('checkbox', { name: '参与绘图 Beta_species' })).not.toBeChecked();
  expect(screen.getByText('待绘图 2 个')).toBeVisible();
});

test('paginates the complete candidate catalog and resets the offset when search or scope changes', async () => {
  scopedFeatures.mockImplementation((_run, _artifact, request) => ({ data: { items: candidates, total: 120 }, fetching: false,
    ...request.query && { data: { items: candidates.slice(0, 1), total: 1 } } }));
  const { rerender } = render(<Selector initial={{ ...ranked, mode: 'explicit' }} />);
  fireEvent.click(screen.getByRole('button', { name: '下一页候选' }));
  expect(scopedFeatures.mock.calls.at(-1)[2].offset).toBe(50);
  fireEvent.change(screen.getByLabelText('检索全部物种', { selector: 'input' }), { target: { value: 'Alpha' } });
  await waitFor(() => expect(scopedFeatures.mock.calls.at(-1)[2]).toEqual(expect.objectContaining({ query: 'Alpha', offset: 0 })));
  expect(screen.getByRole('button', { name: '下一页候选' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('检索全部物种', { selector: 'input' }), { target: { value: '' } });
  await waitFor(() => expect(scopedFeatures.mock.calls.at(-1)[2].query).toBe(''));
  fireEvent.click(screen.getByRole('button', { name: '下一页候选' }));
  rerender(<Selector initial={{ ...ranked, mode: 'explicit' }} scope={{ mode: 'group', groups: ['AD'], sampleCodes: [] }} />);
  expect(scopedFeatures.mock.calls.at(-1)[2].offset).toBe(0);
});

test('does not expose stale candidates while a page is loading or a query has failed', () => {
  scopedFeatures.mockReturnValue({ data: { items: candidates, total: 120 }, placeholder: true, fetching: true });
  const { rerender } = render(<Selector initial={{ ...ranked, mode: 'explicit' }} />);
  expect(screen.queryByRole('button', { name: '添加到对象池 Alpha_species' })).toBeNull();
  expect(screen.getByRole('button', { name: '下一页候选' })).toBeDisabled();
  scopedFeatures.mockReturnValue({ data: { items: candidates, total: 120 }, error: 'offline', fetching: false });
  rerender(<Selector initial={{ ...ranked, mode: 'explicit' }} />);
  expect(screen.getByText('候选物种加载失败：offline')).toBeVisible();
  expect(screen.queryByRole('button', { name: '添加到对象池 Alpha_species' })).toBeNull();
});

test('keeps complete identity accessible and routes apply and undo through the existing callbacks', () => {
  const onApply = vi.fn(), onReset = vi.fn();
  render(<Selector initial={{ ...ranked, mode: 'explicit', items: [candidates[0]] }} isDirty onApply={onApply} onReset={onReset} />);
  const pool = screen.getByRole('list', { name: '对象池列表' });
  fireEvent.click(within(pool).getByText('完整名称与 ID'));
  expect(within(pool).getByText(candidates[0].fullName)).toBeVisible();
  expect(within(pool).getByText(candidates[0].featureId)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '应用选择' }));
  fireEvent.click(screen.getByRole('button', { name: '撤销未应用修改' }));
  expect(onApply).toHaveBeenCalledOnce();
  expect(onReset).toHaveBeenCalledOnce();
});

test('can switch from the catalog to an existing pool without editing its checked items', () => {
  const onApply = vi.fn();
  render(<Selector initial={{ ...ranked, mode: 'explicit', items: [candidates[0]] }}
    poolSelectionActive={false} showRankedControls={false} plottedCount={120} onApply={onApply} />);
  expect(screen.getByText('当前使用目录匹配范围')).toBeVisible();
  expect(screen.getByText('池内已勾选 1 个')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '使用对象池' }));
  expect(onApply).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: '撤销未应用修改' })).toBeDisabled();
});

test('reports calculation failure against the rendered result rather than claiming a new selection was applied', () => {
  render(<Selector initial={{ ...ranked, mode: 'explicit', items: candidates }} plottedItems={[candidates[0]]} refreshError="offline" />);
  expect(screen.getByText('当前图表 1 个物种')).toBeVisible();
  expect(screen.getByText('计算失败，图表仍为上一版本；请在图表区重试')).toBeVisible();
  expect(screen.queryByText('选择已应用')).toBeNull();
});

test('inverts only matched items and confirms removal without affecting other objects', () => {
  render(<Selector initial={{ ...ranked, mode: 'explicit', items: candidates }} filterBulkSelection />);
  const search = screen.getByRole('searchbox', { name: '池内搜索' });
  fireEvent.change(search, { target: { value: 'Beta' } });
  const button = name => screen.getByRole('button', { name });
  fireEvent.click(button('反选'));
  expect(screen.getByText('待绘图 1 个')).toBeVisible();
  expect(button('移出勾选')).toBeDisabled();
  fireEvent.click(button('反选'));
  fireEvent.click(button('移出勾选'));
  fireEvent.click(button('取消'));
  expect(screen.getByText('待绘图 2 个')).toBeVisible();
  fireEvent.click(button('移出勾选'));
  fireEvent.click(button('确认移出'));
  fireEvent.change(search, { target: { value: '' } });
  expect(screen.getByRole('checkbox', { name: '参与绘图 Alpha_species' })).toBeChecked();
  expect(screen.queryByRole('checkbox', { name: '参与绘图 Beta_species' })).toBeNull();
});

test('respects the plot cap and supports per-page batches without changing other pages', () => {
  const items = Array.from({ length: 55 }, (_, index) => ({
    featureId: String(index), shortName: 'Item ' + index, included: index === 0,
  }));
  render(<Selector initial={{ ...ranked, mode: 'explicit', items }} maxSelected={6} filterBulkSelection />);
  expect(screen.getByRole('button', { name: '反选' })).toBeDisabled();
  fireEvent.click(within(screen.getByRole('navigation', { name: '对象池分页' })).getByRole('button', { name: '下一页' }));
  fireEvent.change(screen.getByLabelText('批量操作范围'), { target: { value: 'page' } });
  fireEvent.click(screen.getByRole('button', { name: '反选' }));
  expect(screen.getByText('待绘图 6 个')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '取消本页勾选' }));
  expect(screen.getByText('待绘图 1 个')).toBeVisible();
  fireEvent.change(screen.getByLabelText('批量操作范围'), { target: { value: 'all' } });
  fireEvent.click(screen.getByRole('button', { name: '按顺序补选 5 项' }));
  expect(screen.getByText('待绘图 6 个')).toBeVisible();
  expect(screen.getByRole('checkbox', { name: '参与绘图 Item 54' })).not.toBeChecked();
});
