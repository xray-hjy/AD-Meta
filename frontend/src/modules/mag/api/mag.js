import { fetchJson } from '../../../shared/api/client';

/** @param {string} revision @param {FetchJsonOptions} [options] */
export function getMagSources(revision, options) {
  return fetchJson(`/api/mag/sources?${magParams({ revision })}`, options);
}

/** @param {string} module @param {number} index @param {string} revision */
export function magSourceDownloadUrl(module, index, revision) {
  return `${import.meta.env.VITE_API_BASE_URL || ''}/api/mag/sources/${encodeURIComponent(module)}/${index}?${magParams({ revision })}`;
}

/** @param {string} module @param {MagParams} params @param {FetchJsonOptions} [options] */
export function getMagRecords(module, params, options) {
  return fetchJson(`/api/mag/modules/${encodeURIComponent(module)}/records?${magParams(params)}`, options);
}

/** @typedef {import('../../../shared/api/client').FetchJsonOptions} FetchJsonOptions */
/** @typedef {Record<string, string | number | boolean | null | undefined>} MagParams */

/** @param {MagParams} params */
export function magParams(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value != null) search.set(key, String(value));
  });
  return search.toString();
}

/** @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagOverviewResponse']>} */
export function getMagOverview(params, options) {
  // First access validates and loads the complete snapshot; later requests reuse it.
  return fetchJson(`/api/mag/overview?${magParams(params)}`, { timeoutMs: 60_000, ...options });
}

/** @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['RobustnessResponse']>} */
export function getMagRobustness(params, options) {
  return fetchJson(`/api/mag/robustness?${magParams(params)}`, options);
}

/** @param {'associations' | 'sensitivity' | 'methods'} kind @param {string} revision */
export function magRobustnessDownloadUrl(kind, revision) {
  return `${import.meta.env.VITE_API_BASE_URL || ''}/api/mag/robustness/download/${kind}?${magParams({ revision })}`;
}

/** @param {string} resource @param {MagParams} params @param {FetchJsonOptions} [options] @returns {Promise<any>} */
export function getMagFunctions(resource, params, options) {
  const request = magFunctionalRequest(resource, params);
  return fetchJson(request.path, { timeoutMs: 60_000, ...request.options, ...options });
}

/** @param {string} resource @param {MagParams} params */
export function magFunctionalRequest(resource, params = {}) {
  const query = { ...params };
  /** @type {Record<string, string>} */
  const ids = {};
  if (magParams(query).length > 1800) {
    for (const key of ['magIds', 'featureIds']) {
      if (query[key] != null && query[key] !== '') { ids[key] = String(query[key]); delete query[key]; }
    }
  }
  const post = Object.keys(ids).length > 0;
  return { path: `/api/mag/functions/${post ? 'query/' : ''}${resource}?${magParams(query)}`,
    options: post ? { method: 'POST', body: ids } : {}, post };
}

/** @param {string} kind @param {MagParams} params */
export function magFunctionDownloadUrl(kind, params) {
  return `${import.meta.env.VITE_API_BASE_URL || ''}/api/mag/functions/download/${kind}?${magParams(params)}`;
}

/** @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagFeaturePageResponse']>} */
export function getMagFeatures(params, options) {
  return fetchJson(`/api/mag/features?${magParams(params)}`, options);
}

/** @param {MagParams} params @param {string[]} magIds @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagFeaturePageResponse']>} */
export function getMagSelectedFeatures(params, magIds, options) {
  return fetchJson(`/api/mag/features?${magParams(params)}`, { ...options, method: 'POST', body: { magIds } });
}

/** @param {string} magId @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagDistributionResponse']>} */
export function getMagDistribution(magId, params, options) {
  return fetchJson(`/api/mag/features/${encodeURIComponent(magId)}?${magParams(params)}`, options);
}

/** @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagHeatmapResponse']>} */
export function getMagHeatmap(params, options) {
  const request = magHeatmapRequest(params);
  return fetchJson(`/api/mag/heatmap?${request.query}`, { ...request.options, ...options });
}

/** @param {MagParams} params */
export function magHeatmapRequest(params) {
  const query = magParams(params);
  if (query.length <= 1800 || !params.heatmapIds) return { query, options: {} };
  const { heatmapIds, ...filters } = params;
  return { query: magParams(filters), options: { method: 'POST', body: { heatmapIds: String(heatmapIds) } } };
}

/** @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagSamplesResponse']>} */
export function getMagSamples(params, options) {
  return fetchJson(`/api/mag/samples?${magParams(params)}`, options);
}

/** @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagTaxonomyResponse']>} */
export function getMagTaxonomy(params, options) {
  return fetchJson(`/api/mag/taxonomy?${magParams(params)}`, { timeoutMs: 60_000, ...options });
}

/** @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagQualityResponse']>} */
export function getMagQuality(params, options) {
  return fetchJson(`/api/mag/quality?${magParams(params)}`, options);
}

/** @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagCatalogResponse']>} */
export function getMagCatalog(params, options) {
  return fetchJson(`/api/mag/catalog?${magParams(params)}`, options);
}

/** @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagSuggestionsResponse']>} */
export function getMagSuggestions(params, options) {
  return fetchJson(`/api/mag/suggestions?${magParams(params)}`, options);
}

/** @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagLineageClusterPageResponse']>} */
export function getMagLineageClusters(params, options) {
  return fetchJson(`/api/mag/lineage/clusters?${magParams(params)}`, options);
}

/** @param {string} clusterId @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagLineageClusterDetailResponse']>} */
export function getMagLineageCluster(clusterId, params, options) {
  return fetchJson(`/api/mag/lineage/clusters/${encodeURIComponent(clusterId)}?${magParams(params)}`, options);
}

/** @param {string} magId @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagLineageResponse']>} */
export function getMagLineage(magId, params, options) {
  return fetchJson(`/api/mag/lineage/mags/${encodeURIComponent(magId)}?${magParams(params)}`, options);
}

/** @param {MagParams} params @param {FetchJsonOptions} [options]
 * @returns {Promise<import('../../../shared/api/generated').components['schemas']['MagCrosswalkPageResponse']>} */
export function getMagCrosswalk(params, options) {
  return fetchJson(`/api/mag/crosswalk?${magParams(params)}`, options);
}

/** @param {'features' | 'matrix' | 'samples' | 'taxonomy' | 'quality' | 'provenance' | 'lineage' | 'crosswalk' | 'heatmap'} kind @param {MagParams} params */
export function magDownloadUrl(kind, params) {
  return `${import.meta.env.VITE_API_BASE_URL || ''}/api/mag/downloads/${kind}?${magParams(params)}`;
}
