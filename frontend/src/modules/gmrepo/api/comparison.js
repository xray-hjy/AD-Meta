import { fetchJson } from '../../../shared/api/client';
import { gmrepoSearch as search } from '../../../analysis/evidence-links/referenceApi';

/** @typedef {import('../../../shared/api/client').FetchJsonOptions} FetchJsonOptions */
/** @typedef {import('../../../analysis/evidence-links/referenceApi').ReferenceParams} ReferenceParams */

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options] @returns {Promise<any>} */
export function getGmrepoComparisonCatalog(params, options) {
  return fetchJson(`/api/references/gmrepo/comparison-catalog?${search(params)}`, { timeoutMs: 60000, ...options });
}

/** @param {ReferenceParams} params @param {unknown} body @param {FetchJsonOptions} [options] @returns {Promise<any>} */
export function createGmrepoComparison(params, body, options) {
  return fetchJson(`/api/references/gmrepo/candidate-comparison?${search(params)}`, { timeoutMs: 60000, ...options, method: 'POST', body });
}

/** @param {string} evaluationId */
export function gmrepoCandidateReportUrl(evaluationId) {
  return `${import.meta.env.VITE_API_BASE_URL || ''}/api/references/gmrepo/candidate-report?${search({ evaluationId })}`;
}
