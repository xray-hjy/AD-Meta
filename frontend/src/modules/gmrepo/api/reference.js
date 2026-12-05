import { fetchJson } from '../../../shared/api/client';
import { gmrepoSearch as search } from '../../../analysis/evidence-links/referenceApi';

/** @typedef {import('../../../shared/api/client').FetchJsonOptions} FetchJsonOptions */
/** @typedef {import('../../../analysis/evidence-links/referenceApi').ReferenceParams} ReferenceParams */

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['GmrepoOverviewResponse']>} */
export function getGmrepoOverview(params, options) {
  return fetchJson(`/api/references/gmrepo/overview?${search(params)}`, options);
}

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['GmrepoGeneraResponse']>} */
export function getGmrepoGenera(params, options) {
  return fetchJson(`/api/references/gmrepo/genera?${search(params)}`, options);
}

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['GmrepoSamplesResponse']>} */
export function getGmrepoSamples(params, options) {
  return fetchJson(`/api/references/gmrepo/samples?${search(params)}`, options);
}

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['GmrepoAuditResponse']>} */
export function getGmrepoAudit(params, options) {
  return fetchJson(`/api/references/gmrepo/audit?${search(params)}`, options);
}

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['GmrepoDistributionResponse']>} */
export function getGmrepoDistribution(params, options) {
  return fetchJson(`/api/references/gmrepo/distribution?${search(params)}`, options);
}

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['GmrepoStatisticsResponse']>} */
export function getGmrepoStatistics(params, options) {
  return fetchJson(`/api/references/gmrepo/statistics?${search(params)}`, options);
}

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['GmrepoResourcesResponse']>} */
export function getGmrepoResources(params, options) {
  return fetchJson(`/api/references/gmrepo/resources?${search(params)}`, options);
}
