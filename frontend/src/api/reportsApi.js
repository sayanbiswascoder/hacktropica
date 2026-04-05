import axios from 'axios';

const BASE = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';

// Add this header to bypass Ngrok's anti-phishing warning page on free tier
axios.defaults.headers.common['ngrok-skip-browser-warning'] = 'true';

export async function submitReport(formData) {
  const { data } = await axios.post(`${BASE}/api/reports`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60000,
  });
  return data;
}

export async function getReportStatus(alertId) {
  const { data } = await axios.get(`${BASE}/api/reports/${alertId}/status`);
  return data;
}

export async function getPublicReports(params = {}) {
  const { data } = await axios.get(`${BASE}/api/reports`, { params });
  return data;
}
