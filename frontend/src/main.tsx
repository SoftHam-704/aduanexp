import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@ds/styles.css'; // Design System (fonte única: raiz/DS)
import './index.css';    // reset global (margin/box-sizing) — após o DS
import './shared/styles/fontes-plex.css';
import App from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);

// PWA: registra o service worker (instalável + offline básico)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* silencioso */ });
  });
}
