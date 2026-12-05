import { fetchJson } from '../../../shared/api/client';
import { gmrepoSearch as search } from '../../../analysis/evidence-links/referenceApi';

/** @typedef {import('../../../shared/api/client').FetchJsonOptions} FetchJsonOptions */
/** @typedef {import('../../../analysis/evidence-links/referenceApi').ReferenceParams} ReferenceParams */

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['GmrepoEvidenceResponse']>} */
export function getGmrepoEvidence(params, options) {
  return fetchJson(`/api/references/gmrepo/evidence?${search(params)}`, options);
}

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['GmrepoSubjectResponse']>} */
export function resolveGmrepoSubject(params, options) {
  return fetchJson(`/api/references/gmrepo/resolve-subject?${search(params)}`, options);
}

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['GmrepoEvaluationResponse']>} */
export function getGmrepoEvaluation(params, options) {
  return fetchJson(`/api/references/gmrepo/evidence-summary?${search(params)}`, options);
}

/** @param {ReferenceParams} params */
export function gmrepoReportUrl(params) {
  const fixed = { ...params };
  if (fixed.evaluationId) delete fixed.revision;
  return `${import.meta.env.VITE_API_BASE_URL || ''}/api/references/gmrepo/report?${search(fixed)}`;
}

/** @param {string} evaluationId @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['GmrepoEvaluationPackageResponse']>} */
export function getGmrepoEvaluationPackage(evaluationId, options) {
  return fetchJson(`/api/references/gmrepo/evaluation-package?${search({ evaluationId })}`, options);
}

/** @param {string} evaluationId */
export function gmrepoReplayUrl(evaluationId) {
  return `${import.meta.env.VITE_API_BASE_URL || ''}/api/references/gmrepo/recompute-package?${search({ evaluationId })}`;
}
