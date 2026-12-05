export function magCatalogSuggestions(rows, { taxa = true } = {}) {
  const names = new Map();
  const entries = rows.map(row => {
    const aliases = Object.entries(row.taxonomy || {}).filter(([key, value]) => ['domain', 'phylum', 'class', 'order', 'family', 'genus', 'species'].includes(key) && value).map(([, value]) => value);
    if (taxa) for (const name of new Set(aliases)) {
      if (!names.has(name)) names.set(name, new Set());
      names.get(name).add(row.magId);
    }
    return { key: `mag:${row.magId}`, value: row.magId, label: row.taxonomy?.species || row.taxonomy?.genus || row.magId,
      detail: row.magId, kind: '代表 MAG', aliases };
  });
  for (const [name, ids] of names) entries.push({ key: `taxon:${name}`, value: name, label: name, kind: '分类', count: ids.size,
    detail: `${ids.size} 个代表 MAG · 分类名称检索` });
  return entries;
}
