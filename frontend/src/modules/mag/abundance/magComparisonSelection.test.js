import { vi } from 'vitest';
import { getMagFeatures } from '../api/mag';
import { getMagComparisonSelection } from './magComparisonSelection';

vi.mock('../api/mag', () => ({ getMagFeatures: vi.fn() }));

test.each([[0, 850, 50], [365, 350, 15], [20, 0, 20]])(
  'requests only the visible batch for limit %i at offset %i',
  async (rankLimit, offset, limit) => {
    getMagFeatures.mockClear();
    const options = { signal: new AbortController().signal };
    const scope = { query: 'MAG', sortBy: 'adMeanPercent', gender: 'F', revision: 'fixed' };
    const page = { items: [{ magId: 'MAG_A' }], total: 872 };
    getMagFeatures.mockResolvedValue(page);
    await expect(getMagComparisonSelection({ ...scope, limit: rankLimit, offset }, options)).resolves.toBe(page);
    expect(getMagFeatures).toHaveBeenCalledExactlyOnceWith({ ...scope, rankLimit, limit, offset }, options);
  }
);
