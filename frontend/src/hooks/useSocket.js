import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { useAlertStore } from '../store/alertStore';

let socket = null;

export function useSocket() {
  const addAlert = useAlertStore((s) => s.addAlert);
  const setConnected = useAlertStore((s) => s.setConnected);
  const updateAlert = useAlertStore((s) => s.updateAlert);

  useEffect(() => {
    const SOCKET_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';
    socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'], // Prioritize websocket to bypass ngrok's HTTP warning
      extraHeaders: {
        'ngrok-skip-browser-warning': 'true'
      }
    });

    socket.on('connect', () => {
      console.log('[socket] Connected:', socket.id);
      setConnected(true);
    });

    socket.on('disconnect', () => {
      console.log('[socket] Disconnected');
      setConnected(false);
    });

    socket.on('new_alert', (alert) => {
      console.log('[socket] New alert received:', alert.event_type);
      addAlert(alert);
    });

    socket.on('analysis_update', (data) => {
      console.log('[socket] Analysis update:', data.alertId, data.status);
      if (data.status === 'completed' && data.alert) {
        updateAlert(data.alertId, data.alert);
      }
    });

    return () => {
      socket.disconnect();
      socket = null;
    };
  }, []); // Connect once on mount
}
