import { lab } from 'd3';
import { RESEARCH_PALETTES } from './researchPalettes';

const candidates = [...new Set(RESEARCH_PALETTES.flatMap(palette => palette.colors))]
  .map(hex => ({ hex, color: lab(hex) }));

function distanceSquared(a, b) {
  return (a.l - b.l) ** 2 + (a.a - b.a) ** 2 + (a.b - b.b) ** 2;
}

// Keep the selected scheme first. Extend it with the unused color whose
// nearest assigned neighbor is furthest away in CIELAB.
export function extendCategoricalPalette(seed, count) {
  const colors = [...new Set(seed.map(hex => hex.toLowerCase()))].slice(0, count);
  if (colors.length >= count) return colors;
  const used = new Set(colors);
  const originals = colors.map(hex => lab(hex));
  const remaining = candidates.filter(({ hex }) => !used.has(hex)).map(({ hex, color }) => ({
    hex, color, distance: Math.min(...originals.map(original => distanceSquared(original, color))),
  }));
  while (colors.length < count && remaining.length) {
    const index = remaining.reduce((best, candidate, i) => candidate.distance > remaining[best].distance ? i : best, 0);
    const [next] = remaining.splice(index, 1);
    colors.push(next.hex);
    used.add(next.hex);
    for (const candidate of remaining) {
      candidate.distance = Math.min(candidate.distance, distanceSquared(candidate.color, next.color));
    }
  }
  // A deterministic RGB sequence covers catalogs larger than the curated pool.
  for (let i = 0; colors.length < count; i += 1) {
    const hex = `#${((i * 0x9e3779) & 0xffffff).toString(16).padStart(6, '0')}`;
    if (!used.has(hex)) { colors.push(hex); used.add(hex); }
  }
  return colors;
}
