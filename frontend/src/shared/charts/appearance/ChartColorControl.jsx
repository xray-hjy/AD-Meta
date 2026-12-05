import { useEffect, useRef, useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import ChoiceGrid from '../../ui/selection/ChoiceGrid';

const SWATCHES = [
  ['白', '#ffffff'], ['浅灰', '#e2e8f0'], ['灰蓝', '#94a3b8'], ['墨灰', '#334155'],
  ['蓝', '#376bae'], ['青', '#147b80'], ['金', '#a57824'], ['玫瑰红', '#ae5148'],
  ['暖白', '#f8f7f2'], ['浅蓝', '#eef4fb'], ['浅青', '#eff7f6'], ['浅玫瑰', '#fbf0ef'],
];

function normalizeHex(value) {
  if (typeof value !== 'string') return null;
  const hex = value.trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(hex)) return `#${hex.toLowerCase()}`;
  if (/^[0-9a-f]{3}$/i.test(hex)) return `#${[...hex.toLowerCase()].map(digit => digit.repeat(2)).join('')}`;
  return null;
}

function ColorChip({ color }) {
  return <span className="chart-color-chip" aria-hidden="true" data-transparent={color === 'transparent' || undefined}
    style={color !== 'transparent' ? { backgroundColor: color } : undefined} />;
}

export default function ChartColorControl({ field, value, onChange }) {
  const modes = field.options;
  const selectedMode = modes?.find(option => option.value === value?.mode);
  const savedColor = modes ? value?.color : value;
  const currentColor = normalizeHex(savedColor || '') || '#ffffff';
  const editingColor = !modes || value?.mode === 'custom';
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [portalHost, setPortalHost] = useState(null);
  const trigger = useRef(null);
  const hexInput = useRef(null);
  const parsed = normalizeHex(draft);

  useEffect(() => {
    if (open && editing) hexInput.current?.focus({ preventScroll: true });
  }, [open, editing]);

  return <div className="chart-style-select chart-color-control">
    <span>{field.label}</span>
    <Popover.Root open={open} onOpenChange={next => {
      if (next) {
        const node = trigger.current;
        setPortalHost(node?.closest('.chart-style-toolbar') ?? node?.closest('dialog[open]') ?? null);
        setDraft(currentColor.toUpperCase());
        setEditing(editingColor);
      }
      setOpen(next);
    }}>
      <Popover.Trigger ref={trigger} className="styled-select-trigger chart-color-trigger" aria-label={field.label} disabled={field.disabled}>
        {(editingColor || selectedMode?.color) && <ColorChip color={editingColor ? currentColor : selectedMode.color} />}
        <span className="styled-select-value">{editingColor ? currentColor.toUpperCase() : selectedMode?.label}</span>
        <span className="styled-select-chevron" aria-hidden="true">⌄</span>
      </Popover.Trigger>
      {open && <Popover.Portal container={portalHost ?? undefined}>
        <Popover.Positioner align="end" sideOffset={6} collisionPadding={12} positionMethod="fixed" className="chart-color-positioner">
          <Popover.Popup className="chart-color-panel" finalFocus={trigger}>
            <Popover.Title className="chart-color-panel__title">{field.label}</Popover.Title>
            {modes && <ChoiceGrid className="chart-color-panel__modes" role="group" aria-label={`${field.label}模式`}>
              {modes.map(option => <button key={option.value} type="button" className="analysis-button"
                aria-pressed={!editing && value?.mode === option.value} onClick={() => {
                  onChange(field.key, { mode: option.value, color: currentColor });
                  setOpen(false);
                }}>{option.color && <ColorChip color={option.color} />}{option.label}</button>)}
              <button type="button" className="analysis-button" aria-pressed={editing} onClick={() => setEditing(true)}>自定义</button>
            </ChoiceGrid>}
            {editing && <form className="chart-color-panel__editor" onSubmit={event => {
              event.preventDefault();
              if (!parsed) return;
              onChange(field.key, modes ? { mode: 'custom', color: parsed } : parsed);
              setOpen(false);
            }}>
              <div className="chart-color-panel__swatches" role="group" aria-label="常用颜色">
                {SWATCHES.map(([label, hex]) => <button type="button" key={hex} aria-label={`${label} ${hex.toUpperCase()}`}
                  aria-pressed={parsed === hex} style={{ backgroundColor: hex }} onClick={() => setDraft(hex.toUpperCase())} />)}
              </div>
              <label className="chart-color-panel__hex">HEX
                <input ref={hexInput} className="analysis-field" type="text" value={draft} placeholder="#RRGGBB" autoComplete="off" spellCheck={false}
                  aria-invalid={!parsed} onChange={event => setDraft(event.target.value)} />
                <ColorChip color={parsed || currentColor} />
              </label>
              {!parsed && <small role="status" className="chart-color-panel__error">输入 3 位或 6 位十六进制颜色。</small>}
              <div className="chart-color-panel__actions">
                <Popover.Close className="analysis-button">取消</Popover.Close>
                <button className="analysis-button analysis-button--primary" type="submit" disabled={!parsed}>应用</button>
              </div>
            </form>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>}
    </Popover.Root>
  </div>;
}
