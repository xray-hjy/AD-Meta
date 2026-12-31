import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import EChartPageNavigation from './EChartPageNavigation';
import { pageChartGeometry } from '../viewport/pageChartGeometry';

vi.mock('../viewport/pageChartGeometry', () => ({
  navigatePageChart: vi.fn(), pageChartGeometry: vi.fn(),
}));
vi.mock('./useEChartNavigationPreview', () => ({ default: () => null }));

afterEach(() => vi.unstubAllGlobals());

test('the Sankey dock follows the visible chart area without adding anything to its scroll layout', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const surface = document.createElement('div');
  const chart = { getDom: () => surface, isDisposed: () => false };
  const geometry = {
    world: { width: 1200, height: 2000 },
    visible: { x: 0, y: 0, width: 640, height: 400 },
    clip: { left: 260, top: 60, right: 900, bottom: 700 },
    rect: { left: 260, top: 300, right: 1460, bottom: 2300 },
  };
  pageChartGeometry.mockReturnValue(geometry);
  const { container } = render(<EChartPageNavigation chart={chart} ariaLabel="桑基图全局预览" />);
  const overview = await screen.findByRole('complementary', { name: '桑基图全局预览' });
  const frame = overview.closest('[data-navigation-placement="overlay"]');
  expect(frame).toHaveStyle({
    position: 'fixed', pointerEvents: 'none', width: '640px', height: '400px', top: '300px', left: '260px',
  });
  expect(container).toBeEmptyDOMElement();
  fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  expect(frame).toHaveStyle({ width: '640px', height: '400px' });
  pageChartGeometry.mockReturnValue({
    ...geometry, visible: { x: 360, y: 940, width: 640, height: 640 },
    rect: { left: -100, top: -880, right: 1100, bottom: 1120 },
  });
  fireEvent.scroll(window);
  await waitFor(() => expect(frame).toHaveStyle({ left: '260px', top: '60px', height: '640px' }));
  expect(screen.getByRole('button', { name: '收起全局预览' })).toBeVisible();
  expect(surface).toBeEmptyDOMElement();
});
