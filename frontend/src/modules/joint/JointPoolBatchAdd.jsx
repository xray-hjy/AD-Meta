import { useId, useMemo, useRef, useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import ChoiceGrid from '../../shared/ui/selection/ChoiceGrid';
import '../../shared/ui/selection/selection-controls.css';
import './joint-pool-batch.css';

function entryLookups(entries) {
  const identifiers = new Map(entries.map(entry => [entry.value.toLowerCase(), entry]));
  const names = new Map();
  entries.forEach(entry => {
    const name = entry.label.toLowerCase();
    names.set(name, names.has(name) ? null : entry);
  });
  return { identifiers, names };
}

function resolveBatch(text, lookups, existing) {
  const terms = new Map(text.split(/[\r\n,，;；]+/).map(term => term.trim()).filter(Boolean)
    .map(term => [term.toLowerCase(), term]));
  const matches = new Map();
  const unresolved = [];
  for (const [key, term] of terms) {
    const entry = lookups.identifiers.get(key) ?? lookups.names.get(key);
    if (entry) matches.set(entry.value, entry);
    else unresolved.push(term);
  }
  const additions = [...matches.values()].filter(entry => !existing.has(entry.value));
  return { additions, alreadyInPool: matches.size - additions.length, unresolved };
}

export default function JointPoolBatchAdd({ entries, label, recommended, chartIds, chartCount, existing, onAdd }) {
  const inputId = useId();
  const trigger = useRef(null);
  const input = useRef(null);
  const [theme, setTheme] = useState({});
  const [text, setText] = useState('');
  const [template, setTemplate] = useState(null);
  const [addedCount, setAddedCount] = useState(0);
  const lookups = useMemo(() => entryLookups(entries), [entries]);
  const { additions, alreadyInPool, unresolved } = useMemo(() => resolveBatch(text, lookups, existing), [text, lookups, existing]);
  const presets = [
    { key: 'recommended', title: '载入高检出模板', ids: recommended.slice(0, 6).map(item => item.featureId), caption: `全队列前 ${Math.min(recommended.length, 6)} 项` },
    { key: 'plotted', title: '载入图表对象', ids: chartIds, caption: `前 ${chartIds.length} 项 / 共 ${chartCount.toLocaleString('zh-CN')} 项` },
  ];
  const updateText = (value, preset = null) => {
    setText(value);
    setTemplate(preset);
    setAddedCount(0);
  };

  return <Popover.Root modal={false} onOpenChange={open => {
    if (!open || !trigger.current) return;
    const computed = getComputedStyle(trigger.current);
    setTheme({ '--control-accent': computed.getPropertyValue('--workspace-accent'),
      '--control-soft': computed.getPropertyValue('--workspace-accent-soft'),
      '--workspace-primary': computed.getPropertyValue('--workspace-primary') || undefined,
      '--workspace-primary-ink': computed.getPropertyValue('--workspace-primary-ink') || undefined,
      '--workspace-context-background': computed.getPropertyValue('--workspace-context-background') || undefined });
  }}>
    <Popover.Trigger ref={trigger} className="analysis-button joint-pool-batch-trigger" type="button">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="M3 4h10M3 8h6M3 12h6m3-5v6m-3-3h6" /></svg>
      批量添加
      <svg className="joint-pool-batch-trigger__chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="m5 6 3 3 3-3" /></svg>
    </Popover.Trigger>
    <Popover.Portal><Popover.Positioner className="selection-positioner" align="end" sideOffset={8} positionMethod="fixed"
      collisionPadding={12} collisionAvoidance={{ side: 'shift', align: 'shift' }} style={theme}>
      <Popover.Popup className="selection-count-popup selection-popup-transition joint-pool-batch" initialFocus={input} finalFocus={trigger}>
        <div className="selection-count-heading"><Popover.Title>批量添加{label}</Popover.Title>
          <Popover.Close type="button" aria-label="关闭批量添加">×</Popover.Close></div>
        <Popover.Description className="joint-pool-batch__description">粘贴名称或编号，也可以载入模板后编辑。</Popover.Description>
        <ChoiceGrid className="joint-pool-batch__templates" role="group" aria-label="对象模板">
          {presets.map(({ key, title, ids, caption }) => <button type="button" className="analysis-button" key={key}
            aria-label={title} aria-pressed={template === key} disabled={!ids.length}
            onClick={() => updateText(ids.join('\n'), key)}>
            <span>{title}</span><small>{caption}</small>
          </button>)}
        </ChoiceGrid>
        <div className="joint-pool-batch__input">
          <label htmlFor={inputId}>{label}名称或编号</label>
          <textarea ref={input} id={inputId} value={text} onChange={event => updateText(event.target.value)}
            placeholder="每行一项，也可用逗号分隔" rows={5} maxLength={3000} spellCheck={false} />
        </div>
        <div className="selection-count-summary joint-pool-batch__summary" role="status">
          {addedCount > 0 && !additions.length ? <strong>已将 {addedCount} 项加入对象池草稿</strong> :
            <strong>{text.trim() ? `${additions.length} 项可加入对象池` : '粘贴后查看匹配结果'}</strong>}
          {text.trim() && <span>已在池中 {alreadyInPool} 项 · 未匹配 {unresolved.length} 项</span>}
          {unresolved.length > 0 && <span className="joint-pool-batch__unmatched">{unresolved.join('、')}</span>}
          <span>在对象池点击「应用选择」后更新矩阵。</span>
        </div>
        <div className="selection-count-actions">
          <Popover.Close className="analysis-button" type="button">关闭</Popover.Close>
          <button type="button" className="analysis-button selection-count-apply" disabled={!additions.length} onClick={() => {
            onAdd(additions);
            setAddedCount(additions.length);
          }}>加入草稿</button>
        </div>
      </Popover.Popup>
    </Popover.Positioner></Popover.Portal>
  </Popover.Root>;
}
