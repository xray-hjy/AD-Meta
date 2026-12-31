import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import ChartNavigationDock from './ChartNavigationDock';

let frames;
beforeEach(() => {
  frames = new Map();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', vi.fn(callback => { frames.set(++id, callback); return id; }));
  vi.stubGlobal('cancelAnimationFrame', vi.fn(key => frames.delete(key)));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('PointerEvent', class extends MouseEvent {
    constructor(type, init) {
      super(type, init);
      this.pointerType = init.pointerType;
    }
  });
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const props = () => ({ world: { width: 1000, height: 1000 }, visible: { x: 100, y: 200, width: 400, height: 300 },
  viewport: { width: 400, height: 300 }, canPan: { left: true, right: true, up: true, down: true },
  panMode: true, onPan: vi.fn(), onNavigate: vi.fn(), onTogglePan: vi.fn() });

test('builds the preview only on demand and reuses it when panning', () => {
  const input = props();
  const create = vi.fn(() => 'data:image/png;base64,test');
  const mounted = render(<ChartNavigationDock {...input} preview={create} />);
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  expect(create).toHaveBeenCalledTimes(1);
  mounted.rerender(<ChartNavigationDock {...input} preview={create} visible={{ ...input.visible, x: 230 }} />);
  fireEvent.click(screen.getByRole('button', { name: '收起全局预览' }));
  expect(document.querySelector('.chart-minimap image')).toHaveAttribute('href', 'data:image/png;base64,test');
  fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  expect(create).toHaveBeenCalledTimes(1);
});

test('collapse keeps the current viewport and drag mode, hides controls, and restores focus', () => {
  const input = props();
  const parentKey = vi.fn();
  render(<div onKeyDown={parentKey}><ChartNavigationDock {...input} /></div>);
  fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  const view = screen.getByTestId('minimap-view');
  const rectangle = ['x', 'y', 'width', 'height'].map(key => view.getAttribute(key));
  fireEvent.click(screen.getByRole('button', { name: '收起全局预览' }));
  const orb = screen.getByRole('button', { name: '展开全局预览' });
  expect(orb).toHaveFocus();
  expect(screen.queryByRole('button', { name: '图内拖动模式' })).not.toBeInTheDocument();
  expect(input.onNavigate).not.toHaveBeenCalled();
  expect(input.onPan).not.toHaveBeenCalled();
  expect(input.onTogglePan).not.toHaveBeenCalled();
  fireEvent.click(orb);
  expect(screen.getByRole('button', { name: '收起全局预览' })).toHaveFocus();
  expect(screen.getByRole('button', { name: '图内拖动模式' })).toHaveAttribute('aria-pressed', 'true');
  expect(['x', 'y', 'width', 'height'].map(key => view.getAttribute(key))).toEqual(rectangle);
  fireEvent.keyDown(screen.getByRole('button', { name: '收起全局预览' }), { key: 'Escape' });
  expect(screen.getByRole('button', { name: '展开全局预览' })).toHaveFocus();
  expect(parentKey).not.toHaveBeenCalled();
});

test('mouse hover opens without stealing focus and ignores incidental passes or touch', () => {
  vi.useFakeTimers();
  render(<><input aria-label="搜索" /><ChartNavigationDock {...props()} /></>);
  const field = screen.getByRole('textbox');
  field.focus();
  const orb = screen.getByRole('button', { name: '展开全局预览' });
  const wait = ms => act(() => vi.advanceTimersByTime(ms));
  fireEvent.pointerOver(orb, { pointerType: 'touch' });
  wait(300);
  expect(orb).toHaveAttribute('aria-expanded', 'false');
  fireEvent.pointerOver(orb, { pointerType: 'mouse' });
  wait(40);
  fireEvent.pointerOut(orb, { pointerType: 'mouse' });
  wait(300);
  expect(orb).toHaveAttribute('aria-expanded', 'false');
  fireEvent.pointerOver(orb, { pointerType: 'mouse' });
  wait(180);
  expect(orb).toHaveAttribute('aria-expanded', 'true');
  expect(field).toHaveFocus();
  fireEvent.pointerOut(orb, { pointerType: 'mouse' });
  wait(150);
  fireEvent.pointerOver(screen.getByRole('button', { name: '固定全局预览' }), { pointerType: 'mouse' });
  wait(300);
  expect(orb).toHaveAttribute('aria-expanded', 'true');
  fireEvent.pointerOut(screen.getByRole('button', { name: '固定全局预览' }), { pointerType: 'mouse' });
  wait(300);
  expect(orb).toHaveAttribute('aria-expanded', 'false');
  expect(field).toHaveFocus();
});

test('temporary previews dismiss on outside press, clicking the trigger pins immediately', () => {
  vi.useFakeTimers();
  const { unmount } = render(<ChartNavigationDock {...props()} />);
  const orb = screen.getByRole('button', { name: '展开全局预览' });
  fireEvent.pointerOver(orb, { pointerType: 'mouse' });
  act(() => vi.advanceTimersByTime(200));
  expect(orb).toHaveAttribute('aria-expanded', 'true');
  fireEvent.pointerDown(document.body);
  expect(orb).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(orb);
  const pin = screen.getByRole('button', { name: '固定全局预览' });
  expect(pin).toHaveAttribute('aria-pressed', 'true');
  fireEvent.pointerDown(document.body);
  expect(pin).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: '收起全局预览' }));
  expect(document.querySelector('.chart-navigation-dock')).toHaveAttribute('data-open', 'false');
  unmount();
  expect(frames.size).toBe(0);
});

test('the overview accepts ordinary wheel input and leaves browser zoom alone', () => {
  const zoom = { minScale: .1, maxScale: 5, scale: 1, onSlide: vi.fn() };
  render(<ChartNavigationDock {...props()} zoom={zoom} />);
  fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  const map = document.querySelector('.chart-minimap svg');
  expect(fireEvent.wheel(map, { deltaY: -100 })).toBe(false);
  expect(zoom.onSlide.mock.calls[0][0]).toBeGreaterThan(1);
  expect(fireEvent.wheel(map, { deltaY: 100, ctrlKey: true })).toBe(true);
  expect(zoom.onSlide).toHaveBeenCalledTimes(1);
});

test('leaving the chart page cancels an outstanding open request', () => {
  vi.useFakeTimers();
  const onOpenChange = vi.fn();
  const { unmount } = render(<ChartNavigationDock {...props()} open={false} onOpenChange={onOpenChange} />);
  fireEvent.pointerOver(screen.getByRole('button', { name: '展开全局预览' }), { pointerType: 'mouse' });
  unmount();
  act(() => vi.advanceTimersByTime(500));
  expect(onOpenChange).not.toHaveBeenCalled();
});

test('a full-view preview can focus the clicked location before its viewport supports dragging', () => {
  const input = props();
  const onLocate = vi.fn();
  render(<ChartNavigationDock {...input} stretch onLocate={onLocate}
    visible={{ x: 0, y: 0, ...input.world }} />);
  fireEvent.click(screen.getByRole('button', { name: '展开全局预览' }));
  const preview = screen.getByRole('img', { name: '完整图形；主题色框表示当前视野' });
  expect(Number(screen.getByTestId('minimap-view').getAttribute('fill-opacity'))).toBeLessThan(0.5);
  preview.getBoundingClientRect = () => ({ left: 0, top: 0, width: 174, height: 116 });
  fireEvent.pointerDown(preview, { button: 0, clientX: 87, clientY: 87 });
  expect(onLocate).toHaveBeenCalledWith(expect.closeTo(500), expect.closeTo(750));
  expect(input.onNavigate).not.toHaveBeenCalled();
});
