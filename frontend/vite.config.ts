import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { execSync } from 'child_process';
import type { Plugin } from 'vite';


// Identificador do build (11/11/2026): hash do git + carimbo de hora. Vai para o bundle (__APP_BUILD__) e para
// dist/version.json. O app aberto compara os dois: se o servidor já tem outro build, avisa "nova versão".
let hash = 'nogit';
try { hash = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* sem git */ }
const BUILD_ID = `${hash}-${Date.now().toString(36)}`;
function versaoDoBuild(): Plugin {
  return {
    name: 'versao-do-build',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID, geradoEm: new Date().toISOString() }) });
    },
  };
}

export default defineConfig({
  define: { __APP_BUILD__: JSON.stringify(BUILD_ID) },
  plugins: [react(), versaoDoBuild()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      '@ds': resolve(__dirname, '../DS'), // Design System é fonte única (raiz/DS)
    },
  },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:3001', changeOrigin: true } },
  },
});
