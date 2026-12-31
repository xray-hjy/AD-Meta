import { useMemo } from 'react';
import ChartFacetSurface from '../../../shared/charts/facets/ChartFacetSurface';
import { facetBounds } from './boxplotView';

export default function BoxplotFacetSurface({ children, items, width, columns, onOpen }) {
  const facets = useMemo(() => items.map((item, index) => {
    const bounds = facetBounds(index, columns, width, true);
    const label = item.shortName || item.fullName;
    return { id: item.featureId || label, label, item, bounds: { ...bounds, top: bounds.top - 10 } };
  }), [items, columns, width]);
  return <ChartFacetSurface facets={facets} width={width} cardClassName="boxplot-facet-card"
    onExpand={({ item }, trigger) => onOpen(item, trigger)}>
    {children}
  </ChartFacetSurface>;
}
