import ChartNav from './ChartNav';
import AnalysisDomainNav from './AnalysisDomainNav';
import DatasetSummary from '../datasets/DatasetSummary';

export default function Sidebar({
  summary,
  featureKind = summary?.featureKind,
  featureLabel,
  datasets,
  charts,
  activeChart,
  onDatasetChange,
  onDomainChange,
  onChartChange,
  onChartPrefetch,
}) {
  return (
    <aside className="sidebar" data-scroll-region="sidebar">
      <section className="sidebar-section">
        <div className="sidebar-section__header">
          <h3 className="sidebar-heading">数据概览</h3>
          <span className="sidebar-section__status">当前队列</span>
        </div>
        <DatasetSummary summary={summary} featureLabel={featureLabel} />
      </section>

      <section className="sidebar-section">
        <div className="sidebar-section__header">
          <h3 className="sidebar-heading">分析模块</h3>
          <span className="sidebar-section__status">稳定入口</span>
        </div>
        <AnalysisDomainNav
          datasets={datasets}
          featureKind={featureKind}
          onDatasetChange={onDatasetChange}
          onDomainChange={onDomainChange}
        />
      </section>

      <section className="sidebar-section sidebar-section--navigation">
        <h3 className="sidebar-heading">分析导航</h3>
        <ChartNav
          charts={charts}
          activeChart={activeChart}
          featureKind={featureKind}
          onChange={onChartChange}
          onPrefetch={onChartPrefetch}
        />
      </section>
    </aside>
  );
}
