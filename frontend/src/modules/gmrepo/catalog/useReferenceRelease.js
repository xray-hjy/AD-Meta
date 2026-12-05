import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getGmrepoCatalog } from '../../../analysis/evidence-links/referenceApi';
import { referenceParams } from '../referenceNavigation';

export default function useReferenceRelease(params, setParams, enabled = true) {
  const catalog = useQuery({ queryKey: ['gmrepo', 'catalog'], enabled, retry: false,
    queryFn: ({ signal }) => getGmrepoCatalog({ signal }) });
  const current = catalog.data?.provenance;
  const referenceRevision = params.get('revision') || current?.fingerprint || '';
  const referenceProvenance = enabled && current?.fingerprint === referenceRevision ? current : undefined;
  useEffect(() => {
    if (enabled && referenceRevision && !params.has('revision')) {
      setParams(current => referenceParams(current, { revision: referenceRevision }), { replace: true });
    }
  }, [enabled, params, referenceRevision, setParams]);
  return { catalog, referenceRevision, referenceProvenance };
}
