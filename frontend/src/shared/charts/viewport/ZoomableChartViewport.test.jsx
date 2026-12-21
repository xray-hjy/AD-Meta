import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import ZoomableChartViewport from './ZoomableChartViewport';

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} })));
});
afterEach(() => vi.unstubAllGlobals());

const snapshot = () => JSON.parse(screen.getByTestId('viewport-layout').textContent);
const host = () => document.querySelector('.zoomable-chart__viewport');
function resizeViewport(width, height = 650) {
  Object.defineProperties(host(), { clientWidth: { configurable: true, value: width }, clientHeight: { configurable: true, value: height } });
  act(() => window.dispatchEvent(new Event('resize')));
}

function renderViewport() {
  return render(<ZoomableChartViewport world={{ width: 2000, height: 1000 }} insets={{ left: 95, top: 42 }}
    extraRight={56} extraBottom={84} navigationDockBottom={12} viewportHeight={650}>
    {({ plot, camera, visible }) => <output data-testid="viewport-layout">{JSON.stringify({ plot, camera, visible })}</output>}
  </ZoomableChartViewport>);
}

test('collapsing the preview expands the desktop plot and reopening restores its layout', () => {
  renderViewport();
  resizeViewport(1280);
  const before = snapshot();
  fireEvent.click(screen.getByRole('button', { name: '收起全局预览' }));
  const after = snapshot();
  expect(after.plot.width - before.plot.width).toBe(304);
  for (const key of ['x', 'y', 'width', 'height']) {
    expect(after.visible[key]).toBeCloseTo(before.visible[key]); // Fit still shows all data.
  }
  fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  expect(snapshot().plot).toEqual(before.plot);
});

test('on narrow screens collapse reclaims the panel height and leaves native slider gutters', () => {
  renderViewport();
  resizeViewport(390);
  expect(host()).toHaveAttribute('data-navigation-placement', 'bottom');
  const before = snapshot();
  fireEvent.click(screen.getByRole('button', { name: '收起全局预览' }));
  const after = snapshot();
  expect(after.plot.height - before.plot.height).toBe(234);
  expect(390 - after.plot.left - after.plot.width).toBe(72);
  expect(650 - after.plot.top - after.plot.height).toBe(179);
});

test('stacking adds canvas height instead of reducing the drawable plot', () => {
  renderViewport();
  resizeViewport(390, 884);
  const expanded = snapshot().plot;
  expect(host().style.height).toBe('calc(884px)');
  fireEvent.click(screen.getByRole('button', { name: '收起全局预览' }));
  resizeViewport(390);
  expect(snapshot().plot).toEqual(expanded);
});

test('the preview shrinks with available width before moving below the plot', () => {
  renderViewport();
  resizeViewport(1280);
  expect(host()).toHaveAttribute('data-navigation-placement', 'side');
  const plotHeight = snapshot().plot.height;
  const dock = host().querySelector('.chart-navigation-dock');
  expect(dock).toHaveStyle({ maxWidth: '304px' });

  resizeViewport(1000);
  expect(host()).toHaveAttribute('data-navigation-placement', 'side');
  expect(dock).toHaveStyle({ maxWidth: '229px' });

  resizeViewport(850);
  expect(host()).toHaveAttribute('data-navigation-placement', 'side');
  expect(dock).toHaveStyle({ maxWidth: '189px' });
  expect(snapshot().plot.height).toBe(plotHeight);
  expect(snapshot().plot.width).toBe(494);

  resizeViewport(700);
  expect(host()).toHaveAttribute('data-navigation-placement', 'bottom');
  expect(snapshot().plot.height).toBeLessThan(plotHeight);
  expect(snapshot().plot.width).toBe(533);

  resizeViewport(1280);
  expect(host()).toHaveAttribute('data-navigation-placement', 'side');
  expect(dock).toHaveStyle({ maxWidth: '304px' });
});

test('zoom toolbar and preview can be enabled independently', () => {
  const viewport = (showZoomToolbar, showNavigation) => (
    <ZoomableChartViewport world={{ width: 2000, height: 1000 }} insets={{ left: 95, top: 42 }}
      showZoomToolbar={showZoomToolbar} showNavigation={showNavigation}>
      {() => <div />}
    </ZoomableChartViewport>
  );
  const mounted = render(viewport(false, true));
  expect(screen.queryByRole('toolbar', { name: '图形缩放与导航' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '收起全局预览' }));
  fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  expect(screen.getByRole('button', { name: '收起全局预览' })).toBeVisible();
  mounted.rerender(viewport(true, false));
  expect(screen.getByRole('toolbar', { name: '图形缩放与导航' })).toBeVisible();
  expect(screen.queryByRole('button', { name: '收起全局预览' })).not.toBeInTheDocument();
});

test('a touch at the top can scroll the page outwards or pan into the plot', () => {
  vi.stubGlobal('ontouchstart', null);
  render(<ZoomableChartViewport world={{ width: 1000, height: 2000 }} insets={{ left: 0, top: 0 }}
    initialScale={1} showNavigation={false} touchPan>
    {({ visible }) => <output data-testid="viewport-layout">{JSON.stringify({ visible })}</output>}
  </ZoomableChartViewport>);
  const swipe = y => {
    const start = { identifier: 1, clientX: 140, clientY: 200 };
    const end = { ...start, clientY: y };
    fireEvent.touchStart(host(), { touches: [start], changedTouches: [start] });
    const released = fireEvent.touchMove(host(), { touches: [end], changedTouches: [end] });
    fireEvent.touchEnd(host(), { touches: [], changedTouches: [end] });
    return released;
  };
  expect(swipe(260)).toBe(true);
  expect(snapshot().visible.y).toBe(0);
  expect(swipe(140)).toBe(false);
  expect(snapshot().visible.y).toBeGreaterThan(0);
});

test('readable initialization survives mounting and resets while full-fit remains available', () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })));
  const view = key => <ZoomableChartViewport world={{ width: 128, height: 20928 }} insets={{ left: 210, top: 45 }} resetKey={key}
    initialScale={1} initialNavigationOpen={false}>
    {({ plot, camera, visible }) => <output data-testid="viewport-layout">{JSON.stringify({ plot, camera, visible })}</output>}
  </ZoomableChartViewport>;
  const mounted = render(view('first'));
  expect(snapshot().camera.k).toBe(1);
  expect(snapshot().visible.y).toBe(0);
  expect(snapshot().visible.x).toBe(0);
  expect(snapshot().visible.height).toBeLessThan(600);
  expect(fireEvent.keyDown(host(), { key: 'ArrowUp' })).toBe(true);
  expect(fireEvent.keyDown(host(), { key: 'ArrowDown' })).toBe(false);
  expect(snapshot().visible.y).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: '适应视口' }));
  expect(snapshot().camera.k).toBeLessThan(.1);
  expect(fireEvent.keyDown(host(), { key: 'ArrowDown' })).toBe(true);
  mounted.rerender(view('second'));
  expect(snapshot().camera.k).toBe(1);
});
