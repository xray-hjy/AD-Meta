import { fetchJson } from '../../shared/api/client';

/** @typedef {import('../../shared/api/generated').components['schemas']['DatasetResponse']} Dataset */
/** @typedef {import('../../shared/api/generated').components['schemas']['SummaryResponse']} DatasetSummary */
/** @typedef {import('../../shared/api/generated').components['schemas']['DatasetDescriptionResponse']} DatasetDescription */
/** @typedef {import('../../shared/api/generated').components['schemas']['ChartArtifactResponse']} ChartArtifact */
/** @typedef {import('../../shared/api/client').FetchJsonOptions} FetchJsonOptions */

/** @param {FetchJsonOptions} [options] @returns {Promise<Dataset[]>} */
export async function listDatasets(options) {
  const data = await fetchJson('/api/datasets', options);
  if (!Array.isArray(data)) throw new Error('数据集目录响应格式无效，无法确认已发布数据。');
  return data;
}

/** @param {string} slug @param {FetchJsonOptions} [options] @returns {Promise<DatasetSummary>} */
export function getDatasetSummary(slug, options) {
  return fetchJson(`/api/datasets/${slug}/summary`, options);
}

/** @param {string} slug @param {string} revision @param {FetchJsonOptions} [options] @returns {Promise<DatasetDescription>} */
export function getDatasetDescription(slug, revision, options) {
  return fetchJson(`/api/datasets/${slug}/revisions/${revision}/description`, options);
}

/**
 * Read a chart from the dataset's published version. Run-bound projections use
 * the explicit run and artifact keys in the session API.
 *
 * @param {string} slug
 * @param {string} chartType
 * @param {FetchJsonOptions} [options]
 * @returns {Promise<ChartArtifact>}
 */
export function getPublishedDatasetChart(slug, chartType, options) {
  return fetchJson(`/api/datasets/${slug}/charts/${chartType}`, options);
}
