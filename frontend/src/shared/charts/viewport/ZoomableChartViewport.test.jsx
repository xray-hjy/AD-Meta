import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import ZoomableChartViewport from './ZoomableChartViewport';

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', vi.fn(query => ({ matches: query === '(prefers-reduced-motion: reduce)', addEventListener() {}, removeEventListener() {} })));
});
afterEach(() => vi.unstubAllGlobals());

const snapshot = () => JSON.parse(screen.getByTestId('viewport-layout').textContent);
const host = () => document.querySelector('.zoomable-chart__viewport');
function resizeViewport(width, height = 650) {
  Object.defineProperties(host(), { clientWidth: { configurable: true, value: width }, clientHeight: { configurable: true, value: height } });
  act(() => window.dispatchEvent(new Event('resize')));
}

function renderViewport(options = {}) {
  return render(<ZoomableChartViewport world={{ width: 2000, height: 1000 }} insets={{ left: 95, top: 42 }}
    extraRight={56} extraBottom={84} navigationDockBottom={12} viewportHeight={650} {...options}>
    {({ plot, camera, visible }) => <output data-testid="viewport-layout">{JSON.stringify({ plot, camera, visible })}</output>}
  </ZoomableChartViewport>);
}

test.each([[1280, 'x'], [390, 'y'], [850, 'both']])('floating preview keeps the plot and range at %ipx on the %s axis', (width, axis) => {
  renderViewport({ navigationAxis: axis, navigationUnit: 50 });
  resizeViewport(width);
  expect(host()).toHaveAttribute('data-navigation-placement', 'overlay');
  const fitted = snapshot();
  expect(fitted.plot).toMatchObject({ width: width - 95 - 72, height: 650 - 42 - 179 });
  expect(host().style.height).toBe('650px');
  const show = () => fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  show();
  expect(snapshot()).toEqual(fitted);
  fireEvent.keyDown(host(), { key: '+' });
  const zoomed = snapshot();
  const next = screen.getByRole('button', { name: axis === 'y' ? '向下平移' : '向右平移' });
  fireEvent.click(next);
  const shifted = snapshot();
  const key = axis === 'y' ? 'y' : 'x';
  expect(shifted.visible[key]).toBeGreaterThan(zoomed.visible[key]);
  if (axis !== 'both') expect(shifted.visible[key]).toBeCloseTo(zoomed.visible[key] + 50);
  expect(shifted.camera.k).toBeCloseTo(zoomed.camera.k);
  fireEvent.keyDown(next, { key: 'Escape' });
  expect(screen.getByRole('button', { name: '展开全局预览' })).toHaveFocus();
  expect(snapshot()).toEqual(shifted);
  show();
  expect(snapshot()).toEqual(shifted);
  fireEvent.click(screen.getByRole('button', { name: '显示全部区间' }));
  expect(snapshot()).toEqual(fitted);
});

test('the plot leaves wheel gestures to the browser even after a click', () => {
  renderViewport();
  resizeViewport(1280);
  const wheel = () => fireEvent.wheel(host(), { deltaY: -120, clientX: 400, clientY: 180 });
  const start = snapshot().camera.k;
  expect(wheel()).toBe(true);
  fireEvent.click(host(), { clientX: 400, clientY: 180 });
  expect(screen.queryByRole('button', { name: '收起全局预览' })).not.toBeInTheDocument();
  expect(wheel()).toBe(true);
  expect(fireEvent.wheel(host(), { deltaY: -120, altKey: true, clientX: 400, clientY: 180 })).toBe(true);
  expect(snapshot().camera.k).toBe(start);
});

test('a 2D plot stops zooming out once the minimap covers the full world', () => {
  renderViewport();
  resizeViewport(1280);
  const full = snapshot();
  expect(screen.getByRole('button', { name: '缩小图形' })).toBeDisabled();
  fireEvent.keyDown(host(), { key: '-' });
  expect(snapshot()).toEqual(full);
  fireEvent.keyDown(host(), { key: '+' });
  expect(snapshot().camera.k).toBeGreaterThan(full.camera.k);
  fireEvent.keyDown(host(), { key: '-' });
  fireEvent.keyDown(host(), { key: '-' });
  expect(snapshot()).toEqual(full);
  resizeViewport(1600, 940);
  expect(snapshot().camera.k).toBeGreaterThan(full.camera.k);
  expect(snapshot().visible).toEqual(full.visible);
});

test('a pinned window never changes plot size across responsive breakpoints', () => {
  renderViewport();
  fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  expect(screen.getByRole('button', { name: '固定全局预览' })).toHaveAttribute('aria-pressed', 'true');
  for (const width of [1280, 850, 700, 390, 1280]) {
    resizeViewport(width);
    expect(snapshot().plot.width).toBe(width - 95 - 72);
    expect(snapshot().plot.height).toBe(429);
    expect(host()).toHaveAttribute('data-navigation-placement', 'overlay');
  }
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
