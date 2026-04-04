import { create } from 'zustand';

export const useAlertStore = create((set, get) => ({
  alerts: [],
  filter: 'all',       // 'all' | 'littering' | 'violence'
  isConnected: false,

  setConnected: (val) => set({ isConnected: val }),

  setFilter: (filter) => set({ filter }),

  addAlert: (alert) =>
    set((state) => ({
      alerts: [alert, ...state.alerts],
    })),

  updateAlert: (alertId, updatedAlert) =>
    set((state) => ({
      alerts: state.alerts.map((a) =>
        (a._id === alertId) ? { ...a, ...updatedAlert } : a
      ),
    })),

  setAlerts: (alerts) => set({ alerts }),

  filteredAlerts: () => {
    const { alerts, filter } = get();
    if (filter === 'all') return alerts;
    return alerts.filter((a) => a.event_type === filter);
  },
}));

/**
 * Standalone hook for computed stats.
 * Computed outside the store to avoid infinite re-render from
 * useSyncExternalStore returning a new object each time.
 */
export function useAlertStats() {
  const alerts = useAlertStore((s) => s.alerts);

  const violence = alerts.filter(a => a.event_type === 'violence').length;
  const littering = alerts.filter(a => a.event_type === 'littering').length;

  const avgConf = alerts.length > 0
    ? alerts.reduce((sum, a) => sum + (a.confidence_score || 0), 0) / alerts.length
    : 0;

  return {
    total: alerts.length,
    violence,
    littering,
    avgConf,
  };
}
