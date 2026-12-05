import { expect, test, vi } from 'vitest';
import { getMagFunctions } from '../mag/api/mag';
import { loadJointMagCarriers } from './jointMagCarriers';

vi.mock('../mag/api/mag', () => ({ getMagFunctions: vi.fn() }));

test('loads beyond the API limit in the original global ranking', async () => {
  const items = Array.from({ length: 1001 }, (_, index) => ({ magId: `mag-${index}`, geneCount: 1001 - index }));
  const params = { dataset: 'catalog', revision: 'release', featureId: 'K00001' };
  const { signal } = new AbortController();
  getMagFunctions.mockResolvedValueOnce({ items: items.slice(0, 1000), offset: 0, total: 1001, testFamily: 1200 })
    .mockResolvedValueOnce({ items: items.slice(1000), offset: 1000, total: 1001 });

  await expect(loadJointMagCarriers(params, signal)).resolves.toMatchObject({ items, total: 1001, testFamily: 1200 });
  expect(getMagFunctions).toHaveBeenNthCalledWith(1, 'carriers', { ...params, limit: 1000, offset: 0, sortBy: 'geneCount' }, { signal });
  expect(getMagFunctions).toHaveBeenNthCalledWith(2, 'carriers', { ...params, limit: 1000, offset: 1000, sortBy: 'geneCount' }, { signal });
});
