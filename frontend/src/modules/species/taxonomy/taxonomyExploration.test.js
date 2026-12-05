import { ALL_OTHER, radialTaxonomyModel, taxonomyIndex, taxonomySemantics, taxonomyTooltip, withoutTaxonomyLabels } from './taxonomyExploration';

test('hiding labels preserves source names, node values and option functions', () => {
  const formatter = () => 'label';
  const source = { series: [{ label: { show: true, formatter }, levels: [{ upperLabel: { show: true } }],
    data: [{ name: 'id', label: 'Firmicutes', value: 185 }], emphasis: { label: { show: true } } }] };
  const hidden = withoutTaxonomyLabels(source).series[0];
  expect(hidden.label).toEqual({ show: false, formatter });
  expect(hidden.data).toEqual(source.series[0].data);
  expect(hidden.levels[0].upperLabel.show).toBe(false);
  expect(hidden.emphasis.label.show).toBe(false);
  expect(source.series[0].label.show).toBe(true);
});

test('equal names in different branches retain distinct ids and complete parent paths', () => {
  const index = taxonomyIndex([{ name: 'A', value: 4, children: [{ name: 'Same', value: 4 }] }, { name: 'B', value: 6, children: [{ name: 'Same', value: 6 }] }]);
  expect(index.entries.filter(node => node.name === 'Same')).toHaveLength(2);
  expect(new Set(index.entries.map(node => node.id)).size).toBe(4);
  expect(index.total).toBe(10);
  expect(index.entries[1].fullPath).toBe('A > Same');
  expect(index.byId.get(index.entries[1].parentId).name).toBe('A');
});

test('185 is a sum of sample fractions, not 185 percent; tooltip provides explicit denominators', () => {
  const semantics = taxonomySemantics({ projection: { sampleCount: 185 }, dataSemantics: { abundanceScale: 'relative_abundance' } }, 185);
  const tooltip = taxonomyTooltip({ name: '<img>', value: 185, data: { value: 185, name: '<img>' } }, semantics);
  expect(tooltip).toContain('累计相对丰度（比例）: 185');
  expect(tooltip).toContain('185 个样本的均值: 100%');
  expect(tooltip).toContain('占完整范围总和: 100%');
  expect(tooltip).toContain('&lt;img&gt;');
  expect(tooltip).not.toContain('<img>');
  expect(tooltip).not.toContain('185%');
});

test('radial Other expansion replaces only the requested aggregate with the true lineages and values', () => {
  const other = (...sourceMembers) => ({
    name: 'Other classes', value: sourceMembers.reduce((sum, node) => sum + node.value, 0), sourceMembers,
  });
  const indexed = taxonomyIndex([
    { name: 'A', value: 9, children: [{ name: 'Common', value: 6 }, other({ name: 'Rare', value: 3,
      children: [{ name: 'Other genera', value: 3, sourceMembers: [{ name: 'Deep', value: 3 }] }] })] },
    { name: 'B', value: 4, children: [other({ name: 'Rare', value: 4 })] },
  ], { indexMembers: true });
  const [a, b] = indexed.roots;
  const group = a.children[1];
  const hidden = group.sourceMembers[0];
  const collapsed = radialTaxonomyModel(indexed, null, null);
  expect(collapsed.visible).not.toContain(hidden);
  const single = radialTaxonomyModel(indexed, null, group.id);
  expect(single.tree.children[0].children.map(node => [node.name, node.value])).toEqual([['Common', 6], ['Rare', 3]]);
  expect(single.visible.find(node => node.id === hidden.id)).toMatchObject({ parentId: a.id, fullPath: 'A > Rare', originalRatio: 3 / 13 });
  expect(single.tree.children[0].children[1].children[0].name).toBe('Deep');
  expect(single.tree.children[1].children[0].name).toBe('Other classes');
  expect(radialTaxonomyModel(indexed, hidden, group.id).tree.children[0].name).toBe('Deep');
  const all = radialTaxonomyModel(indexed, null, ALL_OTHER);
  expect(all.tree.value).toBe(13);
  const otherRare = all.visible.find(node => node.id === b.children[0].sourceMembers[0].id);
  expect(otherRare).toMatchObject({ parentId: b.id, fullPath: 'B > Rare', value: 4 });
  expect(otherRare.id).not.toBe(hidden.id);
});

test('unverified units and tiny values never become false percentages or zeroes', () => {
  const tooltip = taxonomyTooltip({ data: { value: 1e-10 } }, taxonomySemantics(null, 10));
  expect(tooltip).toContain('累计源丰度: 1.0000e-10');
  expect(tooltip).toContain('所选样本的均值: —');
});
