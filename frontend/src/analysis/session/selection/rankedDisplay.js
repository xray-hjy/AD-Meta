export const RANKED_DISPLAY_MAX = 10_000;
export const RANKED_PAGE_SIZE = 50;
const SMALL_PRESETS = [10, 20, 30, 50, 100, 200, 500];

export function rankedDisplayOptions(count, smallPresets = SMALL_PRESETS) {
  const available = Number.isInteger(count) ? count : RANKED_DISPLAY_MAX;
  const max = Math.min(RANKED_DISPLAY_MAX, available >= 1000 ? Math.floor(available / 1000) * 1000 : available);
  const thousands = Array.from({ length: Math.floor(max / 1000) }, (_, index) => (index + 1) * 1000);
  const presets = [...smallPresets.filter(value => value <= max), ...thousands];
  return { max, presets: presets.length || !max ? presets : [max] };
}
