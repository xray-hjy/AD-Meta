export const TAXONOMY_SANKEY_ID = 'taxonomy-sankey';

// Give every lineage a contiguous span across the flow direction. Descendants
// keep the same order across ranks, including aggregates that end early.
export function layoutTaxonomySankey(model) {
  model.eachSeriesByType('sankey', series => {
    if (series.id !== TAXONOMY_SANKEY_ID) return;
    const { nodes } = series.getGraph();
    const roots = nodes.filter(node => !node.inEdges.length);
    const terminalCount = nodes.filter(node => !node.outEdges.length).length;
    const total = roots.reduce((sum, node) => sum + node.getLayout().value, 0);
    if (total <= 0 || nodes.some(node => node.inEdges.length > 1)) return;

    const { height, width } = series.layoutInfo;
    const vertical = series.get('orient') === 'vertical';
    const flowLength = vertical ? height : width;
    const crossLength = vertical ? width : height;
    const lastRank = nodes.reduce((max, node) => Math.max(max, node.getLayout().depth), 0);
    const nodeWidth = series.get('nodeWidth');
    const gaps = Math.max(1, terminalCount - 1);
    const spacing = series.get('taxonomyReadingSpacing') ?? 1;
    const gap = Math.min(series.get('nodeGap'), crossLength * 0.33 / gaps) * spacing;
    const scale = (crossLength - (terminalCount - 1) * gap) / total;
    let cursor = 0;

    function place(node) {
      const { value, depth } = node.getLayout();
      const thickness = value * scale;
      const start = cursor;
      let outgoing = 0;
      for (const edge of [...node.outEdges].sort((a, b) => a.node2.dataIndex - b.node2.dataIndex)) {
        place(edge.node2);
        const edgeThickness = edge.getValue() * scale;
        edge.setLayout({ dy: edgeThickness, sy: outgoing, ty: 0 });
        outgoing += edgeThickness;
      }
      if (!node.outEdges.length) cursor += thickness + gap;
      const cross = (start + cursor - gap - thickness) / 2;
      const flow = lastRank ? depth * (flowLength - nodeWidth) / lastRank : 0;
      node.setLayout(vertical
        ? { x: cross, y: flow, dx: thickness, dy: nodeWidth }
        : { x: flow, y: cross, dx: nodeWidth, dy: thickness }, true);
    }

    roots.forEach(place);
  });
}
