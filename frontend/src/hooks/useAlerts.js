import { useEffect } from 'react';
import { fetchAlerts } from '../api/alertsApi';
import { useAlertStore } from '../store/alertStore';

export function useAlerts() {
  const setAlerts = useAlertStore((s) => s.setAlerts);

  useEffect(() => {
    fetchAlerts({ limit: 100 })
      .then((data) => setAlerts(data))
      .catch((err) => console.error('[useAlerts] Failed to load history:', err));
  }, []);
}
