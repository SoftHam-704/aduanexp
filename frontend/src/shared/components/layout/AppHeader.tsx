import { IrisButton } from '../iris/IrisButton';
import { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/shared/stores/useAuthStore';

// Botão "Instalar app" — aparece quando o navegador dispara beforeinstallprompt
// e some quando já está rodando instalado (standalone).
function InstallButton() {
  const [deferred, setDeferred] = useState<any>(null);
  useEffect(() => {
    const onBIP = (e: any) => { e.preventDefault(); setDeferred(e); };
    const onInstalled = () => setDeferred(null);
    window.addEventListener('beforeinstallprompt', onBIP);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onBIP); window.removeEventListener('appinstalled', onInstalled); };
  }, []);
  const standalone = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone);
  if (!deferred || standalone) return null;
  const instalar = async () => { try { deferred.prompt(); await deferred.userChoice; } catch { /* */ } setDeferred(null); };
  return (
    <button onClick={instalar} title="Instalar o AduanExp no computador" style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'rgba(255,210,0,0.14)', border: '1px solid rgba(255,210,0,0.40)', color: '#FFD200', fontSize: 12, fontWeight: 600, padding: '8px 13px', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>
      Instalar
    </button>
  );
}

const mono = "'IBM Plex Mono',monospace";
const cap = (s = '') => s.replace(/\b\w/g, (c) => c.toUpperCase());

type Item = { label: string; to: string };
type Group = { key: string; label: string; items: Item[] };

const GROUPS: Group[] = [
  { key: 'cadastros', label: 'Cadastros', items: [
    { label: 'Fornecedores', to: '/cadastros/fornecedores' },
    { label: 'Clientes', to: '/cadastros/clientes' },
    { label: 'Clientes Locais', to: '/cadastros/clientes-locais' },
    { label: 'Produtos', to: '/cadastros/produtos' },
    { label: 'Transportadoras', to: '/cadastros/transportadoras' },
    { label: 'Motoristas', to: '/cadastros/motoristas' },
    { label: 'Veículos', to: '/cadastros/veiculos' },
    { label: 'Usuários', to: '/cadastros/usuarios' },
  ] },
  { key: 'exportacao', label: 'Exportação', items: [
    { label: 'Processos', to: '/exportacao/processos' },
    { label: 'NF-e Compra', to: '/exportacao/nfe-compra' },
    { label: 'Mapa de Entradas', to: '/exportacao/mapa-entradas' },
    { label: 'Devolução', to: '/exportacao/devolucao' },
    { label: 'MIC', to: '/exportacao/mic' },
    { label: 'CRT', to: '/exportacao/crt' },
    // Proforma é serviço AVULSO — fica em Exportação por afinidade de operação, mas não
    // participa da cadeia (não vira processo nem gera NF-e).
    { label: 'Factura Proforma', to: '/exportacao/proforma' },
    { label: 'Fatura Agregada', to: '/exportacao/fatura-agregada' },
    { label: 'Chaveamento', to: '/exportacao/chaveamento' },
    { label: 'Auditoria Trib.', to: '/exportacao/auditoria-trib' },
    { label: 'DU-E', to: '/exportacao/due' },
  ] },
  { key: 'fiscal', label: 'Fiscal', items: [
    { label: 'NF-e Exportação', to: '/fiscal/nfe' },
    { label: 'Envio ao Contador', to: '/fiscal/envio-contador' },
    // Módulo DFe (07/08/2026): MDF-e fica em FISCAL, junto da NF-e, porque é documento SEFAZ com
    // numeração e eventos próprios — diferente de MIC/CRT, que são waybill do Mercosul.
    { label: 'MDF-e', to: '/fiscal/mdfe' },
  ] },
  { key: 'financeiro', label: 'Financeiro', items: [
    { label: 'Painel', to: '/financeiro' },
    { label: 'Contas a Pagar', to: '/financeiro/contas-pagar' },
    { label: 'Plano de Contas', to: '/financeiro/plano-contas' },
    { label: 'Centro de Custo', to: '/financeiro/centro-custo' },
    { label: 'Livro Caixa', to: '/financeiro/livro-caixa' },
  ] },
  // RELATÓRIOS é grupo de topo (decisão do dono, 21/08/2026) — como era a aba própria no
  // ribbon do Delphi. Os cinco itens são os mesmos de lá; cada um abre a tela já com o
  // relatório escolhido, em vez de obrigar a escolher de novo depois de clicar.
  { key: 'relatorios', label: 'Relatórios', items: [
    { label: 'Notas de Entrada', to: '/relatorios/notas-entrada' },
    { label: 'Notas Exportadas', to: '/relatorios/notas-exportadas' },
    { label: 'Produtos Exportados', to: '/relatorios/produtos-exportados' },
    { label: 'Histórico do Produto', to: '/relatorios/historico-produto' },
    { label: 'Transportes Executados', to: '/relatorios/transportes' },
  ] },
  { key: 'utilitarios', label: 'Utilitários', items: [
    { label: 'E-mails', to: '/utilitarios/emails' },
    { label: 'Configurações', to: '/utilitarios/config' },
  ] },
];

function toggleTheme() {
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
async function recargaForcada() {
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

export function AppHeader() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const sair = () => { logout(); navigate('/login'); };

  const openGroup = GROUPS.find((g) => location.pathname.startsWith('/' + g.key)) || null;

  const ini = ((user?.nome?.[0] || '') + (user?.sobrenome?.[0] || '')).toUpperCase() || 'AE';
  const nomeCompleto = user ? cap(`${user.nome} ${user.sobrenome || ''}`.trim()) : '';
  const cnpjFmt = (user?.cnpj || '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2}).*/, '$1.$2.$3/$4-$5');

  return (
    <header style={{ position: 'sticky', top: 0, zIndex: 40, background: '#06243C', borderBottom: '1px solid var(--ae-border)' }}>
      {/* ── Linha 1: marca | menu (centro) | usuário ── */}
      <div style={{ maxWidth: 1480, margin: '0 auto', padding: '10px 22px', display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 14 }}>

        {/* Marca — emblema + wordmark em código (Exp verde, nítido, adapta ao tema) */}
        <div onClick={() => navigate('/')} title="Ir para o Hub" style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0, cursor: 'pointer' }}>
          <img src="/aduanexp-icon.webp" alt="AduanExp" width={36} height={36} style={{ display: 'block', flex: 'none' }} />
          <div style={{ lineHeight: 1.12, minWidth: 0 }}>
            <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: '-0.01em', textTransform: 'uppercase' }}>
              Aduan<span style={{ color: 'var(--ae-brand-green, #0E9A4A)' }}>Exp</span>
            </div>
            <div style={{ fontSize: 9, color: 'var(--ae-text-subtle)', letterSpacing: '.16em', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Gestão de Exportação Aduaneira</div>
          </div>
        </div>

        {/* Menu nível 1 (centralizado) */}
        <nav style={{ display: 'flex', alignItems: 'center', gap: 6, justifySelf: 'center' }}>
          <NavLink to="/" end title="Hub (início)" style={({ isActive }) => ({ textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, borderRadius: 8, border: '1px solid var(--ae-border)', color: isActive ? 'var(--ae-accent-bright)' : 'var(--ae-text-muted)' })}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/></svg>
          </NavLink>
          {GROUPS.map((g) => {
            const active = openGroup?.key === g.key;
            return (
              <button key={g.key} onClick={() => navigate(g.items[0].to)} style={{
                fontFamily: mono, fontSize: 12, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase',
                padding: '7px 14px', borderRadius: 8, cursor: 'pointer',
                color: active ? 'var(--ae-accent-bright)' : 'var(--ae-text-muted)',
                background: active ? 'var(--ae-accent-soft)' : 'transparent',
                border: '1px solid ' + (active ? 'var(--ae-accent-edge)' : 'transparent'),
              }}>{g.label}</button>
            );
          })}
        </nav>

        {/* Ações + usuário */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifySelf: 'end' }}>
          <button onClick={toggleTheme} title="Alternar tema" style={{ width: 36, height: 36, borderRadius: 9, border: '1px solid var(--ae-border)', background: 'transparent', color: 'var(--ae-text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
          </button>
          {/* Recarga forçada (limpa cache + service worker) — mesmo comportamento do RepOne.
              Fica ao lado do tema por pedido do dono (06/08/2026). */}
          <button onClick={recargaForcada}
            title="Recarregar limpando o cache — use quando o sistema parecer desatualizado após uma correção"
            style={{ width: 36, height: 36, borderRadius: 9, border: '1px solid var(--ae-border)', background: 'transparent', color: 'var(--ae-text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-3.5-7.1"/><path d="M21 3v6h-6"/></svg>
          </button>
          <InstallButton />
          {/* IRIS — a superfície é NOSSA (`shared/components/iris/`), não o `@softham/iris-ui`:
              o SDK foi dado como fracassado em 22/08. Identidade e comportamentos vieram de lá;
              a dependência, não. O motor ainda não está ligado e o modal diz isso. */}
          <IrisButton />
          <div onClick={sair} title="Sair" style={{ display: 'flex', alignItems: 'center', gap: 9, background: 'rgba(255,255,255,0.05)', border: '1px solid var(--ae-border)', padding: '5px 10px 5px 5px', borderRadius: 9, cursor: 'pointer' }}>
            <div style={{ width: 28, height: 28, borderRadius: 7, background: 'linear-gradient(135deg,#3DD797,#19B682)', color: '#04243c', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, fontFamily: mono }}>{ini}</div>
            <div style={{ lineHeight: 1.2 }}>
              <div style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>{nomeCompleto}</div>
              <div style={{ fontSize: 9, color: 'var(--ae-text-subtle)', fontFamily: mono, whiteSpace: 'nowrap' }}>{cnpjFmt ? 'CNPJ ' + cnpjFmt : (user?.empresa || '')}</div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Linha 2: subitens do grupo ativo (centralizado) ── */}
      {openGroup && (
        <div style={{ borderTop: '1px solid var(--ae-border)', background: 'rgba(0,0,0,0.18)' }}>
          <div style={{ maxWidth: 1480, margin: '0 auto', padding: '8px 22px', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 22 }}>
            {openGroup.items.map((it) => (
              <NavLink key={it.to} to={it.to} style={({ isActive }) => ({
                textDecoration: 'none', fontSize: 12.5, padding: '5px 2px',
                color: isActive ? 'var(--ae-accent-bright)' : 'var(--ae-text-muted)',
                fontWeight: isActive ? 600 : 400,
                borderBottom: '2px solid ' + (isActive ? 'var(--ae-accent)' : 'transparent'),
              })}>{it.label}</NavLink>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
