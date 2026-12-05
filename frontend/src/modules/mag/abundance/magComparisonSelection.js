import { getMagFeatures } from '../api/mag';
import { RANKED_PAGE_SIZE } from '../../../analysis/session/selection/rankedDisplay';

// Chart selection is independent of the paginated result table.
export function getMagComparisonSelection({ limit: rankLimit, offset, ...params }, options) {
  const limit = rankLimit === 0 ? RANKED_PAGE_SIZE : Math.min(RANKED_PAGE_SIZE, rankLimit - offset);
  return getMagFeatures({ ...params, limit, offset, rankLimit }, options);
}
