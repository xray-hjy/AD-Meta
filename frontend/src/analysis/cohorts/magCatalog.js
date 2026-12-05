import { fetchJson } from '../../shared/api/client';

/** @typedef {import('../../shared/api/client').FetchJsonOptions} FetchJsonOptions */

/** @param {FetchJsonOptions} [options] */
export function getMagDatasets(options) {
  return fetchJson('/api/mag/datasets', options);
}
