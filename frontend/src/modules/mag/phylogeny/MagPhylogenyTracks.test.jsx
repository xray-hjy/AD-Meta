import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import MagPhylogenyTracks from './MagPhylogenyTracks';

test('fitting, swapping axes and restoring a tree keeps the same selectable MAG leaves', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('scrollBy', vi.fn());
  const mags = Array.from({ length: 60 }, (_, index) => ({ magId: 'M' + index }));
  const data = {
    tree: { children: mags.map(({ magId }) => ({ name: magId, branchLength: 0.1 })) },
    matrix: { mags, features: [{ featureId: 'K00001' }], values: mags.map((_, index) => [index]) },
  };
  const select = vi.fn();
  render(<MagPhylogenyTracks data={data} mode="length" onSelect={select} />);
  const fit = screen.getByText('适应一屏');
  fireEvent.click(fit);
  expect(fit).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByText('1:1'));
  expect(fit).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(screen.getByRole('button', { name: '交换横纵轴' }));
  expect(screen.getByText(/横向滚动/)).toHaveTextContent('60 个叶节点');
  fireEvent.click(screen.getByLabelText('查看 MAG M1'));
  expect(select).toHaveBeenCalledWith({ magId: 'M1', role: 'leaf' });
  fireEvent.click(screen.getByText('全树总览'));
  expect(screen.getByLabelText('查看 MAG M59')).toBeInTheDocument();
});

afterEach(() => vi.unstubAllGlobals());
