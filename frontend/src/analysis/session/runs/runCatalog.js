import { fetchJson } from '../../../shared/api/client';

/** @typedef {import('../../../shared/api/client').FetchJsonOptions} FetchJsonOptions */
/** @typedef {import('../../../shared/api/generated').components['schemas']['AnalysisRunResponse']} AnalysisRun */

/** @param {FetchJsonOptions} [options] @returns {Promise<AnalysisRun[]>} */
export async function listAnalysisRuns(options) {
  const data = await fetchJson('/api/analysis-runs', options);
  if (!Array.isArray(data)) throw new Error('分析运行目录响应格式无效，无法确认可用分析运行。');
  return data;
}
