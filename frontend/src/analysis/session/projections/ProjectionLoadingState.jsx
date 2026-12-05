import { createPortal } from 'react-dom';
import { useChartFrameToolbarTarget } from '../../../shared/charts/frame/ChartFrameActionsContext';
import LoadingState from '../../../shared/ui/feedback/LoadingState';

export default function ProjectionLoadingState({ message = '正在计算展示结果…', compact = false, fullPage = false, toolbar = false }) {
  const toolbarTarget = useChartFrameToolbarTarget();
  const variant = fullPage ? 'page' : compact ? 'compact' : 'chart';
  return (
    <>
      {toolbar && toolbarTarget ? createPortal(
        <span className="chart-frame__pending-tools" aria-hidden="true">图表工具加载中</span>,
        toolbarTarget,
      ) : null}
      <LoadingState variant={variant} message={message} className="projection-loading" />
    </>
  );
}
