import { fetchJson } from '../../../shared/api/client';

/** @typedef {import('../../../shared/api/client').FetchJsonOptions} FetchJsonOptions */
/** @typedef {import('../../../shared/api/generated').components['schemas']['AbundanceProjectionRequest']} AbundanceProjectionRequest */
/** @typedef {import('../../../shared/api/generated').components['schemas']['AbundanceProjectionResponse']} AbundanceProjectionResponse */
/** @typedef {import('../../../shared/api/generated').components['schemas']['ChartProjectionRequest']} ChartProjectionRequest */
/** @typedef {import('../../../shared/api/generated').components['schemas']['ChartProjectionResponse']} ChartProjectionResponse */

/**
 * @param {string} runKey
 * @param {string} artifactKey
 * @param {AbundanceProjectionRequest} request
 * @param {FetchJsonOptions} [options]
 * @returns {Promise<AbundanceProjectionResponse>}
 */
export function projectAbundance(runKey, artifactKey, request, options = {}) {
  return fetchJson(
    `/api/analysis-runs/${runKey}/artifacts/${artifactKey}/projections/abundance`,
    { ...options, method: 'POST', body: request }
  );
}

/**
 * @param {string} runKey
 * @param {string} artifactKey
 * @param {string} projectionKind
 * @param {ChartProjectionRequest} request
 * @param {FetchJsonOptions} [options]
 * @returns {Promise<ChartProjectionResponse>}
 */
export function projectChart(runKey, artifactKey, projectionKind, request, options = {}) {
  return fetchJson(
    `/api/analysis-runs/${runKey}/artifacts/${artifactKey}/projections/${projectionKind}`,
    { timeoutMs: 120_000, ...options, method: 'POST', body: request }
  );
}
