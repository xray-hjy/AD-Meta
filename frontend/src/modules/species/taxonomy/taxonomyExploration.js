import { escapeTooltipText } from '../../../shared/lib/tooltipHtml';

export function preciseTaxonomy(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return number !== 0 && Math.abs(number) < 0.001 ? number.toExponential(4) : String(Number(number.toPrecision(7)));
}
export const ALL_OTHER = Symbol('all Other branches');

export function taxonomyIndex(tree, { indexMembers = false } = {}) {
  const entries = [];
  const byId = new Map();
  const total = tree.reduce((sum, node) => sum + Number(node.value || 0), 0);
  function visit(nodes, parentId = '', path = [], idPrefix = parentId, hidden = false) {
    return nodes.map((node, index) => {
      const id = `${idPrefix}/${index}:${node.name}`;
      const names = [...path, node.name];
      const entry = { ...node, id, fullPath: names.join(' > '), pathNames: names, parentId,
        originalRatio: total > 0 ? Number(node.value || 0) / total : 0 };
      byId.set(id, entry);
      if (!hidden) entries.push(entry);
      if (node.children?.length) entry.children = visit(node.children, id, names, id, hidden);
      if (indexMembers && node.sourceMembers?.length) {
        entry.sourceMembers = visit(node.sourceMembers, parentId, path, `${id}/members`, true);
      }
      return entry;
    });
  }
  const roots = visit(tree);
  return { roots, byId, entries, total };
}

export function radialTaxonomyModel(indexed, focus, selection) {
  const visible = [];
  function project(nodes, levels, expand) {
    return nodes.flatMap(node => {
      const reveal = expand || node.id === selection;
      if (reveal && node.sourceMembers?.length) return project(node.sourceMembers, Infinity, true);
      visible.push(node);
      // Rendering needs only displayed children. Keep hidden members in the
      // index so SVG updates never have to clone unexpanded subtrees.
      return [{ id: node.id, name: node.name, value: node.value,
        ...(node.sourceMembers?.length ? {
          symbol: 'diamond', symbolSize: 12,
          itemStyle: { color: '#1d65bb', borderColor: '#fff', borderWidth: 1 },
          label: { color: '#1d65bb', fontWeight: 600 },
        } : {}),
        children: levels > 1 && node.children?.length ? project(node.children, levels - 1, expand) : undefined }];
    });
  }
  const all = selection === ALL_OTHER;
  const tree = focus ? project([focus], Infinity, all || (typeof selection === 'string' && focus.id.startsWith(`${selection}/members/`)))[0]
    : { name: '', value: indexed.total, children: project(indexed.roots, all ? Infinity : 3, all) };
  return { tree, visible };
}
export function taxonomySemantics(projection, total) {
  const count = Number(projection?.projection?.sampleCount || 0);
  const relative = projection?.dataSemantics?.abundanceScale === 'relative_abundance';
  return { sampleCount: count, relative, total,
    unit: relative ? '样本相对丰度之和（比例累加，非百分比）' : '源丰度之和（输入单位未声明）',
    valueLabel: relative ? '累计相对丰度（比例）' : '累计源丰度',
    scope: projection?.scope || null };
}
export function taxonomyValueFacts(node, semantics, parentValue) {
  const value = Number(node?.value || 0);
  const mean = semantics.sampleCount > 0
    ? [`所选 ${semantics.sampleCount} 个样本的均值`, `${preciseTaxonomy(value / semantics.sampleCount * (semantics.relative ? 100 : 1))}${semantics.relative ? '%' : '（源单位）'}`]
    : ['所选样本的均值', '—'];
  return [
    [semantics.valueLabel, preciseTaxonomy(value)],
    mean,
    ['占完整范围总和', semantics.total > 0 ? `${preciseTaxonomy(value / semantics.total * 100)}%` : '—'],
    ...(parentValue > 0 ? [['占父级', `${preciseTaxonomy(value / parentValue * 100)}%`]] : []),
  ];
}
export function taxonomyValueLines(node, semantics, parentValue) {
  return taxonomyValueFacts(node, semantics, parentValue).map(([label, value]) => `${label}: ${value}`);
}
export function taxonomyTooltip(params, semantics, entries = new Map()) {
  const node = params.data || {};
  const parent = entries.get(node.parentId);
  const lines = taxonomyValueLines({ ...node, value: node.value ?? params.value }, semantics, parent?.value);
  const merged = Number(node.mergedCount || 0);
  return [`<b>${escapeTooltipText(node.label || params.name || node.name || '')}</b>`,
    escapeTooltipText(node.fullPath || (params.treePathInfo || []).map(item => item.name).filter(Boolean).join(' > ')),
    ...lines.map(escapeTooltipText), merged ? `合并小分类: ${merged}` : null,
    node.isMergedPhyla ? '旭日图展示合并；可点击查看成员' : merged ? '展示合并节点，可在详情查看成员' : null,
  ].filter(Boolean).join('<br/>');
}
export function withoutTaxonomyLabels(value) {
  if (Array.isArray(value)) return value.map(withoutTaxonomyLabels);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    (key === 'label' || key === 'upperLabel') && item && typeof item === 'object'
      ? { ...item, show: false } : withoutTaxonomyLabels(item)]));
}
