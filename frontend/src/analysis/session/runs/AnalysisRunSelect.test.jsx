import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import AnalysisRunSelect from './AnalysisRunSelect';
import { getSelectableRuns, selectAnalysisRun } from './analysisRunSelection';

const runs = [
  { key: 'transition', name: '过渡记录', selectorVisible: false, versionStatus: 'historical' },
  { key: 'old', name: 'AD/NC 群落分析', selectorVisible: true, versionStatus: 'historical' },
  { key: 'new', name: 'AD/NC 群落分析', selectorVisible: true, isDefault: true, versionStatus: 'current' },
];

test('explicit result, configured default and unknown result use separate selection rules', () => {
  expect(selectAnalysisRun(runs, '')?.key).toBe('new');
  expect(selectAnalysisRun(runs, 'unknown')?.key).toBe('new');
  expect(selectAnalysisRun(runs, 'old')?.key).toBe('old');
  expect(selectAnalysisRun(runs, 'transition')?.key).toBe('transition');
  expect(selectAnalysisRun([], '')).toBeNull();
  expect(selectAnalysisRun([{ key: 'future' }], '')?.key).toBe('future');
  expect(selectAnalysisRun([{ key: 'hidden', selectorVisible: false }], '')).toBeNull();
  expect(getSelectableRuns(runs).map(run => run.key)).toEqual(['old', 'new']);
});

test.each([
  ['new', 'AD/NC 群落分析（当前）'],
  ['transition', '过渡记录（历史）'],
])('selector contains only two choices while %s is displayed', async (value, activeLabel) => {
  const changed = vi.fn();
  render(<AnalysisRunSelect runs={runs} value={value} onChange={changed} />);
  const trigger = screen.getByRole('combobox', { name: '选择分析版本' });
  expect(trigger).toHaveTextContent(activeLabel);
  fireEvent.click(trigger);
  const options = await screen.findAllByRole('option');
  expect(options.map(option => option.textContent.replace('✓', ''))).toEqual(['AD/NC 群落分析（历史）', 'AD/NC 群落分析（当前）']);
  const old = screen.getByRole('option', { name: 'AD/NC 群落分析（历史）', exact: true });
  fireEvent.pointerDown(old, { pointerType: 'mouse', button: 0 });
  fireEvent.click(old);
  expect(changed).toHaveBeenCalledWith('old');
});
