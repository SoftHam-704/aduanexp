import { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/shared/stores/useAuthStore';
import { useIris } from '../iris/useIris';
import '@/shared/styles/identidade.css';

// ════════════════════════════════════════════════════════════════════════════════════════════
// BARRA LATERAL — o menu de navegação mora na ESQUERDA (pedido do dono, 26/11/2026).
//
// Antes era um cabeçalho com 6 grupos e uma segunda linha de subitens (AppHeader). Agora:
//   · marca no topo, Hub, e os 6 grupos como sanfona (um aberto por vez — o do caminho atual abre sozinho);
//   · em baixo: IRIS, tema, recarga, instalar e o usuário;
//   · RECOLHE para uma coluna de ícones (68px). Padrão: recolhida em janela < 1400px, para as telas não
//     perderem largura (a tela do dono tem ~1200px úteis); a escolha de quem clica fica guardada.
// Identidade nova (`.id-raiz`): fundo abismo, item ativo em pílula branca (o mesmo "pressionado" das pílulas),
// teal só como sinal. Mostarda não entra (fica só no logo).
// O arquivo mantém a lista GROUPS porque o `scripts/check-menu.cjs` confere, no build, que cada item aponta
// para uma tela de verdade (rota curinga esconde menu quebrado).
// ════════════════════════════════════════════════════════════════════════════════════════════

const mono = 'var(--id-f-tecnica)';
const cap = (s = '') => s.replace(/\b\w/g, (c) => c.toUpperCase());

// Botão "Instalar app" — aparece quando o navegador dispara beforeinstallprompt
// e some quando já está rodando instalado (standalone).
function InstalarApp({ recolhida }: { recolhida: boolean }) {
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
    <button type="button" className="bl-ferr" onClick={instalar} title="Instalar o AduanExp no computador" aria-label="Instalar o AduanExp no computador">
      <Svg d='<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>' />
      {!recolhida && <span>Instalar</span>}
    </button>
  );
}

function Svg({ d, size = 18 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }} dangerouslySetInnerHTML={{ __html: d }} />;
}

const ICONES: Record<string, string> = {
  hub: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/>',
  cadastros: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 20a6.5 6.5 0 0 0-3-5.4"/>',
  exportacao: '<path d="M3 17l2 3h14l2-3"/><path d="M5 17V9l7-3 7 3v8"/><path d="M12 6V3"/>',
  fiscal: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>',
  financeiro: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h15v-4"/><path d="M16 12h5v4h-5a2 2 0 0 1 0-4z"/>',
  relatorios: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  utilitarios: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
};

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


const CHAVE_RECOLHIDA = 'aduanexp.barra.recolhida';
const recolhidaInicial = (): boolean => {
  try {
    const v = localStorage.getItem(CHAVE_RECOLHIDA);
    if (v === '1') return true;
    if (v === '0') return false;
  } catch { /* sem armazenamento: cai no padrão por largura */ }
  return typeof window !== 'undefined' && window.innerWidth < 1400;
};

const CSS_BARRA = `
.bl{ --bl-w: 244px; width: var(--bl-w); flex: none; height: 100%; display: flex; flex-direction: column; background: var(--id-abismo-2);
  border-right: 1px solid var(--id-borda); padding-bottom: 30px; transition: width .22s var(--id-ease); overflow: hidden; position: relative; z-index: 30; }
.bl--recolhida{ --bl-w: 68px; }
.bl__marca{ display: flex; align-items: center; gap: 11px; padding: 16px 16px 14px; cursor: pointer; min-height: 68px; border-bottom: 1px solid var(--id-borda); background: none; border-left: 0; border-right: 0; border-top: 0; width: 100%; text-align: left; color: inherit; }
.bl--recolhida .bl__marca{ padding: 16px 0 14px; justify-content: center; }
.bl__nome{ font: 800 20px/1 var(--id-f-titulo); letter-spacing: -0.01em; text-transform: uppercase; color: var(--id-forte); white-space: nowrap; }
.bl__nome em{ font-style: normal; color: var(--id-ok); }
.bl__nav{ flex: 1; min-height: 0; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 2px; }
.bl__linha{ width: 100%; display: flex; align-items: center; gap: 11px; height: 42px; padding: 0 11px; border-radius: 11px; background: transparent; border: none;
  color: var(--id-texto-2); font: 600 14px var(--id-f-texto); cursor: pointer; text-decoration: none; text-align: left; white-space: nowrap; }
.bl--recolhida .bl__linha{ justify-content: center; padding: 0; }
.bl__linha:hover{ background: rgba(255,255,255,0.06); color: var(--id-texto); }
.bl__linha--ativa{ color: var(--id-forte); }
.bl__linha--ativa svg{ color: var(--id-ok); }
.bl__seta{ margin-left: auto; transition: transform .2s var(--id-ease); color: var(--id-texto-3); }
.bl__linha[aria-expanded="true"] .bl__seta{ transform: rotate(90deg); }
.bl__itens{ margin: 2px 0 8px 22px; padding-left: 12px; border-left: 1px solid var(--id-fio); display: flex; flex-direction: column; gap: 1px; }
.bl__item{ display: block; padding: 8px 12px; border-radius: 9px; color: var(--id-texto-2); font: 500 14px var(--id-f-texto); text-decoration: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bl__item:hover{ background: rgba(255,255,255,0.06); color: var(--id-texto); }
.bl__item--ativo{ background: #fff; color: var(--id-tinta); font-weight: 700; }
.bl__item--ativo:hover{ background: #fff; color: var(--id-tinta); }
.bl__rodape{ border-top: 1px solid var(--id-borda); padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.bl__ferrs{ display: flex; gap: 6px; flex-wrap: wrap; }
.bl--recolhida .bl__ferrs{ flex-direction: column; align-items: center; }
.bl-ferr{ height: 36px; min-width: 36px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--id-borda); background: transparent; color: var(--id-texto-2); cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; gap: 7px; font: 600 12.5px var(--id-f-texto); }
.bl-ferr:hover{ background: rgba(255,255,255,0.06); color: var(--id-texto); }
.bl__iris{ display: flex; align-items: center; gap: 10px; width: 100%; height: 46px; padding: 0 8px; border-radius: 12px; border: 1px solid var(--id-borda); background: rgba(255,255,255,0.03); color: var(--id-texto); cursor: pointer; text-align: left; }
.bl__iris:hover{ border-color: var(--id-nevoa); }
.bl--recolhida .bl__iris{ justify-content: center; padding: 0; }
.bl__iris img{ width: 30px; height: 30px; border-radius: 50%; object-fit: cover; flex: none; box-shadow: 0 0 0 1px rgba(127,212,193,.5); }
.bl__iris b{ font: 700 14px var(--id-f-texto); }
.bl__iris small{ margin-left: auto; font: 600 12px var(--id-f-tecnica); color: var(--id-texto-3); }
.bl__usuario{ display: flex; align-items: center; gap: 10px; padding: 6px; border-radius: 12px; border: 1px solid var(--id-borda); background: transparent; color: var(--id-texto); cursor: pointer; text-align: left; width: 100%; }
.bl--recolhida .bl__usuario{ justify-content: center; border: 0; padding: 2px 0; }
.bl__usuario:hover{ background: rgba(255,255,255,0.05); }
.bl__ini{ width: 34px; height: 34px; border-radius: 10px; flex: none; display: grid; place-items: center; background: linear-gradient(135deg, var(--id-teal-vivo), var(--id-teal-marca)); color: #fff; font: 700 13px var(--id-f-tecnica); }
.bl__quem{ min-width: 0; line-height: 1.25; }
.bl__quem b{ display: block; font: 600 13px var(--id-f-texto); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bl__quem span{ display: block; font: 400 12px var(--id-f-tecnica); color: var(--id-texto-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bl__sair{ margin-left: auto; color: var(--id-texto-3); flex: none; }
.bl__recolher{ align-self: stretch; }
`;

export function BarraLateral() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const abrirIris = useIris((s) => s.abrir);
  const sair = () => { logout(); navigate('/login'); };

  const [recolhida, setRecolhida] = useState<boolean>(recolhidaInicial);
  const grupoAtivo = GROUPS.find((g) => location.pathname.startsWith('/' + g.key))?.key || null;
  const [aberto, setAberto] = useState<string | null>(grupoAtivo);
  // Ao navegar para outro grupo (ex.: por um link dentro de uma tela), a sanfona acompanha.
  useEffect(() => { if (grupoAtivo) setAberto(grupoAtivo); }, [grupoAtivo]);

  const alternarBarra = () => {
    setRecolhida((r) => { const n = !r; try { localStorage.setItem(CHAVE_RECOLHIDA, n ? '1' : '0'); } catch { /* */ } return n; });
  };
  // Recolhida, o clique num grupo abre a barra e já mostra os itens dele.
  const clicarGrupo = (key: string) => {
    if (recolhida) {
      setRecolhida(false); try { localStorage.setItem(CHAVE_RECOLHIDA, '0'); } catch { /* */ }
      setAberto(key);
    } else setAberto((a) => (a === key ? null : key));
  };

  const ini = ((user?.nome?.[0] || '') + (user?.sobrenome?.[0] || '')).toUpperCase() || 'AE';
  const nomeCompleto = user ? cap(`${user.nome} ${user.sobrenome || ''}`.trim()) : '';
  const cnpjFmt = (user?.cnpj || '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2}).*/, '$1.$2.$3/$4-$5');
  const noHub = location.pathname === '/';

  return (
    <aside className={`id-raiz bl ${recolhida ? 'bl--recolhida' : ''}`} aria-label="Navegação principal">
      <style>{CSS_BARRA}</style>

      <button type="button" className="bl__marca" onClick={() => navigate('/')} title="Ir para o Hub">
        <img src="/aduanexp-icon.webp" alt="AduanExp" width={36} height={36} style={{ display: 'block', flex: 'none' }} />
        {!recolhida && <span className="bl__nome">Aduan<em>Exp</em></span>}
      </button>

      <nav className="bl__nav">
        <NavLink to="/" end className={`bl__linha ${noHub ? 'bl__linha--ativa' : ''}`} title="Hub (início)">
          <Svg d={ICONES.hub} />{!recolhida && <span>Hub</span>}
        </NavLink>

        {GROUPS.map((g) => {
          const ativo = grupoAtivo === g.key;
          const expandido = !recolhida && aberto === g.key;
          return (
            <div key={g.key}>
              <button type="button" className={`bl__linha ${ativo ? 'bl__linha--ativa' : ''}`} aria-expanded={expandido} aria-controls={`bl-${g.key}`}
                onClick={() => clicarGrupo(g.key)} title={recolhida ? g.label : undefined}>
                <Svg d={ICONES[g.key]} />
                {!recolhida && <><span>{g.label}</span><Svg d='<path d="m9 18 6-6-6-6"/>' size={15} /></>}
              </button>
              {!recolhida && expandido && (
                <div className="bl__itens" id={`bl-${g.key}`}>
                  {g.items.map((it) => (
                    <NavLink key={it.to} to={it.to} className={({ isActive }) => `bl__item ${isActive ? 'bl__item--ativo' : ''}`}>{it.label}</NavLink>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="bl__rodape">
        <button type="button" className="bl__iris" onClick={abrirIris} title="IRIS · Ctrl+K" aria-label="Abrir a IRIS. Atalho Control K">
          <img src="/iris-avatar.png" alt="" />
          {!recolhida && <><b>IRIS</b><small>Ctrl K</small></>}
        </button>

        <div className="bl__ferrs">
          <button type="button" className="bl-ferr" onClick={toggleTheme} title="Alternar tema" aria-label="Alternar tema">
            <Svg d='<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>' size={16} />
          </button>
          {/* Recarga forçada (limpa cache + service worker) — mesmo comportamento do RepOne (pedido do dono, 06/08/2026). */}
          <button type="button" className="bl-ferr" onClick={recargaForcada} aria-label="Recarregar limpando o cache"
            title="Recarregar limpando o cache — use quando o sistema parecer desatualizado após uma correção">
            <Svg d='<path d="M21 12a9 9 0 1 1-3.5-7.1"/><path d="M21 3v6h-6"/>' size={16} />
          </button>
          <InstalarApp recolhida={recolhida} />
          <button type="button" className="bl-ferr bl__recolher" onClick={alternarBarra} aria-label={recolhida ? 'Expandir o menu' : 'Recolher o menu'} title={recolhida ? 'Expandir o menu' : 'Recolher o menu'}
            style={{ marginLeft: recolhida ? 0 : 'auto' }}>
            <Svg d={recolhida ? '<path d="m9 6 6 6-6 6"/>' : '<path d="m15 6-6 6 6 6"/>'} size={16} />
          </button>
        </div>

        <button type="button" className="bl__usuario" onClick={sair} title="Sair" aria-label={`Sair (${nomeCompleto})`}>
          <span className="bl__ini">{ini}</span>
          {!recolhida && (
            <>
              <span className="bl__quem"><b>{nomeCompleto}</b><span>{cnpjFmt ? 'CNPJ ' + cnpjFmt : (user?.empresa || '')}</span></span>
              <Svg d='<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>' size={16} />
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
