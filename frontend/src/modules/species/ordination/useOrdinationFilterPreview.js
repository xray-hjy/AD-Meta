import { useEffect, useState } from 'react';
import { fetchJson } from '../../../shared/api/client';

export default function useOrdinationFilterPreview(runKey, artifactKey, kind, body) {
  const [preview, setPreview] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const path = `/api/analysis-runs/${encodeURIComponent(runKey)}/artifacts/${encodeURIComponent(artifactKey)}/ordinations/${kind}/preview`;
  const previewKey = body && JSON.stringify([path, body, attempt]);

  useEffect(() => {
    if (!body) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await fetchJson(path, { method: 'POST', body: JSON.parse(body), signal: controller.signal });
        if (!controller.signal.aborted) setPreview({ key: previewKey, result });
      } catch (failure) {
        if (!controller.signal.aborted) setPreview({ key: previewKey, error: failure.message || '预览失败' });
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [path, body, previewKey]);

  return {
    preview: preview?.key === previewKey ? preview : null,
    retryPreview: () => setAttempt(previous => previous + 1),
  };
}
