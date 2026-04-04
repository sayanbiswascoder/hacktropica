import axios from 'axios';

const BASE = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';

export async function fetchAlerts(params = {}) {
  const { data } = await axios.get(`${BASE}/api/alerts`, { params });
  return data;
}

export async function fetchStats() {
  const { data } = await axios.get(`${BASE}/api/alerts/stats`);
  return data;
}
