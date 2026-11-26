// Ações globais do app que moram na barra de status (26/11/2026): alternar o tema e atualizar a versão.

export function toggleTheme() {
  const el = document.documentElement;
  el.dataset.theme = el.dataset.theme === 'light' ? 'dark' : 'light';
}

/** Recarga forçada — o equivalente ao "Empty Cache and Hard Reload" do DevTools, sem F12.
 *
 *  POR QUE EXISTE: depois de um deploy o `index.html` pode continuar vindo do cache do
 *  navegador e servir o bundle ANTIGO. O usuário vê o sistema "sem a correção" enquanto o
 *  servidor já está certo — aconteceu várias vezes em 06/08/2026, e o Ctrl+F5 nem sempre
 *  basta quando há service worker registrado.
 *
 *  Mesma implementação do RepOne (`src/mobile/pages/HomePage.tsx` → `hardReset`): remove os
 *  service workers, apaga TODOS os caches e recarrega. Portado para manter o comportamento
 *  igual entre os produtos da casa.
 *
 *  `location.reload(true)` NÃO serve: o parâmetro foi descontinuado e é ignorado pelos
 *  navegadores modernos — quem realmente segura o conteúdo velho é o SW e a Cache API. */
export async function recargaForcada() {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch { /* falha ao limpar não pode impedir o reload — o reload é o que o usuário pediu */ }
  window.location.reload();
}
