import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { ColorVisionProvider } from '../../accessibility/ColorVisionContext';
import EChartBase, { chartRowsFromOption } from './EChartBase';

vi.mock('echarts-for-react/lib/core', () => ({
  default: ({ option, style }) => (
    <div
      data-testid="echart"
      data-decal-enabled={String(option?.aria?.decal?.show)}
      style={style}
    />
  ),
}));

describe('chartRowsFromOption', () => {
  test('builds accessible rows from categories, hierarchy, and links', () => {
    const rows = chartRowsFromOption({
      xAxis: { data: ['A', 'B'] },
      series: [
        { name: '丰度', data: [1, 2] },
        { name: '层级', data: [{ name: '门', value: 3, children: [{ name: '属', value: 2 }] }] },
        { name: '流向', nodes: [], links: [{ source: '门', target: '属', value: 2 }] },
      ],
    });

    expect(rows).toContainEqual({ series: '丰度', item: 'A', value: '1' });
    expect(rows).toContainEqual({ series: '层级', item: '门 / 属', value: '2' });
    expect(rows).toContainEqual({ series: '流向', item: '门 → 属', value: '2' });
  });

  test('retains all chart records for pagination and supports an explicit caller limit', () => {
    const option = { series: [{ data: Array.from({ length: 400 }, (_, i) => i) }] };
    expect(chartRowsFromOption(option)).toHaveLength(400);
    expect(chartRowsFromOption(option, 200)).toHaveLength(200);
  });

  test('can hide the data table for charts that do not need it', () => {
    render(<EChartBase option={{ series: [{ data: [1] }] }} showDataTable={false} />);

    expect(screen.queryByText('查看图表数据表')).not.toBeInTheDocument();
    expect(screen.getByTestId('echart')).toBeInTheDocument();
  });

  test('keeps percentage-sized charts from collapsing inside the accessibility wrapper', () => {
    const { container } = render(
      <EChartBase
        option={{ series: [{ data: [1] }] }}
        style={{ width: '100%', height: '100%' }}
      />
    );

    expect(screen.getByRole('img')).toHaveStyle({ width: '100%', height: '100%' });
    expect(screen.getByTestId('echart')).toHaveStyle({ width: '100%', height: '100%' });
    expect(container.querySelector('.echart-layout')).toBeInTheDocument();
    expect(container.querySelector('.echart-layout__canvas')).toContainElement(screen.getByTestId('echart'));
  });

  test('opens the table in a dialog while keeping the chart canvas mounted', async () => {
    const { container } = render(
      <EChartBase option={{ series: [{ name: 'AD', data: [1, 2] }] }} />
    );

    fireEvent.click(screen.getByText('查看当前图表数据'));

    const layout = container.querySelector('.echart-layout');
    const canvas = container.querySelector('.echart-layout__canvas');
    const table = screen.getByRole('dialog', { name: '查看当前图表数据' });
    expect(layout.children[0]).toBe(canvas);
    expect(layout.children[1]).toHaveAttribute('aria-haspopup', 'dialog');
    expect(table).toHaveAttribute('open');
    await waitFor(() => {
      expect(table.querySelector('.data-table-viewport')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: '关闭面板' }));
    expect(table).not.toBeInTheDocument();
    expect(layout.children[0]).toBe(canvas);
  });

  test('renders a chart-provided semantic data table instead of flattening render series', async () => {
    render(
      <EChartBase
        option={{ series: [{ name: '椭圆折线', data: [[1, 2], [3, 4]] }] }}
        dataTableModel={{
          ariaLabel: '样本坐标',
          columns: [
            { key: 'sample', label: '样本' },
            { key: 'x', label: 'PC1', format: value => value.toFixed(2) },
          ],
          rows: [{ sample: 'AD01', x: 1.234 }],
        }}
      />
    );

    fireEvent.click(screen.getByText('查看当前图表数据'));

    expect(await screen.findByRole('region', { name: '样本坐标' })).toBeInTheDocument();
    expect(screen.getByText('AD01')).toBeInTheDocument();
    expect(screen.getByText('1.23')).toBeInTheDocument();
    expect(screen.queryByText('椭圆折线')).not.toBeInTheDocument();
  });

  test('applies the global color-blind preference to ECharts decals', () => {
    render(
      <ColorVisionProvider initialEnabled={false}>
        <EChartBase option={{ series: [{ data: [1] }] }} />
      </ColorVisionProvider>
    );

    expect(screen.getByRole('img')).toHaveAttribute('data-colorblind-friendly', 'false');
    expect(screen.getByTestId('echart')).toHaveAttribute('data-decal-enabled', 'false');
  });
});
