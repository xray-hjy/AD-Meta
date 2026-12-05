import { fetchJson } from '../../../shared/api/client';
import { matchSuggestions } from '../../../shared/ui/selection/entitySuggestions';

export const WGS_LEVELS = { genus: '属', species: '物种' };

export async function getWgsCatalog({ signal }) {
  const limit = 1000;
  const getPage = offset => fetchJson(`/api/references/gmrepo/wgs-reference?${new URLSearchParams({ level: 'all', limit, offset })}`, { signal });
  const catalog = await getPage(0);
  const items = [...catalog.items];
  while (items.length < catalog.total) {
    const page = await getPage(items.length);
    if (page.fingerprint !== catalog.fingerprint || !page.items.length) throw new Error('对象目录已更新，请重试。');
    items.push(...page.items);
  }
  return { ...catalog, items };
}

export function wgsEntries(items) {
  return items.map(item => {
    const clade = item.clade.split('|');
    const genusPath = clade.slice(0, clade.findIndex(rank => rank.startsWith('g__')) + 1).join('|');
    const names = clade.map(rank => rank.replace(/^[a-z]__/, '').replaceAll('_', ' '));
    return { key: `${item.name}:${item.featureId}`, value: item.featureId, label: item.name, kind: WGS_LEVELS[item.level],
      level: item.level, detail: names.slice(0, -1).slice(-2).join(' › ') || item.featureId,
      taxonomy: names.join(' › '), genusPath };
  });
}

export function findWgsEntries(entries, query, includeTaxonomy = false) {
  if (!query.trim()) return entries;
  const searchable = includeTaxonomy ? entries.map(entry => ({ ...entry, aliases: [entry.taxonomy] })) : entries;
  return matchSuggestions(searchable, query, searchable.length).items;
}

export function wgsSuggestions(matches, query) {
  const normalize = value => value.normalize('NFKC').trim().toLocaleLowerCase();
  const prefix = normalize(query);
  const startingMatches = matches.filter(entry => [entry.label, entry.value].some(value => normalize(value).startsWith(prefix)));
  return startingMatches.length ? startingMatches : matches;
}
