import { useCallback, useEffect, useState } from 'react';

const INTERVALO_MS = 5 * 60 * 1000;

/**
 * Avisa quando há versão nova publicada (11/11/2026, mesmo princípio do GeradorLoto).
 * Compara o build deste bundle (__APP_BUILD__) com /version.json do servidor — verifica ao abrir, ao
 * voltar para a aba e a cada 5 min. NUNCA recarrega sozinho: o ERP pode ter formulário em preenchimento.
 */
export function useAtualizacao() {
  const [remoto, setRemoto] = useState<string | null>(null);
  const [adiada, setAdiada] = useState<string | null>(null);

  useEffect(() => {
    if (import.meta.env.DEV) return; // no `npm run dev` não existe version.json (nasce no build)
    let ativo = true;
    const verificar = async () => {
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' });
        if (!r.ok) return;
        const j = (await r.json()) as { build?: string };
        if (ativo && j.build && j.build !== __APP_BUILD__) setRemoto(j.build);
      } catch { /* sem rede: tenta na próxima */ }
    };
    verificar();
    const aoVoltar = () => { if (document.visibilityState === 'visible') verificar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    const timer = window.setInterval(verificar, INTERVALO_MS);
    return () => { ativo = false; document.removeEventListener('visibilitychange', aoVoltar); window.clearInterval(timer); };
  }, []);

  const atualizar = useCallback(() => window.location.reload(), []);
  // "Depois": some até aparecer um build ainda mais novo
  const depois = useCallback(() => { if (remoto) setAdiada(remoto); }, [remoto]);
  return { nova: remoto !== null && remoto !== adiada, atualizar, depois };
}
