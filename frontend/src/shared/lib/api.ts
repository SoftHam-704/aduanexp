import axios from 'axios';
import { avisarGravacao } from './mudancas';

// Mesma origem: o Node serve front + API. Em dev, o proxy do Vite encaminha /api → :3001.
export const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
});

// injeta o token em toda requisição
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('ae_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// 401 → limpa sessão e manda pro login
api.interceptors.response.use(
  (r) => { if (r.config.method !== 'get') avisarGravacao(); return r; },
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('ae_token');
      if (!window.location.pathname.startsWith('/login')) window.location.href = '/login';
    }
    return Promise.reject(err);
  },
);
