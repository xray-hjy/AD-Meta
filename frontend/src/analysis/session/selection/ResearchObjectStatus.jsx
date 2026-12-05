import '../../../shared/ui/feedback/status-lamp.css';
import './boxplot-feature-status.css';

export default function ResearchObjectStatus({ plotted, poolItem }) {
  const state = plotted ? 'shown' : poolItem ? 'pooled' : 'outside';
  return <span className="boxplot-feature-status status-lamp" data-state={state}>
    <span>{plotted ? '已展示' : '未展示'}</span>
    <span>{poolItem ? '已纳入对象池' : '未纳入对象池'}</span>
    {poolItem?.included === false && <span>{plotted ? '待停止绘图' : '暂不绘图'}</span>}
  </span>;
}
