import ChartFrame from '../../../shared/charts/frame/ChartFrame';
import ProjectionLoadingState from '../../../analysis/session/projections/ProjectionLoadingState';
import { MAG_RESULT_TITLES, MAG_VIEWS } from './magViews';

export default function MagWorkspaceLoading({ view, message }) {
  const meta = MAG_VIEWS.find(item => item.key === view);
  return <ChartFrame title={meta.label} subtitle={meta.subtitle} layout="document">
    <section className="result-section" aria-label={MAG_RESULT_TITLES[view]}>
      <header className="result-section__bar"><h3 className="result-section__heading result-section__title">{MAG_RESULT_TITLES[view]}</h3></header>
      <div className="result-section__body"><ProjectionLoadingState message={message} /></div>
    </section>
  </ChartFrame>;
}
