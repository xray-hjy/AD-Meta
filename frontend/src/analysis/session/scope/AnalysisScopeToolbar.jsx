import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { EntityCombobox } from '../../../shared/ui/selection/EntityAutocomplete';
import AnalysisTopNControl from '../selection/AnalysisTopNControl';
import {
  normalizeAnalysisParameters,
  scopeForMode,
  validateAnalysisScope,
} from './analysisPolicy';

const MODE_OPTIONS = [
  { key: 'cohort', label: '全部样本' },
  { key: 'AD', label: 'AD 组' },
  { key: 'NC', label: 'NC 组' },
  { key: 'subset', label: '自定义子集' },
  { key: 'sample', label: '单个样本' },
];
const EMPTY_PARAMETERS = {};
const EMPTY_CONTROLS = [];
const DEFAULT_SUPPORTED_SCOPES = ['cohort', 'group', 'subset', 'sample'];

function selectedMode(scope) {
  return scope.mode === 'group' ? scope.groups[0] : scope.mode;
}

function scopeLabel(scope) {
  if (scope.mode === 'subset') return `自定义子集（${scope.sampleCodes.length} 个样本）`;
  if (scope.mode === 'sample') return `样本 ${scope.sampleCodes[0]}`;
  return MODE_OPTIONS.find(option => option.key === selectedMode(scope))?.label || scope.mode;
}

export default function AnalysisScopeToolbar({
  scope,
  scopeContext,
  topN,
  parameters = EMPTY_PARAMETERS,
  samples,
  samplesLoading,
  initializing = false,
  featureLabel,
  supportedScopes = DEFAULT_SUPPORTED_SCOPES,
  controls = EMPTY_CONTROLS,
  primaryParameterKeys = null,
  scopeRequirement = '',
  scopeDescription,
  analysisPolicy = null,
  chartControls = null,
  renderDraftControls = null,
  showTopN = true,
  onChange,
}) {
  const descriptionId = useId();
  const advancedId = useId();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const externalParameters = Boolean(renderDraftControls);
  const [query, setQuery] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const groupRef = useRef(null);
  const searchRef = useRef(null);
  const listEnd = useRef(null);
  const appliedMode = selectedMode(scope);
  const [pendingScope, setPendingScope] = useState(scope);
  const [draftCodes, setDraftCodes] = useState(scope.sampleCodes);
  const [selectionMode, setSelectionMode] = useState(selectedMode(scope));
  const [draftParameters, setDraftParameters] = useState(parameters);

  const resetScope = applied => {
    setPendingScope(applied);
    setDraftCodes(applied.sampleCodes);
    setSelectionMode(selectedMode(applied));
    setOnlySelected(false);
    setQuery('');
  };
  // A new URL for pagination or Top N can contain the same applied scope.
  const appliedKey = JSON.stringify(scope);
  useEffect(() => { resetScope(JSON.parse(appliedKey)); }, [appliedKey, scopeContext]);
  useEffect(() => setDraftParameters(parameters), [parameters]);

  const filteredSamples = useMemo(() => {
    const term = query.trim().toLowerCase();
    const selected = new Set(draftCodes);
    return samples.filter(sample => (!onlySelected || selected.has(sample.sampleCode))
      && sample.sampleCode.toLowerCase().includes(term));
  }, [draftCodes, onlySelected, query, samples]);

  const mode = selectionMode;
  const resolvedPolicy = useMemo(() => analysisPolicy || ({
    scope: {
      allowed: supportedScopes,
      requirement: scopeRequirement,
    },
    controls,
  }), [analysisPolicy, controls, scopeRequirement, supportedScopes]);
  const allowedScopes = resolvedPolicy.scope?.allowed || supportedScopes;
  const resolvedControls = resolvedPolicy.controls || controls;
  const visibleOptions = MODE_OPTIONS.filter(option => {
    const scopeMode = option.key === 'AD' || option.key === 'NC' ? 'group' : option.key;
    return allowedScopes.includes(scopeMode);
  });
  const topNControl = useMemo(
    () => resolvedControls.find(control => control.key === 'topN'),
    [resolvedControls]
  );
  const parameterControls = useMemo(
    () => resolvedControls.filter(control => control.key !== 'topN'),
    [resolvedControls]
  );
  const currentScopeSupported = allowedScopes.includes(scope.mode);
  const currentValidation = useMemo(
    () => validateAnalysisScope(resolvedPolicy, scope, samples),
    [resolvedPolicy, scope, samples]
  );
  const draftSubsetScope = useMemo(
    () => scopeForMode('subset', draftCodes),
    [draftCodes]
  );
  const subsetValidation = useMemo(
    () => validateAnalysisScope(resolvedPolicy, draftSubsetScope, samples),
    [draftSubsetScope, resolvedPolicy, samples]
  );
  useEffect(() => {
    if (externalParameters || initializing) return;
    const normalized = normalizeAnalysisParameters(resolvedPolicy, topN, parameters);
    const parametersChanged = JSON.stringify(normalized.parameters) !== JSON.stringify(parameters);
    if (normalized.topN === Number(topN) && !parametersChanged) return;
    setDraftParameters(normalized.parameters);
    onChange(scope, normalized.topN, normalized.parameters);
  }, [externalParameters, initializing, onChange, parameters, resolvedPolicy, scope, topN]);
  const commit = (nextScope = scope, nextTopN = topN, nextParameters = draftParameters) => {
    if (externalParameters) { setPendingScope(nextScope); return; }
    onChange(nextScope, nextTopN, nextParameters);
  };
  const changeMode = nextMode => {
    setSelectionMode(nextMode);
    // Opening a picker must never implicitly submit a draft or pick its first row.
    if (nextMode === 'sample' || nextMode === 'subset') return;
    if (nextMode === appliedMode) { resetScope(scope); return; }
    commit(scopeForMode(nextMode));
  };
  const draftScope = mode === 'subset' ? draftSubsetScope
    : mode === 'sample' && pendingScope.mode !== 'sample' ? scopeForMode('sample') : pendingScope;
  const scopeChanged = JSON.stringify(draftScope) !== appliedKey;
  const cancelScope = () => {
    resetScope(scope);
    const group = groupRef.current;
    const appliedButton = group?.querySelector('[data-mode="' + appliedMode + '"]');
    (appliedButton || group?.querySelector('button:enabled'))?.focus();
  };
  const scopeStatus = !initializing && !samplesLoading && (
    <div className="projection-scope-status" data-pending={scopeChanged}>
      <span role="status">{scopeChanged ? '范围未应用 · ' : ''}当前范围为{scopeLabel(scope)}</span>
      {scopeChanged && <button type="button" className="analysis-button" onClick={cancelScope}>取消范围修改</button>}
    </div>
  );

  const toggleSubsetSample = code => {
    setDraftCodes(current => current.includes(code)
      ? current.filter(item => item !== code)
      : [...current, code]);
  };

  const scopeFields = (
    <div className="projection-controls__group" ref={groupRef}>
      <span className="projection-controls__label">分析范围</span>
      <SegmentedControl className="projection-segments" role="group" aria-label="分析范围"
        aria-describedby={scopeDescription ? descriptionId : undefined}>
        {visibleOptions.map(option => (
          <button
            key={option.key}
            data-mode={option.key}
            type="button"
            className={mode === option.key ? 'is-active' : ''}
            aria-pressed={mode === option.key}
            disabled={initializing}
            onClick={() => changeMode(option.key)}
          >
            {option.label}
          </button>
        ))}
      </SegmentedControl>
      {scopeDescription && <p id={descriptionId} className="projection-controls__scope-description">{scopeDescription}</p>}
    </div>
  );

  const renderFields = (fields, primary = false) => fields.length ? (
    <div className={primary ? 'projection-controls__quick' : 'projection-controls__parameters'} role="group"
      aria-label={primary ? '常用参数' : '科学筛选参数'}>
      {fields.map(control => {
        const value = draftParameters[control.key] ?? control.defaultValue;
        return (
          <label key={control.key}>
            <span>{control.label}{!primary && <small aria-hidden="true">{control.purpose === 'display' ? '显示设置' : '分析筛选'}</small>}</span>
            {control.input === 'select' ? (
              <StyledSelect
                aria-label={control.label}
                disabled={initializing}
                value={value}
                onChange={event => {
                  const selected = (control.options || []).find(
                    option => String(option.value) === event.target.value
                  );
                  const nextValue = selected?.value ?? control.defaultValue;
                  const next = { ...draftParameters, [control.key]: nextValue };
                  setDraftParameters(next);
                  commit(scope, topN, next);
                }}
              >
                {(control.options || []).map(option => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </StyledSelect>
            ) : null}
          </label>
        );
      })}
    </div>
  ) : null;
  const primary = primaryParameterKeys ? parameterControls.filter(control => primaryParameterKeys.includes(control.key)) : [];
  const remaining = parameterControls.filter(control => !primary.includes(control));
  const collapsible = primary.length > 0 && remaining.length > 0;
  const changed = remaining.filter(control => (draftParameters[control.key] ?? control.defaultValue) !== control.defaultValue);

  const scopeHint = !initializing && !currentScopeSupported ? (
    <p className="projection-controls__notice">
      当前图不支持“{scopeLabel(scope)}”，请选择上方可用范围。
    </p>
  ) : !initializing && !samplesLoading && !currentValidation.valid ? (
    <p className="projection-controls__notice">当前范围不可计算：{currentValidation.reason}</p>
  ) : resolvedPolicy.scope?.requirement ? (
    <p className="projection-controls__hint">范围要求：{resolvedPolicy.scope.requirement}</p>
  ) : null;

  const samplePicker = allowedScopes.includes('sample') && mode === 'sample' ? (
    <div className="projection-sample-picker">
      <label htmlFor="single-analysis-sample">选择样本</label>
      <EntityCombobox
        id="single-analysis-sample"
        label="选择样本"
        value={pendingScope.mode === 'sample' ? pendingScope.sampleCodes[0] || '' : ''}
        disabled={samplesLoading}
        loading={samplesLoading}
        placeholder={samplesLoading ? '正在读取样本...' : '搜索并选择样本'}
        entries={samples.map(sample => ({ key: sample.sampleCode, value: sample.sampleCode, label: sample.sampleCode,
          detail: `${sample.sampleCode} · ${sample.phenotype}`, kind: sample.phenotype, aliases: [sample.phenotype] }))}
        onChange={sampleCode => {
          if (sampleCode) commit(scopeForMode('sample', [sampleCode]));
        }}
      />
    </div>
  ) : null;

  const subsetPicker = allowedScopes.includes('subset') && mode === 'subset' ? (
    <div className="projection-subset-picker">
      <div className="projection-subset-picker__header">
        <label htmlFor="subset-sample-search">{externalParameters ? '选择子集样本' : '选择至少两个样本'}</label>
        <input
          ref={searchRef}
          id="subset-sample-search"
          type="search"
          value={query}
          placeholder="搜索样本编号"
          disabled={samplesLoading}
          onChange={event => setQuery(event.target.value)}
        />
        <span aria-live="polite">
          已选 {draftCodes.length} · AD {subsetValidation.groupCounts.AD || 0} · NC {subsetValidation.groupCounts.NC || 0}
        </span>
        <button type="button" className="projection-subset-picker__filter" aria-pressed={onlySelected}
          disabled={samplesLoading} onClick={() => setOnlySelected(value => !value)}>只看已选</button>
        {!externalParameters && <button
          type="button"
          disabled={samplesLoading || !subsetValidation.valid || !scopeChanged}
          onClick={() => commit(draftSubsetScope)}
        >
          应用范围
        </button>}
      </div>
      {!externalParameters && !samplesLoading && !subsetValidation.valid ? (
        <p role="status" className="projection-subset-picker__validation">{subsetValidation.reason}</p>
      ) : null}
      {!samplesLoading && !filteredSamples.length && <div className="projection-subset-picker__empty">
        <span role="status">{!samples.length ? '当前没有可选样本' : onlySelected && !draftCodes.length ? '尚未勾选样本' : '没有符合条件的样本'}</span>
        {(onlySelected || query) && <button type="button" className="analysis-button" onClick={() => {
          setQuery(''); setOnlySelected(false); searchRef.current?.focus();
        }}>显示全部样本</button>}
      </div>}
      {filteredSamples.length > 10 && <button type="button" className="subset-list-skip"
        onClick={() => listEnd.current?.focus()}>跳过样本列表</button>}
      <div className="projection-subset-picker__list" onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); searchRef.current?.focus(); }
      }}>
        {filteredSamples.map(sample => (
          <label key={sample.sampleCode}>
            <input
              type="checkbox"
              checked={draftCodes.includes(sample.sampleCode)}
              onChange={event => {
                if (onlySelected && !event.target.checked) searchRef.current?.focus({ preventScroll: true });
                toggleSubsetSample(sample.sampleCode);
              }}
            />
            <span>{sample.sampleCode}</span>
            <small>{sample.phenotype}</small>
          </label>
        ))}
      </div>
      <div ref={listEnd} tabIndex={-1} />
    </div>
  ) : null;

  if (renderDraftControls) {
    const validation = validateAnalysisScope(resolvedPolicy, draftScope, samples);
    return renderDraftControls({
      appliedScopeLabel: scopeLabel(scope),
      scopeFields,
      scopeDetails: <>{scopeStatus}{samplePicker}{subsetPicker}</>,
      scope: draftScope,
      scopeChanged,
      scopeReady: !samplesLoading && validation.valid,
      scopeIssue: !samplesLoading && !validation.valid ? validation.reason : '',
    });
  }

  return (
    <div className="projection-controls" data-quick={collapsible || undefined}>
      <div className="projection-controls__primary">
        {scopeFields}
        {showTopN ? <AnalysisTopNControl control={topNControl} value={topN} featureLabel={featureLabel} disabled={initializing}
          onChange={next => commit(scope, next)} /> : null}
        {collapsible && <>
          {renderFields(primary, true)}
          <button type="button" className="analysis-button projection-controls__advanced-toggle" aria-expanded={advancedOpen}
            aria-controls={advancedId} onClick={() => setAdvancedOpen(current => !current)}>
            高级参数{changed.length > 0 && <span>已调整 {changed.length} 项</span>}
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
          </button>
        </>}
      </div>
      {collapsible ? <div id={advancedId} hidden={!advancedOpen}>{renderFields(remaining)}</div> : renderFields(parameterControls)}
      {scopeHint}
      {(scopeChanged || samplePicker || subsetPicker) && scopeStatus}
      {samplePicker}
      {subsetPicker}
      {chartControls ? (
        <div className="projection-controls__chart">{chartControls}</div>
      ) : null}
    </div>
  );
}
