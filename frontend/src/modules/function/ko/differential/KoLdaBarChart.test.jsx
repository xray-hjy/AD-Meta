import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';

vi.mock('../../../../shared/charts/bars/ZoomableGroupedBarChart', async () => {
  const { buildGroupedBarOption } = await import('../../../../shared/charts/bars/GroupedBarChart');
  return { default: ({ model, barStyleConfig }) => {
    const option = buildGroupedBarOption(model);
    const tooltip = option.tooltip.formatter({ dataIndex: 0, seriesIndex: 0 });
    return (
      <div>
        <div data-testid="ko-lda-tooltip">{tooltip}</div>
        <div data-testid="ko-lda-chart">
          {JSON.stringify({ ...option, barStyleConfig })}
        </div>
      </div>
    );
  },
}; });

import KoLdaBarChart from './KoLdaBarChart';

const differentialData = {
  featureLabel: 'KO',
  method: 'Mann-Whitney U with Benjamini-Hochberg FDR',
  filter: {
    qValueMax: 0.05,
    pValueMax: 0.05,
    topN: 30,
    selectionMode: 'balanced_significant_by_group',
    perGroupTopN: 15,
  },
  summary: {
    significantCount: 230,
    adEnrichedCount: 7,
    ncEnrichedCount: 223,
    displayedCount: 22,
    adDisplayedCount: 7,
    ncDisplayedCount: 15,
  },
  items: [
    {
      koId: 'K00001',
      koName: 'K00001',
      enrichedGroup: 'AD',
      effectSize: 0.85,
      pValue: 0.001,
      qValue: 0.01,
      log2FC: 2.1,
      meanAD: 120,
      meanNC: 20,
    },
    {
      koId: 'K00002',
      koName: 'K00002',
      enrichedGroup: 'NC',
      effectSize: -0.7,
      pValue: 0.02,
      qValue: 0.04,
      log2FC: -1.4,
      meanAD: 12,
      meanNC: 55,
    },
  ],
};

test('renders KO FDR-adjusted balanced summary and chart payload', () => {
  render(<KoLdaBarChart data={differentialData} />);

  expect(document.body.textContent).toContain('Q < 0.05');
  expect(document.body.textContent).toContain('显著 KO: 230');
  expect(document.body.textContent).toContain('AD 富集: 7');
  expect(document.body.textContent).toContain('NC 富集: 223');
  expect(document.body.textContent).toContain('展示 AD Top 7 + NC Top 15');
  expect(document.body.textContent).not.toContain('LEfSe 风格 LDA');

  const chart = screen.getByTestId('ko-lda-chart');
  expect(chart.textContent).toContain('K00001');
  expect(chart.textContent).toContain('K00002');
  expect(chart.textContent).toContain('AD 富集');
  expect(chart.textContent).toContain('NC 富集');
});

test('builds a diverging horizontal effect-size chart with AD positive and NC negative', () => {
  render(<KoLdaBarChart data={differentialData} />);

  const option = JSON.parse(screen.getByTestId('ko-lda-chart').textContent);

  expect(option.xAxis[0].type).toBe('value');
  expect(option.xAxis[0].name).toBe('NC 富集 ← rank-biserial effect → AD 富集');
  expect(option.xAxis[0].min).toBe(-option.xAxis[0].max);
  expect(option.yAxis[0].type).toBe('category');
  expect(option.series[0].type).toBe('bar');
  expect(option.series[0].data[0].value).toBe(0.85);
  expect(option.series[0].data[0].effectSize).toBe(0.85);
  expect(option.series[0].data[0].itemStyle.color).toBe('#e74c3c');
  expect(option.series[0].data[1]).toBeNull();
  expect(option.series[1].data[1].value).toBe(-0.7);
  expect(option.series[1].data[1].effectSize).toBe(-0.7);
  expect(option.series[1].data[1].itemStyle.color).toBe('#2ecc71');
  expect(option.series[1].barGap).toBe('-100%');
  expect(option.barStyleConfig.allowLine).toBe(false);
  expect(screen.getByTestId('ko-lda-tooltip').textContent).toContain('rank-biserial 效应量: 0.8500');
  expect(screen.getByTestId('ko-lda-tooltip').textContent).toContain('q 值: 0.0100');
});

test('falls back to item counts when summary is missing', () => {
  const legacyPayload = { ...differentialData };
  delete legacyPayload.summary;
  render(<KoLdaBarChart data={legacyPayload} />);

  expect(document.body.textContent).toContain('显著 KO: 2');
  expect(document.body.textContent).toContain('AD 富集: 1');
  expect(document.body.textContent).toContain('NC 富集: 1');
  expect(document.body.textContent).toContain('展示 AD Top 1 + NC Top 1');
});

test('reports an empty explicit selection separately from the full FDR results', () => {
  render(<KoLdaBarChart researchObjects={{ mode: 'explicit', requestedCount: 2, selectedCount: 0 }}
    data={{ ...differentialData, items: [], summary: {
      ...differentialData.summary, displayedCount: 0, adDisplayedCount: 0, ncDisplayedCount: 0,
    } }} />);

  expect(screen.getByText('当前自选 KO 中没有符合差异图条件的对象')).toBeVisible();
  expect(document.body.textContent).toContain('全范围显著 KO: 230');
  expect(document.body.textContent).toContain('自选 2 个 KO · 展示 AD 0 个 / NC 0 个');
  expect(screen.queryByText(/展示 AD Top/)).toBeNull();
});
