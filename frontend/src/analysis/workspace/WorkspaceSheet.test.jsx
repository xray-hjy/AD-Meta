import { fireEvent, render, screen } from '@testing-library/react';
import ChartFrame from '../../shared/charts/frame/ChartFrame';
import CollapsibleResultSection from '../../shared/charts/frame/CollapsibleResultSection';
import { WorkspaceSlot } from '../../shared/charts/frame/WorkspaceSlots';
import WorkspaceSheet from './WorkspaceSheet';

test('keeps a single workspace heading and frame when controls and pair details open', () => {
  const view = detail => <WorkspaceSheet description={<p>数据来源</p>} scope={<button>全部样本</button>}>
    <ChartFrame title="关联点图" controls={<button>浏览方式</button>}>
      <CollapsibleResultSection primary title="关联点图" actions={<button>导出</button>}>
        <WorkspaceSlot name="style"><button>配色</button></WorkspaceSlot>
        <div>绘图区</div>
      </CollapsibleResultSection>
    </ChartFrame>
    {detail && <ChartFrame secondary title="配对明细">样本列表</ChartFrame>}
  </WorkspaceSheet>;
  const { container, rerender } = render(view(false));
  const plot = screen.getByText('绘图区');
  const header = container.querySelector('.abundance-head');
  expect(header.querySelector('.abundance-head__filters')).toHaveTextContent('全部样本浏览方式');
  expect(header.querySelector('.abundance-head__tools')).toHaveTextContent('导出');
  expect(header.querySelector('.abundance-head__style')).toHaveTextContent('配色');
  fireEvent.click(screen.getByRole('button', { name: '数据说明' }));
  expect(screen.getByText('数据来源')).toBeVisible();
  rerender(view(true));
  expect(container.querySelectorAll('.chart-frame')).toHaveLength(1);
  expect(container.querySelector('.result-section__bar')).toBeNull();
  expect(header.querySelector('h2').textContent).toBe('关联点图');
  expect(screen.getByText('配对明细').closest('.sheet-detail')).toBeVisible();
  expect(screen.getByText('绘图区')).toBe(plot);
});
