import SegmentedControl from '../../ui/selection/SegmentedControl';
import './chart-view-gallery.css';

export function ChartViewSwitch({ views, active, onChange, ariaLabel }) {
  return <SegmentedControl as="nav" className="chart-view-switch" aria-label={ariaLabel}>
    <button type="button" className="chart-chip" aria-pressed={active === 'overview'} onClick={() => onChange('overview')}>总览</button>
    {views.map(({ key, name }) => <button key={key} type="button" className="chart-chip"
      aria-pressed={active === key} onClick={() => onChange(key)}>{name}</button>)}
  </SegmentedControl>;
}

export default function ChartViewGallery({ views, preview, status, onChange, ariaLabel = '可视化总览' }) {
  return <div className="chart-view-gallery" role="region" aria-label={ariaLabel}>
    {views.map(view => <button key={view.key} type="button" className="chart-view-gallery__card"
      aria-label={view.name} onClick={() => onChange(view.key)}>
      <span className="chart-view-gallery__preview" aria-hidden="true">{preview(view)}</span>
      <span className="chart-view-gallery__copy">
        <strong>{view.name}</strong>
        <span>{view.use}</span>
        {status && <small>{status(view)}</small>}
      </span>
    </button>)}
  </div>;
}
