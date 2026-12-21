import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import JointSlopeRowsViewport from './JointSlopeRowsViewport';

it('preserves the visible ranks when a boundary clamps the next or previous window', () => {
  const span = 100;
  const rowHeight = 52;
  const headerHeight = 44;
  const clientHeight = 480;
  const scrollHeight = headerHeight + span * rowHeight + 4;
  function Ranking() {
    const [offset, setOffset] = useState(0);
    return <JointSlopeRowsViewport data={{ offset, span, estimableCount: 140 }} busy={false}
      onViewportChange={setOffset} headerHeight={headerHeight} rowHeight={rowHeight}>
      <span>起始名次 {offset + 1}</span>
    </JointSlopeRowsViewport>;
  }
  render(<Ranking />);
  const viewport = screen.getByRole('region', { name: '按名次浏览配对差值' });
  Object.defineProperties(viewport, { clientHeight: { value: clientHeight }, scrollHeight: { value: scrollHeight } });

  viewport.scrollTop = scrollHeight - clientHeight;
  expect(fireEvent.keyDown(viewport, { key: 'PageDown' })).toBe(true);
  expect(fireEvent.wheel(viewport, { deltaY: 60 })).toBe(true);
  expect(screen.getByText('起始名次 1')).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', { name: /自动切换排名区间/ }));
  expect(fireEvent.wheel(viewport, { deltaY: 60, ctrlKey: true })).toBe(true);
  expect(fireEvent.wheel(viewport, { deltaY: 60 })).toBe(false);
  expect(screen.getByText('起始名次 41')).toBeVisible();
  expect(viewport.scrollTop).toBe(scrollHeight - clientHeight - 40 * rowHeight);

  viewport.scrollTop = scrollHeight - clientHeight;
  expect(fireEvent.wheel(viewport, { deltaY: 60 })).toBe(true);
  viewport.scrollTop = 0;
  fireEvent.wheel(viewport, { deltaY: -60 });
  expect(screen.getByText('起始名次 1')).toBeVisible();
  expect(viewport.scrollTop).toBe(40 * rowHeight);
  viewport.scrollTop = 0;
  expect(fireEvent.wheel(viewport, { deltaY: -60 })).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '下一段' }));
  expect(screen.getByText('起始名次 41')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '上一段' }));
  expect(screen.getByText('起始名次 1')).toBeVisible();
});

it('does not trap wheel or keyboard input while a new rank window is pending', () => {
  let requests = 0;
  render(<JointSlopeRowsViewport data={{ offset: 0, span: 100, estimableCount: 200 }} busy={false}
    onViewportChange={() => { requests++; }} headerHeight={44} rowHeight={52}>
    <span>排名</span>
  </JointSlopeRowsViewport>);
  const viewport = screen.getByRole('region');
  Object.defineProperties(viewport, { clientHeight: { value: 480 }, scrollHeight: { value: 5244 } });
  viewport.scrollTop = 5244 - 480;
  fireEvent.click(screen.getByRole('checkbox', { name: /自动切换排名区间/ }));
  expect(fireEvent.keyDown(viewport, { key: 'PageDown' })).toBe(false);
  expect(fireEvent.wheel(viewport, { deltaY: 80 })).toBe(true);
  expect(fireEvent.keyDown(viewport, { key: 'PageDown' })).toBe(true);
  expect(requests).toBe(1);
});
