import StyledSelect from '../../../shared/ui/selection/StyledSelect';
import SegmentedControl from '../../../shared/ui/selection/SegmentedControl';
import { useEffect, useId, useMemo, useState } from 'react';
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

export default function AnalysisScopeToolbar({
  scope,
  topN,
  parameters = EMPTY_PARAMETERS,
  samples,
  samplesLoading,
  initializing = false,
  featureLabel,
  supportedScopes = DEFAULT_SUPPORTED_SCOPES,
  controls = EMPTY_CONTROLS,
  scopeRequirement = '',
  scopeDescription,
  analysisPolicy = null,
  chartControls = null,
  renderDraftControls = null,
  showTopN = true,
  onChange,
}) {
  const descriptionId = useId();
  const externalParameters = Boolean(renderDraftControls);
  const [query, setQuery] = useState('');
  const [pendingScope, setPendingScope] = useState(scope);
  const [draftCodes, setDraftCodes] = useState(scope.sampleCodes);
  const [selectionMode, setSelectionMode] = useState(selectedMode(scope));
  const [draftParameters, setDraftParameters] = useState(parameters);

  useEffect(() => {
    setPendingScope(scope);
    setDraftCodes(scope.sampleCodes);
    setSelectionMode(selectedMode(scope));
  }, [scope]);
  useEffect(() => setDraftParameters(parameters), [parameters]);

  const filteredSamples = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return samples;
    return samples.filter(sample => sample.sampleCode.toLowerCase().includes(term));
  }, [query, samples]);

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
    if (nextMode === 'AD' || nextMode === 'NC') {
      commit(scopeForMode(nextMode));
      return;
    }
    if (nextMode === 'cohort') {
      commit(scopeForMode('cohort'));
      return;
    }
    const initialCodes = nextMode === 'sample'
      ? draftCodes.slice(0, 1)
      : draftCodes.length >= 2 ? draftCodes : [];
    setDraftCodes(initialCodes);
    if (initialCodes.length >= (nextMode === 'sample' ? 1 : 2)) {
      commit({ mode: nextMode, groups: [], sampleCodes: initialCodes });
    }
  };

  const toggleSubsetSample = code => {
    setDraftCodes(current => current.includes(code)
      ? current.filter(item => item !== code)
      : [...current, code]);
  };

  const scopeFields = (
    <div className="projection-controls__group">
      <span className="projection-controls__label">分析范围</span>
      <SegmentedControl className="projection-segments" role="group" aria-label="分析范围"
        aria-describedby={scopeDescription ? descriptionId : undefined}>
        {visibleOptions.map(option => (
          <button
            key={option.key}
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

  const parameterFields = parameterControls.length ? (
    <div className="projection-controls__parameters" aria-label="科学筛选参数">
      {parameterControls.map(control => {
        const value = draftParameters[control.key] ?? control.defaultValue;
        return (
          <label key={control.key}>
            <span>{control.label}<small aria-hidden="true">{control.purpose === 'display' ? '显示设置' : '分析筛选'}</small></span>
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

  const scopeHint = !initializing && !currentScopeSupported ? (
    <p className="projection-controls__notice">
      当前图不支持“{MODE_OPTIONS.find(option => option.key === mode)?.label || mode}”，请选择上方可用范围。
    </p>
  ) : !initializing && !samplesLoading && !currentValidation.valid ? (
    <p className="projection-controls__notice">当前范围不可计算：{currentValidation.reason}</p>
  ) : resolvedPolicy.scope?.requirement ? (
    <p className="projection-controls__hint">范围要求：{resolvedPolicy.scope.requirement}</p>
  ) : null;

  const samplePicker = currentScopeSupported && mode === 'sample' ? (
    <div className="projection-sample-picker">
      <label htmlFor="single-analysis-sample">选择样本</label>
      <EntityCombobox
        id="single-analysis-sample"
        label="选择样本"
        value={scope.mode === 'sample' ? scope.sampleCodes[0] || '' : ''}
        disabled={samplesLoading}
        loading={samplesLoading}
        placeholder={samplesLoading ? '正在读取样本...' : '搜索并选择样本'}
        entries={samples.map(sample => ({ key: sample.sampleCode, value: sample.sampleCode, label: sample.sampleCode,
          detail: `${sample.sampleCode} · ${sample.phenotype}`, kind: sample.phenotype, aliases: [sample.phenotype] }))}
        onChange={sampleCode => {
          if (sampleCode) commit({ mode: 'sample', groups: [], sampleCodes: [sampleCode] });
        }}
      />
    </div>
  ) : null;

  const subsetPicker = currentScopeSupported && mode === 'subset' ? (
    <div className="projection-subset-picker">
      <div className="projection-subset-picker__header">
        <label htmlFor="subset-sample-search">{externalParameters ? '选择子集样本' : '选择至少两个样本'}</label>
        <input
          id="subset-sample-search"
          type="search"
          value={query}
          placeholder="搜索样本编号"
          disabled={samplesLoading}
          onChange={event => setQuery(event.target.value)}
        />
        <span>
          已选 {draftCodes.length} · AD {subsetValidation.groupCounts.AD || 0} · NC {subsetValidation.groupCounts.NC || 0}
        </span>
        {!externalParameters && <button
          type="button"
          disabled={samplesLoading || !subsetValidation.valid}
          onClick={() => commit({ mode: 'subset', groups: [], sampleCodes: draftCodes })}
        >
          应用范围
        </button>}
      </div>
      {!externalParameters && !samplesLoading && !subsetValidation.valid ? (
        <p className="projection-subset-picker__validation">{subsetValidation.reason}</p>
      ) : null}
      <div className="projection-subset-picker__list">
        {filteredSamples.map(sample => (
          <label key={sample.sampleCode}>
            <input
              type="checkbox"
              checked={draftCodes.includes(sample.sampleCode)}
              onChange={() => toggleSubsetSample(sample.sampleCode)}
            />
            <span>{sample.sampleCode}</span>
            <small>{sample.phenotype}</small>
          </label>
        ))}
      </div>
    </div>
  ) : null;


  if (renderDraftControls) {
    const draftScope = mode === 'subset' ? draftSubsetScope : pendingScope;
    const validation = validateAnalysisScope(resolvedPolicy, draftScope, samples);
    return renderDraftControls({
      scopeFields,
      scopeDetails: samplePicker || subsetPicker,
      scope: draftScope,
      scopeChanged: JSON.stringify(draftScope) !== JSON.stringify(scope),
      scopeReady: !samplesLoading && validation.valid,
      scopeIssue: !samplesLoading && !validation.valid ? validation.reason : '',
    });
  }

  return (
    <div className="projection-controls">
      <div className="projection-controls__primary">
        {scopeFields}
        {showTopN ? <AnalysisTopNControl control={topNControl} value={topN} featureLabel={featureLabel} disabled={initializing}
          onChange={next => commit(scope, next)} /> : null}
      </div>
      {parameterFields}
      {scopeHint}
      {samplePicker}
      {subsetPicker}
      {chartControls ? (
        <div className="projection-controls__chart">{chartControls}</div>
      ) : null}
    </div>
  );
}
