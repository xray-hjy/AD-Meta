import { fetchJson } from '../../../shared/api/client';

/** @typedef {import('../../../shared/api/client').FetchJsonOptions} FetchJsonOptions */
/** @typedef {import('../../../shared/api/generated').components['schemas']['ProjectionAuditRequest']} ProjectionAuditRequest */
/** @typedef {import('../../../shared/api/generated').components['schemas']['ProjectionAuditResponse']} ProjectionAuditResponse */
/** @typedef {import('../../../shared/api/generated').components['schemas']['ProjectionAuditMetadataResponse']} ProjectionAuditMetadataResponse */
/** @typedef {import('../../../shared/api/generated').components['schemas']['ProjectionAuditOptionsResponse']} ProjectionAuditOptionsResponse */
/** @typedef {import('../../../shared/api/generated').components['schemas']['ProjectionAuditRowsResponse']} ProjectionAuditRowsResponse */
/** @typedef {FetchJsonOptions & {query?: string, limit?: number, offset?: number}} AuditOptionListOptions */

/**
 * @param {string} runKey
 * @param {string} artifactKey
 * @param {string} projectionKind
 * @param {ProjectionAuditRequest} request
 * @param {FetchJsonOptions} [options]
 * @returns {Promise<ProjectionAuditResponse>}
 */
export function getProjectionAudit(runKey, artifactKey, projectionKind, request, options = {}) {
  return fetchJson(
    `/api/analysis-runs/${runKey}/artifacts/${artifactKey}/projection-audits/${projectionKind}`,
    { timeoutMs: 120_000, ...options, method: 'POST', body: request }
  );
}

/**
 * @param {string} runKey
 * @param {string} artifactKey
 * @param {string} projectionKind
 * @param {ProjectionAuditRequest} request
 * @param {FetchJsonOptions} [options]
 * @returns {Promise<ProjectionAuditMetadataResponse>}
 */
export function getProjectionAuditMetadata(
  runKey,
  artifactKey,
  projectionKind,
  request,
  options = {},
) {
  return fetchJson(
    `/api/analysis-runs/${runKey}/artifacts/${artifactKey}/projection-audits/${projectionKind}/metadata`,
    { timeoutMs: 120_000, ...options, method: 'POST', body: request },
  );
}

/**
 * @param {string} runKey
 * @param {string} artifactKey
 * @param {string} projectionKind
 * @param {string} field
 * @param {ProjectionAuditRequest} request
 * @param {AuditOptionListOptions} [options]
 * @returns {Promise<ProjectionAuditOptionsResponse>}
 */
export function getProjectionAuditOptions(
  runKey,
  artifactKey,
  projectionKind,
  field,
  request,
  { query = '', limit = 500, offset = 0, ...options } = {},
) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (query) params.set('query', query);
  if (offset) params.set('offset', String(offset));
  return fetchJson(
    `/api/analysis-runs/${runKey}/artifacts/${artifactKey}/projection-audits/${projectionKind}/options/${field}?${params}`,
    { timeoutMs: 120_000, ...options, method: 'POST', body: request },
  );
}

/**
 * @param {string} runKey
 * @param {string} artifactKey
 * @param {string} projectionKind
 * @param {ProjectionAuditRequest} request
 * @param {FetchJsonOptions} [options]
 * @returns {Promise<ProjectionAuditRowsResponse>}
 */
export function getProjectionAuditRows(
  runKey,
  artifactKey,
  projectionKind,
  request,
  options = {},
) {
  return fetchJson(
    `/api/analysis-runs/${runKey}/artifacts/${artifactKey}/projection-audits/${projectionKind}/rows`,
    { timeoutMs: 120_000, ...options, method: 'POST', body: request },
  );
}
