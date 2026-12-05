export function isCoDetected(point) {
  return point.speciesValue > 0 && point.koValue > 0;
}

function averageRanks(points, field) {
  const sorted = [...points].sort((left, right) => left[field] - right[field]);
  const ranks = new Map();
  for (let start = 0; start < sorted.length;) {
    let end = start + 1;
    while (end < sorted.length && sorted[start][field] === sorted[end][field]) end += 1;
    const rank = (start + 1 + end) / 2;
    for (let index = start; index < end; index += 1) ranks.set(sorted[index].sampleCode, rank);
    start = end;
  }
  return ranks;
}

export function buildPairScatter(points, { ranked, log, detectedOnly }) {
  const selected = detectedOnly ? points.filter(isCoDetected) : points;
  const scale = log ? value => Math.log1p(value) * Math.LOG10E : value => value;
  // Rank against the full sample scope, even when the scatter only shows co-detected samples.
  const speciesRanks = ranked ? averageRanks(points, 'speciesValue') : null;
  const koRanks = ranked ? averageRanks(points, 'koValue') : null;
  const coordinates = new Map();
  const entries = selected.map(point => {
    const x = ranked ? speciesRanks.get(point.sampleCode) : scale(point.speciesValue);
    const y = ranked ? koRanks.get(point.sampleCode) : scale(point.koValue);
    const key = `${x},${y}`;
    const overlap = coordinates.get(key) || { AD: 0, NC: 0 };
    overlap[point.group] += 1;
    coordinates.set(key, overlap);
    return { point, value: [x, y, point.sampleCode], overlap };
  });
  return { entries, coordinateCount: coordinates.size, detectedOnly };
}
