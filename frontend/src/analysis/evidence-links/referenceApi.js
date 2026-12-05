import { fetchJson } from '../../shared/api/client';

/** @typedef {import('../../shared/api/client').FetchJsonOptions} FetchJsonOptions */
/** @typedef {Record<string, string | number | null | undefined>} ReferenceParams */

/** @param {ReferenceParams} params */
export function gmrepoSearch(params = {}) {
  const result = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value != null) result.set(key, String(value));
  });
  return result.toString();
}

/** @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../shared/api/generated').components['schemas']['GmrepoCatalogResponse']>} */
export function getGmrepoCatalog(options) {
  return fetchJson('/api/references/gmrepo/catalog', options);
}

/** @param {unknown} body @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../shared/api/generated').components['schemas']['SpeciesMappingResponse']>} */
export function getGmrepoSpeciesMappings(body, options) {
  return fetchJson('/api/references/gmrepo/species-mappings', { ...options, method: 'POST', body });
}

/** @param {ReferenceParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../shared/api/generated').components['schemas']['GmrepoSubjectResponse']>} */
export function getGmrepoMagMapping(params, options) {
  return fetchJson(`/api/references/gmrepo/mag-mapping?${gmrepoSearch(params)}`, options);
}
