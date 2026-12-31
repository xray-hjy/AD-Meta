import { useRef } from 'react';
import { Popover } from '@base-ui/react/popover';
import ChoiceGrid from '../../shared/ui/selection/ChoiceGrid';
import { PCA_SYMBOL_LABELS } from './jointOrdinationPlot';
import './joint-aux.css';

const SAMPLE_GROUPS = [{ id: 'AD', label: 'AD 组', field: 'adSymbol' }, { id: 'NC', label: 'NC 组', field: 'ncSymbol' }];
const OPTIONS = Object.entries(PCA_SYMBOL_LABELS);

export default function JointPointShapeControl({ symbols, colors, onChange, groups = SAMPLE_GROUPS, label = '样本点形' }) {
  const host = useRef(null);
  return <div ref={host} className="joint-pca-popup-control chart-style-toolbar__field">
    <Popover.Root>
      <Popover.Trigger className="joint-pca-popup-trigger chart-style-toolbar__trigger">
        <span>{label}</span>
        {groups.map(({ id, label: groupLabel }, index) => <span key={id} className={`joint-pca-symbol${index === 0 ? ' chart-style-toolbar__value' : ''}`}
          data-symbol={symbols[id]} aria-hidden="true" style={{ color: colors?.[index] }}
          title={`${groupLabel} · ${PCA_SYMBOL_LABELS[symbols[id]]}`} />)}
        <span aria-hidden="true">⌄</span>
      </Popover.Trigger>
      <Popover.Portal container={host}>
        <Popover.Positioner positionMethod="fixed" align="end" sideOffset={6}
          collisionPadding={{ top: 66, right: 12, bottom: 12, left: 12 }} className="joint-pca-positioner">
          <Popover.Popup className="joint-pca-panel joint-pca-symbol-panel" aria-label={label}>
            <div className="joint-pca-symbol-headings" aria-hidden="true">
              {OPTIONS.map(([symbol, label]) => <span key={symbol}>{label}</span>)}
            </div>
            {groups.map(({ id, label: groupLabel, field }, index) => <div key={id} className="joint-pca-symbol-group">
              <strong>{groupLabel}</strong>
              <ChoiceGrid className="joint-pca-symbol-options" role="group" aria-label={`${groupLabel}点形`}
                style={{ '--point-color': colors?.[index] }}>
                {OPTIONS.map(([symbol, label]) => <button type="button" key={symbol} aria-label={label}
                  aria-pressed={symbols[id] === symbol} onClick={() => onChange(field, symbol)}>
                  <span className="joint-pca-symbol" data-symbol={symbol} aria-hidden="true" />
                </button>)}
              </ChoiceGrid>
            </div>)}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}
