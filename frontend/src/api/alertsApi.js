import axios from 'axios';

const BASE = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';

// Add this header to bypass Ngrok's anti-phishing warning page on free tier
axios.defaults.headers.common['ngrok-skip-browser-warning'] = 'true';

export async function fetchAlerts(params = {}) {
  const { data } = await axios.get(`${BASE}/api/alerts`, { params });
  return data;
}

export async function fetchStats() {
  const { data } = await axios.get(`${BASE}/api/alerts/stats`);
  return data;
}
