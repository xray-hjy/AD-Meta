import { useCallback, useEffect, useMemo, useState } from 'react';

const DEFAULT_SELECTION = Object.freeze({
  mode: 'ranked',
  ranking: 'mean_abundance',
  limit: 30,
  items: Object.freeze([]),
});
export const MAX_PLOTTED_FEATURES = 10_000;
export const EMPTY_FEATURES = Object.freeze([]);

export function getFeaturePool(selection, rankedItems) {
  if (selection.mode !== 'ranked') return selection.items;
  const ids = new Set(rankedItems.map(item => String(item.featureId)));
  return [
    ...rankedItems.map(item => ({ ...item, included: true })),
    ...selection.items.filter(item => !ids.has(String(item.featureId))).map(item => ({ ...item, included: false })),
  ];
}

export function editFeaturePool(selection, rankedItems, edit) {
  return edit({ ...selection, mode: 'explicit', items: getFeaturePool(selection, rankedItems) });
}

function storageKey(runKey, artifactKey, chartKey) {
  return `admeta:feature-selection:${runKey}:${artifactKey}:${chartKey}`;
}

export function addFeatureToPool(selection, feature, limit = MAX_PLOTTED_FEATURES) {
  return addFeaturesToPool(selection, [{ ...feature, included: true }], limit);
}

export function addFeaturesToPool(selection, features, limit = MAX_PLOTTED_FEATURES) {
  const knownIds = new Set(selection.items.map(item => String(item.featureId)));
  let remaining = limit - selection.items.filter(item => item.included !== false).length;
  const additions = [];
  for (const feature of features) {
    const featureId = String(feature.featureId);
    if (knownIds.has(featureId)) continue;
    knownIds.add(featureId);
    const included = feature.included !== false && remaining > 0;
    if (included) remaining -= 1;
    additions.push({ ...feature, featureId, included });
  }
  return additions.length ? { ...selection, mode: 'explicit', items: [...selection.items, ...additions] } : selection;
}

function normalize(value) {
  if (!value || !['ranked', 'explicit'].includes(value.mode)) return { ...DEFAULT_SELECTION };
  const items = Array.isArray(value.items)
    ? value.items
      .filter(item => item?.featureId != null)
      .map(item => ({
        featureId: String(item.featureId),
        fullName: String(item.fullName || item.featureId),
        shortName: String(item.shortName || item.fullName || item.featureId),
        included: item.included !== false,
      }))
    : [];
  return {
    mode: value.mode,
    ranking: 'mean_abundance',
    limit: Number(value.limit) || 30,
    items,
  };
}

function readSavedSelection(key) {
  try {
    return normalize(JSON.parse(window.sessionStorage.getItem(key) || 'null'));
  } catch {
    return DEFAULT_SELECTION;
  }
}

export function readSavedFeaturePool(runKey, artifactKey, chartKey) {
  return readSavedSelection(storageKey(runKey, artifactKey, chartKey)).items;
}

export default function useFeatureSelection(runKey, artifactKey, chartKey, enabled = true, maxSelected = MAX_PLOTTED_FEATURES) {
  const key = useMemo(
    () => enabled && runKey && artifactKey ? storageKey(runKey, artifactKey, chartKey) : '',
    [artifactKey, chartKey, enabled, runKey]
  );
  const [state, setState] = useState(() => ({
    key: '',
    applied: { ...DEFAULT_SELECTION },
    draft: { ...DEFAULT_SELECTION },
  }));

  useEffect(() => {
    if (!key) return;
    const value = readSavedSelection(key);
    setState({ key, applied: value, draft: value });
  }, [key]);

  const update = useCallback(nextOrUpdater => {
    setState(current => {
      if (!key) return current;
      const currentValue = current.key === key ? current.draft : { ...DEFAULT_SELECTION };
      const nextValue = normalize(
        typeof nextOrUpdater === 'function' ? nextOrUpdater(currentValue) : nextOrUpdater
      );
      return {
        key,
        applied: current.key === key ? current.applied : { ...DEFAULT_SELECTION },
        draft: nextValue,
      };
    });
  }, [key]);

  const value = state.key === key ? state.draft : DEFAULT_SELECTION;
  const applied = state.key === key ? state.applied : DEFAULT_SELECTION;
  const ready = !enabled || !key || state.key === key;
  const selectionSignature = useCallback(selection => JSON.stringify({
    mode: selection.mode,
    limit: selection.limit,
    items: selection.items.map(item => ({
      featureId: String(item.featureId),
      included: item.included !== false,
    })),
  }), []);
  const isDirty = selectionSignature(value) !== selectionSignature(applied);
  const dirtyCount = useMemo(() => {
    if (!isDirty) return 0;
    if (value.mode !== applied.mode || value.mode === 'ranked') return 1;
    const draftItems = new Map(value.items.map(item => [
      String(item.featureId),
      item.included !== false,
    ]));
    const appliedItems = new Map(applied.items.map(item => [
      String(item.featureId),
      item.included !== false,
    ]));
    const ids = new Set([...draftItems.keys(), ...appliedItems.keys()]);
    return [...ids].filter(id => (
      !draftItems.has(id)
      || !appliedItems.has(id)
      || draftItems.get(id) !== appliedItems.get(id)
    )).length;
  }, [applied, isDirty, value]);

  const apply = useCallback(() => {
    setState(current => {
      if (!key || current.key !== key) return current;
      const nextValue = normalize(current.draft);
      const count = nextValue.items.filter(item => item.included !== false).length;
      if (nextValue.mode === 'explicit' && (count === 0 || count > maxSelected)) return current;
      window.sessionStorage.setItem(key, JSON.stringify(nextValue));
      return { key, applied: nextValue, draft: nextValue };
    });
  }, [key, maxSelected]);

  const applyRanked = useCallback(() => {
    setState(current => {
      if (!key || current.key !== key) return current;
      const applied = { ...current.applied, mode: 'ranked' };
      const hasDraft = selectionSignature(current.draft) !== selectionSignature(current.applied);
      window.sessionStorage.setItem(key, JSON.stringify(applied));
      return { key, applied, draft: hasDraft ? current.draft : applied };
    });
  }, [key, selectionSignature]);

  const reset = useCallback(() => {
    setState(current => (
      !key || current.key !== key
        ? current
        : { ...current, draft: current.applied }
    ));
  }, [key]);

  const request = useMemo(() => (
    applied.mode === 'explicit' && applied.items.some(item => item.included !== false)
      ? {
        mode: 'explicit',
        ranking: 'mean_abundance',
        limit: applied.items.filter(item => item.included !== false).length,
        featureIds: applied.items
          .filter(item => item.included !== false)
          .map(item => String(item.featureId)),
      }
      : { mode: 'ranked', ranking: 'mean_abundance', limit: applied.limit, featureIds: [] }
  ), [applied]);

  return {
    value,
    applied,
    request,
    update,
    apply,
    applyRanked,
    reset,
    isDirty,
    dirtyCount,
    ready,
  };
}
