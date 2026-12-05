import { fetchJson } from '../../../shared/api/client';

/** @typedef {import('../../../shared/api/client').FetchJsonOptions} FetchJsonOptions */
/** @typedef {import('../../../shared/api/generated').components['schemas']['AnalysisSamplePageResponse']} AnalysisSamplePage */
/** @typedef {import('../../../shared/api/generated').components['schemas']['AnalysisFeaturePageResponse']} AnalysisFeaturePage */
/** @typedef {import('../../../shared/api/generated').components['schemas']['ScopedSampleRequest']} ScopedSampleRequest */
/** @typedef {import('../../../shared/api/generated').components['schemas']['ScopedFeatureRequest']} ScopedFeatureRequest */
/** @typedef {FetchJsonOptions & {artifactKey?: string, phenotype?: string, query?: string, limit?: number, offset?: number}} SampleListOptions */

/**
 * @param {string} runKey
 * @param {SampleListOptions} [options]
 * @returns {Promise<AnalysisSamplePage>}
 */
export function listAnalysisSamples(runKey, {
  artifactKey,
  phenotype,
  query,
  limit = 500,
  offset = 0,
  signal,
} = {}) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (artifactKey) params.set('artifactKey', artifactKey);
  if (phenotype) params.set('phenotype', phenotype);
  if (query) params.set('query', query);
  return fetchJson(`/api/analysis-runs/${runKey}/samples?${params}`, { signal });
}

/**
 * @param {string} runKey
 * @param {string} artifactKey
 * @param {ScopedSampleRequest} request
 * @param {FetchJsonOptions} [options]
 * @returns {Promise<AnalysisSamplePage>}
 */
export function listScopedAnalysisSamples(runKey, artifactKey, request, options = {}) {
  return fetchJson(
    `/api/analysis-runs/${runKey}/artifacts/${artifactKey}/samples/query`,
    { ...options, method: 'POST', body: request }
  );
}

/**
 * Query the complete feature catalog for one artifact and sample scope.
 * Empty queries return abundance-ranked features; text queries search the
 * complete catalog rather than filtering a browser-side preview.
 *
 * @param {string} runKey
 * @param {string} artifactKey
 * @param {ScopedFeatureRequest} request
 * @param {FetchJsonOptions} [options]
 * @returns {Promise<AnalysisFeaturePage>}
 */
export function listScopedAnalysisFeatures(runKey, artifactKey, request, options = {}) {
  return fetchJson(
    `/api/analysis-runs/${runKey}/artifacts/${artifactKey}/features/query`,
    { ...options, method: 'POST', body: request }
  );
}
