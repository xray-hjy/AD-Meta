import { RANKED_DISPLAY_MAX } from '../session/selection/rankedDisplay';

export const ALL_SCOPES = ['cohort', 'group', 'subset', 'sample'];
export const COMPARISON_SCOPES = ['cohort', 'subset'];

export function rangeControl(label, defaultValue = 20, max = 500, purpose = 'display') {
  return { key: 'topN', label, defaultValue, min: 1, max, input: 'range', purpose };
}

export function selectControl(key, label, defaultValue, options, purpose = 'analysis') {
  return {
    key,
    label,
    defaultValue,
    input: 'select',
    purpose,
    options: options.map(option => (
      option && typeof option === 'object'
        ? { value: option.value, label: option.label }
        : { value: option, label: String(option) }
    )),
  };
}

export function rankedControl(label, defaultValue, legacyMax = 500) {
  return { ...rangeControl(label, defaultValue, RANKED_DISPLAY_MAX), rankedDisplay: true, legacyMax };
}

export function analysisPolicy({
  scopes,
  controls = [],
  featureSelection = null,
  minSamples = 1,
  minPerGroup = 0,
  requirement = '',
  inference = null,
}) {
  return {
    scope: {
      allowed: scopes,
      minSamples,
      minPerGroup,
      requiredGroups: minPerGroup ? ['AD', 'NC'] : [],
      requirement,
    },
    controls,
    featureSelection,
    inference,
  };
}
