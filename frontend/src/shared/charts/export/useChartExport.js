import { useCallback, useRef, useState } from 'react';

export default function useChartExport() {
  const pending = useRef(false);
  const [status, setStatus] = useState('idle');
  const runExport = useCallback(async task => {
    if (pending.current) return;
    pending.current = true;
    setStatus('exporting');
    try {
      setStatus(await task() ? 'success' : 'error');
    } catch {
      setStatus('error');
    } finally {
      pending.current = false;
    }
  }, []);
  return { status, exporting: status === 'exporting', runExport };
}
