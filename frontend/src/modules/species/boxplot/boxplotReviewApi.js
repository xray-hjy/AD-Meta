import { fetchJson } from '../../../shared/api/client';

/**
 * @param {string} runKey
 * @param {string} artifactKey
 * @param {import('../../../shared/api/generated').components['schemas']['BoxplotReviewRequest']} request
 * @param {import('../../../shared/api/client').FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['BoxplotReviewDataResponse']>}
 */
export function getBoxplotReviewData(runKey, artifactKey, request, options = {}) {
  return fetchJson(`/api/analysis-runs/${runKey}/artifacts/${artifactKey}/projections/boxplot/review-data`,
    { timeoutMs: 120_000, ...options, method: 'POST', body: request });
}
