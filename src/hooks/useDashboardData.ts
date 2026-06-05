import { useState, useEffect, useMemo, useCallback } from 'react';
import type { Fragen, Antworten } from '@/types/app';
import { LivingAppsService } from '@/services/livingAppsService';

export function useDashboardData() {
  const [fragen, setFragen] = useState<Fragen[]>([]);
  const [antworten, setAntworten] = useState<Antworten[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchAll = useCallback(async () => {
    setError(null);
    try {
      const [fragenData, antwortenData] = await Promise.all([
        LivingAppsService.getFragen(),
        LivingAppsService.getAntworten(),
      ]);
      setFragen(fragenData);
      setAntworten(antwortenData);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Fehler beim Laden der Daten'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Silent background refresh (no loading state change → no flicker)
  useEffect(() => {
    async function silentRefresh() {
      try {
        const [fragenData, antwortenData] = await Promise.all([
          LivingAppsService.getFragen(),
          LivingAppsService.getAntworten(),
        ]);
        setFragen(fragenData);
        setAntworten(antwortenData);
      } catch {
        // silently ignore — stale data is better than no data
      }
    }
    function handleRefresh() { void silentRefresh(); }
    window.addEventListener('dashboard-refresh', handleRefresh);
    return () => window.removeEventListener('dashboard-refresh', handleRefresh);
  }, []);

  const fragenMap = useMemo(() => {
    const m = new Map<string, Fragen>();
    fragen.forEach(r => m.set(r.record_id, r));
    return m;
  }, [fragen]);

  return { fragen, setFragen, antworten, setAntworten, loading, error, fetchAll, fragenMap };
}