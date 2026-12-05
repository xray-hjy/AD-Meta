import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import ChartZoomControls from './ChartZoomControls';

const props = () => ({ scale: .05, minScale: .02, maxScale: 8, fitMode: 'fit', onFit: vi.fn(), onWidth: vi.fn(), onZoom: vi.fn(), onSlide: vi.fn() });
beforeEach(() => vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

test('slider uses proportional magnification across the full range and accepts keyboard input', () => {
  const controls = props();
  render(<ChartZoomControls {...controls} />);
  const slider = screen.getByRole('slider', { name: '缩放滑动条' });
  expect(slider).toHaveAttribute('aria-valuetext', '5%');
  fireEvent.keyDown(slider, { key: 'ArrowRight' });
  const [next] = controls.onSlide.mock.lastCall;
  expect(next).toBeGreaterThan(.05);
  expect(next).toBeLessThan(.051);
  fireEvent.keyDown(slider, { key: 'End' });
  expect(controls.onSlide.mock.lastCall[0]).toBeCloseTo(8);
  fireEvent.keyDown(slider, { key: 'Home' });
  expect(controls.onSlide.mock.lastCall[0]).toBeCloseTo(.02);
});

test('precise percentage edits commit on blur, while Escape and invalid edits preserve the camera', () => {
  const controls = props();
  render(<ChartZoomControls {...controls} />);
  const input = screen.getByLabelText('图形缩放比例');
  act(() => input.focus());
  fireEvent.change(input, { target: { value: '41.6' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(controls.onZoom.mock.lastCall[0]).toBeCloseTo(.416);
  controls.onZoom.mockClear();
  act(() => input.focus());
  fireEvent.change(input, { target: { value: '200' } });
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(controls.onZoom).not.toHaveBeenCalled();
  act(() => input.focus());
  fireEvent.change(input, { target: { value: 'abc' } });
  fireEvent.blur(input);
  expect(controls.onZoom).not.toHaveBeenCalled();
  expect(input).toHaveValue('5');
});

test('fit choices and small zoom steps have separate actions and boundary states', () => {
  const controls = { ...props(), scale: .02 };
  render(<ChartZoomControls {...controls} />);
  expect(screen.getByRole('button', { name: '适应视口' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: '缩小图形' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '适应宽度' }));
  expect(controls.onWidth).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: '原始大小' }));
  expect(controls.onZoom).toHaveBeenLastCalledWith(1);
  fireEvent.click(screen.getByRole('button', { name: '放大图形' }));
  expect(controls.onZoom.mock.lastCall[0]).toBeCloseTo(.023);
});

test('vertical presets and tiny percentages use the shared controls without moving on focus and blur', () => {
  const controls = { ...props(), scale: .0000018845, minScale: .000001, showNative: false };
  render(<ChartZoomControls {...controls} widthPreset={{ label: '行距', ariaLabel: '适应行间距', icon: 'height' }}
    formatPercent={scale => (scale * 100).toFixed(6)} />);
  fireEvent.click(screen.getByRole('button', { name: '适应行间距' }));
  expect(controls.onWidth).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: '原始大小' })).not.toBeInTheDocument();
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '0.000188%');
  const input = screen.getByLabelText('图形缩放比例');
  act(() => input.focus());
  act(() => input.blur());
  expect(input).toHaveValue('0.000188');
  expect(controls.onZoom).not.toHaveBeenCalled();
});

test('a bounded rank chart can label its largest window and keep percentage zoom', () => {
  const controls = { ...props(), scale: 1 / 3, minScale: 1 / 3, maxScale: 10 };
  render(<ChartZoomControls {...controls} fitPreset={{ label: '30 对', ariaLabel: '显示 30 对', icon: 'height' }} />);
  const fit = screen.getByRole('button', { name: '显示 30 对' });
  expect(fit).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(fit);
  expect(controls.onFit).toHaveBeenCalledOnce();
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '33.3%');
  expect(screen.getByRole('button', { name: '缩小图形' })).toBeDisabled();
  expect(screen.getByLabelText('图形缩放比例')).toHaveValue('33.3');
});
