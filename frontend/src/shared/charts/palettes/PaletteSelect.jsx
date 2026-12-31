import { useRef, useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import SlidingHighlight from '../../ui/selection/SlidingHighlight';
import useSlidingHighlight from '../../ui/selection/useSlidingHighlight';

function StateSwatches({ option, compact = false }) {
  return <span className={`chart-palette-states${compact ? ' chart-palette-states--compact' : ''}`} aria-hidden="true">
    {option.states.map(state => <span key={state.label} title={state.label}><i style={state.style} />{!compact && <small>{state.label}</small>}</span>)}
  </span>;
}

function PaletteOptions({ list, children, ...props }) {
  const highlight = useRef(null);
  useSlidingHighlight({ containerRef: list, highlightRef: highlight, selector: '[data-highlighted]' });
  return <div ref={list} className="sliding-option-list" role="listbox" {...props}>
    <SlidingHighlight ref={highlight} />{children}
  </div>;
}

export default function PaletteSelect({ field, value, onChange }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const list = useRef(null);
  const current = field.options.find(option => option.value === value) || field.options[0];
  const [active, setActive] = useState(current.value);
  const gradient = colors => ({ background: `linear-gradient(90deg, ${field.discrete
    ? colors.flatMap((color, index) => [`${color} ${index / colors.length * 100}%`, `${color} ${(index + 1) / colors.length * 100}%`]).join(', ')
    : colors.join(', ')})` });
  const focusOption = index => list.current?.querySelectorAll('[role=option]')[index]?.focus();
  const select = option => { onChange(field.key, option.value); setOpen(false); trigger.current?.focus(); };
  return <div className="chart-palette-select" ref={root}>
    <span className="chart-palette-select__label">{field.label}</span>
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger ref={trigger} className="chart-palette-select__trigger" aria-label={field.label}
        disabled={field.disabled} onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); }
        }}>
        {current.states ? <StateSwatches option={current} compact /> : <span className="chart-palette-select__swatch" style={gradient(current.colors)} aria-hidden="true" />}
        <span className="chart-palette-select__name" title={current.label}>
          <span>{current.shortLabel || current.label}</span>
          {field.options.map(option => <span key={option.value} aria-hidden="true" data-label={option.shortLabel || option.label} />)}
        </span>
        <span aria-hidden="true">⌄</span>
      </Popover.Trigger>
      <Popover.Portal container={root}>
        <Popover.Positioner positionMethod="fixed" align="end" sideOffset={7} collisionPadding={{ top: 66, right: 12, bottom: 12, left: 12 }} className="chart-palette-select__positioner">
          <Popover.Popup className="chart-palette-select__panel selection-popup-transition" aria-label={field.label}
            initialFocus={() => list.current?.querySelector('[aria-selected=true]')}>
            <div className="chart-palette-select__hint">{field.description}</div>
            <PaletteOptions list={list} aria-label={`${field.label}系列`} onKeyDown={event => {
              const options = Array.from(list.current.querySelectorAll('[role=option]'));
              const index = options.indexOf(document.activeElement);
              if (event.key === 'Escape') { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
              else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
                event.preventDefault(); focusOption(event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
                  : (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
              } else if (event.key === 'Tab') setOpen(false);
            }}>
              {field.options.map(option => <button type="button" role="option" tabIndex={-1} key={option.value}
                data-highlighted={active === option.value ? '' : undefined} onFocus={() => setActive(option.value)}
                onPointerMove={event => { if (event.pointerType !== 'touch') setActive(option.value); }}
                aria-selected={option.value === current.value} onClick={() => select(option)}>
                <span className="chart-palette-select__option-name">{option.label}<span aria-hidden="true">{option.value === current.value ? '✓' : ''}</span></span>
                {option.states ? <StateSwatches option={option} /> : <span className="chart-palette-select__ramp" style={gradient(option.colors)} aria-hidden="true" />}
              </button>)}
            </PaletteOptions>
            {current.source && <a className="chart-palette-select__source" href={current.source} target="_blank" rel="noreferrer">查看 {current.shortLabel || current.label} 配色来源 ↗</a>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}
