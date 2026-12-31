import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { JointRankNavigation } from './JointRankViewport';

vi.mock('./useJointResult', () => ({ default: () => ({}) }));
afterEach(() => vi.unstubAllGlobals());

it('opens rank navigation over the same plot and locates a full-data rank in the detail view', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const onChange = vi.fn();
  const data = { span: 100, offset: 0, estimableCount: 100, cells: [] };
  render(<JointRankNavigation data={data} viewport={{ span: 0, offset: 0 }} metric={{ id: 'score' }}
    background="#fff" colors={['#893f42', '#42768a']} detailRows={10} onChange={onChange}>
    <div data-testid="plot" />
  </JointRankNavigation>);
  const plot = screen.getByTestId('plot');
  const layout = plot.closest('.joint-rank-surface__layout');
  expect(layout).toHaveAttribute('data-navigation-placement', 'overlay');
  fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  const rank = await screen.findByRole('spinbutton', { name: '定位名次' });
  fireEvent.change(rank, { target: { value: '100' } });
  fireEvent.click(screen.getByRole('button', { name: '定位', exact: true }));
  expect(onChange).toHaveBeenCalledWith(90, 10);
  fireEvent.click(screen.getByRole('button', { name: '收起全局预览' }));
  expect(screen.getByTestId('plot')).toBe(plot);
  expect(layout).toHaveAttribute('data-navigation-placement', 'overlay');
});
