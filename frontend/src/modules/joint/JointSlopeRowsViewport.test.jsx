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
  const viewport = screen.getByRole('region', { name: '按名次连续浏览配对差值' });
  Object.defineProperties(viewport, { clientHeight: { value: clientHeight }, scrollHeight: { value: scrollHeight } });

  viewport.scrollTop = scrollHeight - clientHeight;
  fireEvent.wheel(viewport, { deltaY: 60 });
  expect(screen.getByText('起始名次 41')).toBeVisible();
  expect(viewport.scrollTop).toBe(scrollHeight - clientHeight - 40 * rowHeight);

  viewport.scrollTop = 0;
  fireEvent.wheel(viewport, { deltaY: -60 });
  expect(screen.getByText('起始名次 1')).toBeVisible();
  expect(viewport.scrollTop).toBe(40 * rowHeight);
});
