import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/shared/stores/useAuthStore';
import { useAbasStore } from '@/shared/stores/useAbasStore';
import { useIris } from '../iris/useIris';
import { atalhoDaRota } from './atalhos/mapa';
import { Sidebar, type SidebarSection } from './sidebar/Sidebar';
import '@/shared/styles/identidade.css';

// ════════════════════════════════════════════════════════════════════════════════════════════
// BARRA LATERAL — o menu de navegação mora na ESQUERDA (pedido do dono, 26/11/2026), no MODELO do menu do
// RepOne V2 (`RepOne v2/recados/sidebar-portavel`): trilho de 64px que se expande EMPURRANDO o conteúdo ao passar
// o mouse (ou fica fixo em 260px desmarcando "Auto-ocultar"), busca sem acento, acordeão por seção, pontinho
// nos subitens, cartão do assistente e rodapé com empresa/usuário. O componente-base está em ./sidebar/.
//
// Aqui só ficam as coisas do AduanExp: a lista de módulos (GROUPS — o `scripts/check-menu.cjs` confere, no
// build, que cada item aponta para uma tela de verdade), os ícones, a rota ativa, a IRIS e as ferramentas.
// Identidade nova (`.id-raiz`): tokens da identidade no lugar das cores do RepOne; mostarda não entra.
// ════════════════════════════════════════════════════════════════════════════════════════════

const cap = (s = '') => s.replace(/\b\w/g, (c) => c.toUpperCase());

function Svg({ d, size = 16 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }} dangerouslySetInnerHTML={{ __html: d }} />;
}

// Botão "Instalar app" — aparece quando o navegador dispara beforeinstallprompt
// e some quando já está rodando instalado (standalone).
function InstalarApp({ expandida }: { expandida: boolean }) {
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
    <button type="button" className="sb-tool" onClick={instalar} title="Instalar o AduanExp no computador" aria-label="Instalar o AduanExp no computador">
      <Svg d='<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>' />{expandida && <span>Instalar</span>}
    </button>
  );
}

type Item = { label: string; to: string };
type Group = { key: string; label: string; tone?: 'accent' | 'neutral'; items: Item[]; /** nível mínimo para ver o grupo (o servidor também barra) */ minRole?: 'gerencia' };

export const GROUPS: Group[] = [
  { key: 'cadastros', label: 'Cadastros', items: [
    { label: 'Fornecedores', to: '/cadastros/fornecedores' },
    { label: 'Clientes', to: '/cadastros/clientes' },
    { label: 'Clientes Locais', to: '/cadastros/clientes-locais' },
    { label: 'Produtos', to: '/cadastros/produtos' },
    { label: 'Transportadoras', to: '/cadastros/transportadoras' },
    { label: 'Motoristas', to: '/cadastros/motoristas' },
    { label: 'Veículos', to: '/cadastros/veiculos' },
    { label: 'Proprietários', to: '/cadastros/proprietarios' },
    { label: 'Revisão de proprietários', to: '/cadastros/proprietarios/revisao' },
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
    // CCT (26/11/2026): manifestação de carga do MIC pelo transportador + chaves de acesso TRANSPORT.
    { label: 'CCT', to: '/exportacao/cct' },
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
  { key: 'relatorios', label: 'Relatórios', tone: 'neutral', minRole: 'gerencia', items: [
    { label: 'Notas de Entrada', to: '/relatorios/notas-entrada' },
    { label: 'Notas Exportadas', to: '/relatorios/notas-exportadas' },
    { label: 'Produtos Exportados', to: '/relatorios/produtos-exportados' },
    { label: 'Histórico do Produto', to: '/relatorios/historico-produto' },
    { label: 'Transportes Executados', to: '/relatorios/transportes' },
  ] },
  { key: 'utilitarios', label: 'Utilitários', tone: 'neutral', items: [
    { label: 'E-mails', to: '/utilitarios/emails' },
    { label: 'Configurações', to: '/utilitarios/config' },
  ] },
];

const ICONES: Record<string, string> = {
  hub: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/>',
  cadastros: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  exportacao: '<path d="M3 17l2 3h14l2-3"/><path d="M5 17V9l7-3 7 3v8"/><path d="M12 6V3"/>',
  fiscal: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>',
  financeiro: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  relatorios: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  utilitarios: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
};

export function BarraLateral() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const abrirIris = useIris((s) => s.abrir);
  const sair = () => { useAbasStore.getState().reiniciar(''); logout(); navigate('/login'); };   // sair fecha todas as abas

  const secoes: SidebarSection[] = useMemo(() => {
    const noHub = pathname === '/';
    const hub: SidebarSection = { id: 'hub', label: 'Hub', icon: <Svg d={ICONES.hub} size={18} />, items: [], direto: () => navigate('/'), ativa: noHub };
    const grupos = GROUPS.filter((g) => !g.minRole || user?.role === 'gerencia' || user?.role === 'master').map((g): SidebarSection => ({
      id: g.key,
      label: g.label,
      icon: <Svg d={ICONES[g.key]} size={18} />,
      tone: g.tone ?? 'accent',
      ativa: pathname.startsWith('/' + g.key),
      items: g.items.map((it) => ({
        id: it.to,
        label: it.label,
        atalho: atalhoDaRota(it.to),
        onSelect: () => navigate(it.to),
        ativo: pathname === it.to || pathname.startsWith(it.to + '/'),
      })),
    }));
    return [hub, ...grupos];
  }, [pathname, navigate, user?.role]);

  const nomeCompleto = user ? cap(`${user.nome} ${user.sobrenome || ''}`.trim()) : '';
  const cnpjFmt = (user?.cnpj || '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2}).*/, '$1.$2.$3/$4-$5');

  return (
    // `display: contents`: só carrega os tokens da identidade (`.id-raiz`) até a barra, sem criar caixa.
    <div className="id-raiz" style={{ display: 'contents' }}>
      <Sidebar
        sections={secoes}
        user={{ name: nomeCompleto || 'Usuário', role: cnpjFmt ? `CNPJ ${cnpjFmt}` : undefined, company: user?.empresa }}
        onLogout={sair}
        // A IRIS ainda não responde no AduanExp — o selo diz "em breve", não "ativo". O atalho vai no subtítulo (no selo faltava espaço).
        assistant={{ name: 'IRIS', subtitle: 'Ctrl K abre a IRIS', avatarUrl: '/iris-avatar.png', status: 'em breve', onOpen: abrirIris }}
        storageKey="aduanexp.barra.auto-ocultar"
        searchPlaceholder="Buscar módulo…"
        renderMarca={(expandida) => (
          <button type="button" onClick={() => navigate('/')} title="Ir para o Hub" aria-label="AduanExp — ir para o Hub">
            <img src="/aduanexp-icon.webp" alt="" width={34} height={34} style={{ display: 'block', flex: 'none' }} />
            {expandida && <span className="sb-marca__nome">Aduan<em>Exp</em></span>}
          </button>
        )}
        // Tema e "atualizar versão" foram para a barra de status (pedido do dono, 26/11/2026); aqui fica só o "Instalar".
        renderFerramentas={(expandida) => <InstalarApp expandida={expandida} />}
      />
    </div>
  );
}
