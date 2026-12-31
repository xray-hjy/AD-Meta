import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import OrdinationFilterControls from './OrdinationFilterControls';

vi.mock('./useOrdinationFilterPreview', () => ({
  default: () => ({ preview: { result: {
    filter: { selectedCount: 50, sourceFeatureCount: 800, retainedMass: { mean: 0.55, minimum: 0.1 } },
    sampleFiltering: { selectedSampleCount: 8, sourceSampleCount: 8, excludedZeroTotalSamples: [], excludedZeroAfterFilterSamples: [] },
    rows: Array.from({ length: 102 }, (_, index) => ({
      feature: `k__Bacteria|g__Group${Math.floor(index / 50)}|s__Species_${index + 1}`,
      meanRelativeAbundance: 0.005, prevalence: 0.1, status: index < 50 ? 'displayed' : 'excluded',
    })),
  } } }),
}));

const props = {
  kind: 'pca', topN: 50, scope: { mode: 'cohort' }, scopeReady: true, appliedScopeLabel: '全部样本',
  parameters: { filterPreset: 'top_n', minimumRelativeAbundance: 0.0001, minimumPrevalence: 0.1 },
};
const toggle = name => fireEvent.click(screen.getByRole('button', { name }));

test.each(['pca', 'pcoa'])('%s 筛选明细分页渲染，按完整路径跨页查找并复位', async kind => {
  render(<OrdinationFilterControls {...props} kind={kind} />);
  toggle('筛选与明细');
  fireEvent.click(screen.getByText(/查看本次筛选明细/));
  const search = await screen.findByRole('searchbox', { name: '查找筛选明细中的物种' });
  expect(screen.getAllByText(/^Species_/)).toHaveLength(50);
  toggle('下一页');
  expect(screen.getByText('51–100 / 102 个物种')).toBeVisible();
  expect(screen.queryByText('Species_1')).toBeNull();
  fireEvent.change(search, { target: { value: 'G__group2' } });
  expect(screen.getByText('1–2 / 2 个物种')).toBeVisible();
  expect(screen.queryByRole('navigation', { name: '物种筛选明细分页' })).toBeNull();
  toggle('Species_102');
  expect(screen.getByText('k__Bacteria|g__Group2|s__Species_102')).toBeVisible();
  fireEvent.change(search, { target: { value: 'no-match' } });
  expect(screen.getByText('没有匹配的物种')).toBeVisible();
  fireEvent.change(search, { target: { value: '' } });
  expect(screen.getByText('1–50 / 102 个物种')).toBeVisible();
});

test('收起编辑区保留草稿，摘要只显示已提交条件，应用后回到图表', () => {
  const onChange = vi.fn();
  const { rerender } = render(<OrdinationFilterControls {...props} onChange={onChange} />);
  expect(screen.getByText('高丰度 Top 50')).toBeVisible();
  expect(screen.queryByRole('spinbutton')).toBeNull();
  expect(screen.getByRole('list', { name: '筛选统计' })).toHaveTextContent('有效样本 8 / 8');
  toggle('筛选与明细');
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '75' } });
  toggle('收起筛选');
  expect(screen.getByText('高丰度 Top 50')).toBeVisible();
  expect(screen.getByText(/条件尚未应用/)).toBeVisible();
  expect(screen.queryByRole('list', { name: '筛选统计' })).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
  toggle('筛选与明细');
  expect(screen.getByRole('spinbutton')).toHaveValue(75);
  toggle('应用筛选并重新计算');
  expect(onChange).toHaveBeenCalledWith(props.scope, 75, props.parameters);
  rerender(<OrdinationFilterControls {...props} topN={75} onChange={onChange} />);
  expect(screen.getByText('高丰度 Top 75')).toBeVisible();
  expect(screen.getByText(/当前条件已应用/)).toBeVisible();
  expect(screen.queryByRole('spinbutton')).toBeNull();
});

test('PCoA 显示标准筛选预设，重新计算失败时不显示新筛选统计', () => {
  render(<OrdinationFilterControls {...props} kind="pcoa" parameters={{ ...props.parameters, filterPreset: 'standard' }} applyFailed />);
  expect(screen.getByText('标准 · 0.01% / 10% 样本')).toBeVisible();
  expect(screen.getByText(/重新计算失败/)).toBeVisible();
  expect(screen.queryByRole('list', { name: '筛选统计' })).toBeNull();
  toggle('筛选与明细');
  expect(screen.getByText('怎样选择阈值')).toBeVisible();
});
