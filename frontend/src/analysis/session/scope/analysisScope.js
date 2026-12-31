export const DEFAULT_ANALYSIS_SCOPE = Object.freeze({
  mode: 'cohort',
  groups: [],
  sampleCodes: [],
});

const PROJECTION_STATE_STORAGE_VERSION = 'v1';

const VALID_MODES = new Set(['cohort', 'group', 'subset', 'sample']);

const PARAMETER_FIELDS = Object.freeze({
  mergeBelow: { queryKey: 'phylumMerge', type: 'number', min: 0, max: 1 },
  qValueMax: { queryKey: 'q', type: 'number', min: 0.0001, max: 1 },
  log2FcMinAbs: { queryKey: 'log2fc', type: 'number', min: 0, max: 20 },
  prevalenceMin: { queryKey: 'prevalence', type: 'number', min: 0, max: 1 },
  abundanceThreshold: { queryKey: 'detection', type: 'number', min: 0, max: 1_000_000_000 },
  minimumRelativeAbundance: { queryKey: 'ordAbundance', type: 'number', min: 0, max: 1 },
  minimumPrevalence: { queryKey: 'ordPrevalence', type: 'number', min: 0, max: 1 },
  filterPreset: {
    queryKey: 'pcoaFilter',
    type: 'choice',
    choices: ['unfiltered', 'inclusive', 'standard', 'robust', 'top_n', 'custom'],
  },
  prefilter: { queryKey: 'heatmapPrefilter', type: 'choice', choices: ['none', 'prevalence', 'abundance_prevalence'] },
  detectionThreshold: { queryKey: 'heatmapDetection', type: 'number', min: 0, max: 1 },
  viewMode: { queryKey: 'heatmapView', type: 'choice', choices: ['differential', 'exploratory'] },
  explorationRanking: { queryKey: 'heatmapRank', type: 'choice', choices: ['abundance', 'variance', 'q_value'] },
  visualTransform: { queryKey: 'heatmapColor', type: 'choice', choices: ['log1p', 'relative', 'log', 'zscore'] },
  visualPseudocount: { queryKey: 'heatmapPc', type: 'number', min: 1e-12, max: 1 },
  clustering: { queryKey: 'heatmapOrder', type: 'choice', choices: ['hierarchical', 'grouped'] },
});

function controlDefaultValue(control) {
  return control.input === 'select'
    ? control.defaultValue
    : Number(control.defaultValue);
}

function policyDefaults(policy) {
  const controls = policy?.controls || [];
  const topNControl = controls.find(control => control.key === 'topN');
  const parameters = controls
    .filter(control => control.key !== 'topN' && control.defaultValue != null)
    .reduce((result, control) => {
      result[control.key] = controlDefaultValue(control);
      return result;
    }, {});
  return {
    scope: { ...DEFAULT_ANALYSIS_SCOPE },
    topN: Number(topNControl?.defaultValue ?? 20),
    parameters,
  };
}

function readParameters(searchParams, defaults = {}) {
  const parameters = { ...defaults };
  return Object.entries(PARAMETER_FIELDS).reduce((result, [key, definition]) => {
    const raw = searchParams.get(definition.queryKey);
    if (raw == null || raw === '') return result;
    if (definition.type === 'choice') {
      if (definition.choices.includes(raw)) result[key] = raw;
      return result;
    }
    const value = Number(raw);
    if (Number.isFinite(value)) {
      result[key] = Math.max(definition.min, Math.min(definition.max, value));
    }
    return result;
  }, parameters);
}

export function defaultProjectionState(policy) {
  return policyDefaults(policy);
}

// Controls use parsed defaults, but an explicit link must round-trip before
// a result can load. Otherwise an invalid selection may display the cohort.
export function scopeLinkError(params, scope, samples) {
  const mode = params.get('scope') ?? 'cohort';
  const ambiguous = ['scope', 'group', 'samples'].some(key => params.getAll(key).length > 1);
  if (ambiguous || scope.mode !== mode || params.has('group') !== (mode === 'group')
      || params.has('samples') !== ['sample', 'subset'].includes(mode)) {
    return '链接中的样本范围或分组无效，请检查范围、AD / NC 分组和样本编号。';
  }
  if (scope.sampleCodes.length) {
    const codes = new Set(scope.sampleCodes);
    if (codes.size !== params.get('samples').split(',').length) return '链接中的样本编号有重复或缺失。';
    if (samples) {
      const available = new Set(samples.map(sample => sample.sampleCode));
      const missing = scope.sampleCodes.filter(code => !available.has(code));
      if (missing.length) return `该版本找不到 ${missing.length} 个指定样本（${missing.slice(0, 3).join('、')}）。`;
    }
  }
  return '';
}

export function readProjectionState(searchParams, policy = null) {
  const defaults = policyDefaults(policy);
  const requestedMode = searchParams.get('scope') || 'cohort';
  const mode = VALID_MODES.has(requestedMode) ? requestedMode : 'cohort';
  const sampleCodes = (searchParams.get('samples') || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
  const group = searchParams.get('group');
  const rawTopN = searchParams.get('topN');
  const topNValue = rawTopN == null || rawTopN === '' ? Number.NaN : Number(rawTopN);
  const topNControl = policy?.controls?.find(control => control.key === 'topN');
  const topN = Number.isFinite(topNValue)
    ? Math.max(1, Math.min(topNControl?.rankedDisplay ? topNControl.max : 500, Math.round(topNValue)))
    : defaults.topN;
  const parameters = readParameters(searchParams, defaults.parameters);

  const result = { scope: { ...DEFAULT_ANALYSIS_SCOPE }, topN, parameters };
  if (topNControl?.rankedDisplay && searchParams.get('rankedMode') === 'all') result.rankedMode = 'all';
  if (mode === 'group' && (group === 'AD' || group === 'NC')) {
    result.scope = { mode, groups: [group], sampleCodes: [] };
  }
  if (mode === 'sample' && sampleCodes.length === 1) {
    result.scope = { mode, groups: [], sampleCodes };
  }
  if (mode === 'subset' && sampleCodes.length >= 2) {
    result.scope = { mode, groups: [], sampleCodes };
  }
  return result;
}

export function projectionStateStorageKey(runKey, artifactKey, chartKey) {
  if (!runKey || !artifactKey || !chartKey) return '';
  return [
    'admeta',
    'projection-state',
    PROJECTION_STATE_STORAGE_VERSION,
    encodeURIComponent(runKey),
    encodeURIComponent(artifactKey),
    encodeURIComponent(chartKey),
  ].join(':');
}

export function loadProjectionState(storage, runKey, artifactKey, chartKey) {
  const key = projectionStateStorageKey(runKey, artifactKey, chartKey);
  if (!storage || !key) return null;
  try {
    const value = JSON.parse(storage.getItem(key));
    if (!value || typeof value !== 'object' || !value.scope) return null;
    return value;
  } catch {
    return null;
  }
}

export function saveProjectionState(storage, runKey, artifactKey, chartKey, state) {
  const key = projectionStateStorageKey(runKey, artifactKey, chartKey);
  if (!storage || !key || !state?.scope) return;
  try {
    storage.setItem(key, JSON.stringify(state));
  } catch {
    // A blocked or full session store must not prevent chart navigation.
  }
}

export function projectionSearchUpdates(scope, topN, parameters = {}, rankedMode) {
  const updates = {
    scope: scope.mode,
    group: scope.mode === 'group' ? scope.groups[0] : null,
    samples: ['sample', 'subset'].includes(scope.mode)
      ? scope.sampleCodes.join(',')
      : null,
    topN: String(topN),
    rankedMode: rankedMode === 'all' ? 'all' : null,
    rankPage: null,
  };
  Object.entries(PARAMETER_FIELDS).forEach(([key, definition]) => {
    updates[definition.queryKey] = parameters[key] == null
      ? null
      : String(parameters[key]);
  });
  return updates;
}
