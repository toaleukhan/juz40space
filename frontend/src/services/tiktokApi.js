import api from './api';

// TikTok жарысы API-інің жіңішке қабаты — бет тек осыны шақырады.
export const tiktok = {
  overview: (month) => api.get('/tiktok/overview', { params: { month } }).then((r) => r.data),

  departments: () => api.get('/tiktok/departments').then((r) => r.data),
  addDepartment: (body) => api.post('/tiktok/departments', body).then((r) => r.data),
  updateDepartment: (id, body) => api.put(`/tiktok/departments/${id}`, body).then((r) => r.data),
  deleteDepartment: (id) => api.delete(`/tiktok/departments/${id}`).then((r) => r.data),

  startSync: (month) => api.post('/tiktok/sync', { month }).then((r) => r.data),
  syncStatus: (id) => api.get(`/tiktok/sync/${id}`, { timeout: 120000 }).then((r) => r.data),

  saveScores: (month, deptId, body) => api.put(`/tiktok/scores/${month}/${deptId}`, body).then((r) => r.data),

  // Apify токені сайттан ауысады — Railway-ге кірудің қажеті жоқ
  apifyStatus: () => api.get('/tiktok/apify', { timeout: 30000 }).then((r) => r.data),
  saveApifyToken: (token) => api.put('/tiktok/apify', { token }, { timeout: 30000 }).then((r) => r.data),
  removeApifyToken: () => api.delete('/tiktok/apify').then((r) => r.data),

  shareLink: () => api.get('/tiktok/share').then((r) => r.data),
  rotateShareLink: () => api.post('/tiktok/share/rotate').then((r) => r.data),

  // Gemini бір минуттан асуы мүмкін
  analyze: (month) => api.post('/tiktok/analysis', { month }, { timeout: 150000 }).then((r) => r.data),
};

export const errorText = (err, fallback) => err?.response?.data?.error || fallback;
