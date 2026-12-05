import { describe, expect, it } from 'vitest';
import { CORRELATION_RANK_HEADER_HEIGHT, correlationRankingHeaderOption, correlationRankingHeight, correlationRankingOption } from './jointCorrelationRanking';

const rows = [
  { key: 'p1', rank: 19, speciesName: 'Species one', koId: 'K00001', label: 'Species one × K00001',
    ad: .4, nc: -.4, groupDifference: .8, coDetected: 15 },
  { key: 'p2', rank: 20, speciesName: '<Species two>', koId: 'K00002', label: '<Species two> × K00002',
    ad: -.3, nc: .1, groupDifference: -.4, coDetected: 16 },
  { key: 'p3', rank: 21, speciesName: 'Species three', koId: 'K00003', label: 'Species three × K00003',
    ad: .1, nc: .1, groupDifference: 0, coDetected: 22 },
];
const appearance = { background: '#ffffff', colors: ['#003399', '#990000'], selectedKey: 'p2' };
const groups = { AD: 24, NC: 34 };
const api = width => ({ getWidth: () => width, coord: ([x, row]) => [x, 70 + row * 52] });

describe('AD / NC correlation difference ranking', () => {
  it('draws signed differences from zero on a fixed scale without reordering the pairs', () => {
    const option = correlationRankingOption(rows, groups, appearance);
    const [series] = option.series;
    expect(option.xAxis).toMatchObject({ min: -2, max: 2 });
    expect(series.data.map(item => item.value)).toEqual([[0, .8], [1, -.4], [2, 0]]);
    const marks = rows.map((_, dataIndex) => series.renderItem({ dataIndex }, api(920)).children
      .find(item => item.type === 'circle'));
    expect(marks.map(mark => mark.style.fill)).toEqual([...appearance.colors].reverse().concat('#8391a1'));
    const [positive, negative, zero] = marks.map(mark => mark.shape.cx);
    expect(positive - zero).toBeCloseTo((zero - negative) * 2);
    expect(positive).toBeGreaterThan(zero);
    expect(negative).toBeLessThan(zero);
    expect(correlationRankingHeight(200) - correlationRankingHeight(10)).toBe(190 * 52);
  });

  it('preserves both group coefficients, KO and detection when compact', () => {
    const option = correlationRankingOption(rows, groups, appearance);
    const [series, header] = option.series;
    const result = series.renderItem({ dataIndex: 1 }, api(284));
    expect(result.children.filter(item => item.type === 'text').map(item => item.style.text)).toEqual([
      '#20 · <Species two>', 'K00002', 'AD -0.300', 'NC 0.100', 'Δρ -0.400', '检出 16',
    ]);
    expect(header.renderItem({}, api(284)).children.filter(item => item.type === 'text').map(item => item.style.text))
      .toEqual(['Δρ（AD − NC）', '-2', '-1', '0', '+1', '+2']);
    expect(option.tooltip.formatter({ dataIndex: 1 })).toContain('&lt;Species two&gt;');
    expect(option.tooltip.formatter({ dataIndex: 1 })).toContain('AD ρ -0.300（n=24）<br>NC ρ 0.100（n=34）');
    expect(option.tooltip.formatter({ dataIndex: 1 })).toContain('共同检出 16 个样本');
  });

  it('shares the aligned header between the live chart and the export', () => {
    const liveBody = correlationRankingOption(rows, groups, { ...appearance, showHeader: false });
    const exportChart = correlationRankingOption(rows, groups, appearance);
    const [liveHeader] = correlationRankingHeaderOption(appearance.background).series;
    expect(liveBody.grid.top).toBe(0);
    expect(liveBody.series).toHaveLength(1);
    expect(exportChart.grid.top).toBe(CORRELATION_RANK_HEADER_HEIGHT);
    for (const width of [920, 284]) {
      expect(liveHeader.renderItem({}, api(width))).toEqual(exportChart.series[1].renderItem({}, api(width)));
    }
  });
});
