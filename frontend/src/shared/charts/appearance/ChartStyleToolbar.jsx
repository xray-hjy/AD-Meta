import StyledSelect from '../../ui/selection/StyledSelect';
import SegmentedControl from '../../ui/selection/SegmentedControl';
import { useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import './chart-style.css';
import PaletteSelect from '../palettes/PaletteSelect';
import ChartColorControl from './ChartColorControl';

export function ChartStyleControl({ field, value, onChange }) {
  if (field.type === 'segments') return (
    <div className="chart-style-segments" title={field.description}>
      <span className="chart-style-segments__label">{field.label}</span>
      <SegmentedControl className="chart-style-segments__options" role="group" aria-label={field.label}>
        {field.options.map(option => (
          <button key={option.value} type="button" aria-pressed={value === option.value}
            disabled={field.disabled || option.disabled} onClick={() => onChange(field.key, option.value)}>
            {option.label}
          </button>
        ))}
      </SegmentedControl>
    </div>
  );
  if (field.type === 'toggle') return <button type="button" className="chart-style-toolbar__action"
    aria-label={field.label} aria-pressed={Boolean(value)} title={field.description} disabled={field.disabled}
    onClick={() => onChange(field.key, !value)}><span aria-hidden="true">⇄</span>{field.label}</button>;
  if (field.type === 'palette') return <PaletteSelect field={field} value={value} onChange={onChange} />;
  if (field.type === 'color') return <ChartColorControl field={field} value={value} onChange={onChange} />;
  if (field.type === 'range' || field.type === 'text') return <label className="chart-style-select">{field.label}
    <input type={field.type} min={field.min} max={field.max} step={field.step}
      aria-label={field.label} value={value} disabled={field.disabled}
      onChange={event => onChange(field.key, field.type === 'range' ? event.target.valueAsNumber : event.target.value)} />
    {field.showValue ? <output aria-hidden="true">{value}</output> : null}
  </label>;
  if (field.type === 'number') return <label className="chart-style-select">{field.label}
    <input type="number" aria-label={field.ariaLabel || field.label} min={field.min} max={field.max}
      value={value} onChange={event => onChange(field.key, event.target.value)} />
  </label>;
  if (field.type === 'switch') return (
    <button type="button" role="switch" aria-checked={Boolean(value)} aria-label={field.label}
      className="chart-style-switch" title={field.description} onClick={() => onChange(field.key, !value)} disabled={field.disabled}>
      <span className="chart-style-switch__track" aria-hidden="true"><span /></span>{field.label}
    </button>
  );
  return <label className="chart-style-select">{field.label}
    <StyledSelect aria-label={field.label} value={value} onChange={event => onChange(field.key, event.target.value)} disabled={field.disabled}>
      {field.options.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
    </StyledSelect>
  </label>;
}

// Presentation only: each visualization supplies its own fields and values.
export default function ChartStyleToolbar({ fields, values, onChange, onReset, label = '图形样式', paletteControl, compact = false, foldable = false, children }) {
  const [host, setHost] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const primary = fields.filter(field => !field.more);
  const additional = fields.filter(field => field.more);
  return <div ref={setHost} data-foldable={foldable || undefined} className={`chart-style-toolbar${compact ? ' chart-style-toolbar--compact' : ''}`} role="group" aria-label={label}>
    {(foldable || primary.length >= 3) && <button type="button" className="chart-style-toolbar__fold"
      aria-expanded={expanded} onClick={() => setExpanded(open => !open)}>
      {label}<span aria-hidden="true">⌄</span>
    </button>}
    <span className="chart-style-toolbar__title">{label}</span>
    {paletteControl && <PaletteSelect field={paletteControl.field} value={paletteControl.value} onChange={paletteControl.onChange} />}
    {primary.map(field => <ChartStyleControl key={field.key} field={field} value={values[field.key]} onChange={onChange} />)}
    {children}
    {additional.length > 0 && <Popover.Root>
      <Popover.Trigger className="chart-style-toolbar__action">更多设置<span aria-hidden="true">⌄</span></Popover.Trigger>
      <Popover.Portal container={host}>
        <Popover.Positioner className="chart-style-toolbar__positioner" align="end" sideOffset={6}
          collisionPadding={{ top: 66, right: 12, bottom: 12, left: 12 }} positionMethod="fixed">
          <Popover.Popup className="chart-style-toolbar__panel" aria-label="更多图形样式设置" data-single={additional.length === 1 || undefined}>
            {additional.map(field => <ChartStyleControl key={field.key} field={field} value={values[field.key]} onChange={onChange} />)}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>}
    {onReset && <button className="chart-style-toolbar__action chart-style-toolbar__reset" type="button" onClick={() => { onReset(); paletteControl?.onReset?.(); }}
      aria-label="重置图形样式">重置</button>}
  </div>;
}
