import { fetchJson } from '../../../shared/api/client';

/** @typedef {import('../../../shared/api/client').FetchJsonOptions} FetchJsonOptions */
/** @param {string} runKey @param {string} artifactKey @param {Record<string, string | number>} params */
function resultPath(runKey, artifactKey, params) {
  const search = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]));
  return `/api/analysis-runs/${encodeURIComponent(runKey)}/artifacts/${encodeURIComponent(artifactKey)}/results?${search}`;
}

/** @param {string} runKey @param {string} artifactKey @param {Record<string, string | number>} params
 * @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['CompleteResultPageResponse']>} */
export function getCompleteResults(runKey, artifactKey, params, options) {
  // The full artifact query counts and sorts stored rows, unlike a reduced chart.
  return fetchJson(resultPath(runKey, artifactKey, params), { timeoutMs: 60_000, ...options });
}

/** @param {string} runKey @param {string} artifactKey @param {Record<string, string | number>} params */
export function completeResultsDownloadUrl(runKey, artifactKey, params) {
  const { limit: _limit, offset: _offset, ...filters } = params;
  return `${import.meta.env.VITE_API_BASE_URL || ''}${resultPath(runKey, artifactKey, filters).replace('/results?', '/results/download?')}`;
}
