import { fetchJson } from '../../../shared/api/client';

/**
 * @param {string} dataset
 * @param {import('../../../shared/api/client').FetchJsonOptions} [options]
 */
export function getMagReleases(dataset, options) {
  return fetchJson(`/api/mag/datasets/${encodeURIComponent(dataset)}/releases`, options);
}
