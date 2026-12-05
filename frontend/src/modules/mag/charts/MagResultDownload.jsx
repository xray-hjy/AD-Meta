import { useState } from 'react';
import { magDownloadUrl } from '../api/mag';

export default function MagResultDownload({ kind, params, body, children }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const href = magDownloadUrl(kind, params);
  if (!body) return <a className="analysis-button" href={href} download>{children}</a>;

  async function download() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(href, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error('下载失败，请重试。');
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]
        || `ADMeta-MAG-${kind}.${kind === 'provenance' ? 'json' : 'csv'}`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('下载失败，请重试。');
    } finally {
      setLoading(false);
    }
  }

  return <><button type="button" className="analysis-button" onClick={download} disabled={loading}>{loading ? '正在准备下载…' : children}</button>
    {error && <span role="alert">{error}</span>}</>;
}
