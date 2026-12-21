import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import AnalysisScopeToolbar from './AnalysisScopeToolbar';

test('keeps custom sample selection before feature controls in the sidebar workflow', () => {
  const { container } = render(<AnalysisScopeToolbar scope={{ mode: 'subset', groups: [], sampleCodes: ['S1', 'S2'] }}
    topN={20} featureLabel="物种" samples={[{ sampleCode: 'S1', phenotype: 'AD' }, { sampleCode: 'S2', phenotype: 'NC' }]}
    samplesLoading={false} onChange={vi.fn()} chartControls={<div>对象池控件</div>} />);
  const picker = container.querySelector('.projection-subset-picker');
  const features = container.querySelector('.projection-controls__chart');
  expect(picker.compareDocumentPosition(features) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByRole('button', { name: '应用范围' })).toBeDisabled();
  expect(screen.getByText(/当前范围为自定义子集/)).toBeVisible();
});

test('single sample autocomplete searches beyond the first 20 and commits only a confirmed sample code', async () => {
  const change = vi.fn();
  render(<AnalysisScopeToolbar scope={{ mode: 'cohort', groups: [], sampleCodes: [] }} topN={20} featureLabel="物种"
    samples={Array.from({ length: 185 }, (_, i) => ({ sampleCode: `CRR${i}`, phenotype: i % 2 ? 'NC' : 'AD' }))}
    samplesLoading={false} onChange={change} />);
  fireEvent.click(screen.getByRole('button', { name: '单个样本', exact: true }));
  const input = screen.getByRole('combobox', { name: '选择样本', exact: true });
  act(() => input.focus());
  fireEvent.input(input, { inputType: 'insertText', target: { value: 'CRR184' } });
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('option', { name: /CRR184/ }));
  expect(change).toHaveBeenCalledWith({ mode: 'sample', groups: [], sampleCodes: ['CRR184'] }, 20, {});
});

test('keeps the applied subset when opening single sample mode and restores focus on cancel', () => {
  const onChange = vi.fn();
  render(<AnalysisScopeToolbar scope={{ mode: 'subset', groups: [], sampleCodes: ['A', 'B'] }}
    topN={20} samples={[{ sampleCode: 'A', phenotype: 'AD' }, { sampleCode: 'B', phenotype: 'NC' }]} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: '单个样本' }));
  expect(screen.getByText(/范围未应用.*自定义子集（2 个样本）/)).toBeVisible();
  expect(screen.getByRole('combobox', { name: '选择样本' })).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: '取消范围修改' }));
  expect(screen.getByRole('button', { name: '自定义子集' })).toHaveFocus();
  expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(2);
  expect(onChange).not.toHaveBeenCalled();
});

test('prevents one-sample subsets and keeps drafts during an unrelated URL update or empty search', () => {
  const onChange = vi.fn();
  const props = { samples: ['A', 'B', 'C'].map(sampleCode => ({ sampleCode, phenotype: 'AD' })), onChange };
  const cohort = () => ({ mode: 'cohort', groups: [], sampleCodes: [] });
  const view = render(<AnalysisScopeToolbar {...props} scope={cohort()} topN={20} />);
  fireEvent.click(screen.getByRole('button', { name: '自定义子集' }));
  fireEvent.click(screen.getAllByRole('checkbox')[0]);
  expect(screen.getByRole('button', { name: '应用范围' })).toBeDisabled();
  view.rerender(<AnalysisScopeToolbar {...props} scope={cohort()} topN={30} />);
  fireEvent.click(screen.getByRole('button', { name: '只看已选' }));
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'missing' } });
  fireEvent.click(screen.getByRole('button', { name: '显示全部样本' }));
  expect(screen.getByRole('searchbox')).toHaveFocus();
  expect(screen.getAllByRole('checkbox')[0]).toBeChecked();
  fireEvent.click(screen.getAllByRole('checkbox')[1]);
  fireEvent.click(screen.getByRole('button', { name: '应用范围' }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ mode: 'subset', groups: [], sampleCodes: ['A', 'B'] }, 30, {});
});
