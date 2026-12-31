import { fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import BarComparisonView from './BarComparisonView';

vi.mock('./ZoomableGroupedBarChart', () => ({
  default: ({ model, renderReadout, onSelect, selectedId }) => <>
    {renderReadout(model)}
    <button onClick={() => onSelect(model.items[0].id)}>选择条形</button>
    <output>{selectedId}</output>
  </>,
}));

const series = [{ key: 'AD', label: 'AD' }, { key: 'NC', label: 'NC' }];
const items = [
  { id: 'K02004', label: 'K02004', values: { AD: 0, NC: 0.125 } },
  { id: 'K00001', label: 'K00001', values: { AD: null, NC: -0.15 } },
];
const model = { items, series, featureLabel: 'KO' };

test('contribution table applies the percentage scale once and avoids duplicate KO names', () => {
  render(<BarComparisonView model={{ ...model, formatValue: value => value * 100 + '%' }}
    barStyleConfig={{ key: 'function-ko-contribution', scale: 100, suffix: '%' }} />);
  expect(screen.getByText('12.5%')).toBeVisible();
  expect(screen.getByText('0%')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '数据表' }));
  expect(screen.getAllByRole('columnheader')).toHaveLength(3);
  expect(screen.getByRole('columnheader', { name: 'NC（%）' })).toBeVisible();
  expect(screen.getByRole('cell', { name: '12.5' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'K00001' }));
  expect(screen.getByRole('status')).toHaveTextContent('K00001');
});

test('signed effects show only the enriched group and preserve the sign', () => {
  render(<BarComparisonView model={{ ...model, items: [items[1]], overlapSeries: true }}
    barStyleConfig={{ key: 'function-ko-effect' }} />);
  const focus = within(screen.getByRole('group', { name: '当前KO' }));
  expect(focus.queryByText('AD')).toBeNull();
  expect(focus.getByText('NC')).toBeVisible();
  expect(focus.getByText('-0.15')).toBeVisible();
});

test('stepping through MAGs updates the readout without opening a detail drawer', () => {
  const select = vi.fn();
  render(<BarComparisonView model={{ ...model, featureLabel: 'MAG', items: items.map((item, i) => ({
    ...item, id: 'MAG' + i, label: 'MAG' + i,
  })) }} barStyleConfig={{ key: 'mag-abundance' }} onSelect={select} actionLabel="查看研究证据" />);
  fireEvent.click(screen.getByRole('button', { name: '下一个MAG' }));
  expect(select).not.toHaveBeenCalled();
  expect(screen.getByText('—')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '查看研究证据' }));
  expect(select).toHaveBeenCalledWith('MAG1');
  fireEvent.click(screen.getByRole('button', { name: '选择条形' }));
  expect(select).toHaveBeenLastCalledWith('MAG0');
});
