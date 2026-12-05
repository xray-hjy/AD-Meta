import { getMagFunctions } from '../mag/api/mag';

const LIMIT = 1000;

export async function loadJointMagCarriers(params, signal) {
  const load = offset => getMagFunctions('carriers', { ...params, sortBy: 'geneCount', limit: LIMIT, offset }, { signal });
  const first = await load(0);
  const items = [...first.items];
  while (items.length < first.total) {
    const next = await load(items.length);
    if (!next.items.length || next.offset !== items.length || next.total !== first.total) {
      throw new Error('MAG 结果范围发生变化，请重试。');
    }
    items.push(...next.items);
  }
  return { ...first, items };
}

export const formatMagQuality = value => Number.isFinite(value) ? `${value.toFixed(1)}%` : '—';
export const shortCarrierLabel = id => id.replace(/^(CRR\d+)__\1_cleanbin_0*(\d+)$/, '$1 · $2');
