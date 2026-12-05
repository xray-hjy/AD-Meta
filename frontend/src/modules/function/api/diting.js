import { fetchJson } from '../../../shared/api/client';

/** @typedef {import('../../../shared/api/generated').components['schemas']['FunctionExplorationRequest']} FunctionExplorationRequest */
/** @typedef {Omit<FunctionExplorationRequest, 'kind'> & Partial<Pick<FunctionExplorationRequest, 'kind'>>} ExplorationRequest */

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

/** @param {string} datasetSlug @param {string} datasetRevision */
function ditingRevisionPath(datasetSlug, datasetRevision) {
  return `/api/datasets/${encodeURIComponent(datasetSlug)}/revisions/${encodeURIComponent(datasetRevision)}/diting`;
}

/** @param {string} datasetSlug @param {string} datasetRevision @param {AbortSignal} [signal] */
export function getDitingPathways(datasetSlug, datasetRevision, signal) {
  return fetchJson(`${ditingRevisionPath(datasetSlug, datasetRevision)}/pathways`, { signal });
}

/** @param {string} datasetSlug @param {string} datasetRevision @param {ExplorationRequest} request @param {AbortSignal} [signal] */
export function getDitingExploration(datasetSlug, datasetRevision, request, signal) {
  return fetchJson(`${ditingRevisionPath(datasetSlug, datasetRevision)}/exploration`, {
    method: 'POST', body: request, signal, timeoutMs: 60_000,
  });
}

/** @param {string} datasetSlug @param {string} datasetRevision @param {'pathways' | 'ko'} kind */
export function ditingSourceDownloadUrl(datasetSlug, datasetRevision, kind) {
  return `${API_BASE_URL}${ditingRevisionPath(datasetSlug, datasetRevision)}/download/${kind}`;
}
