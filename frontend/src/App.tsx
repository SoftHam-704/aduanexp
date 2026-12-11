import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import { lazy, Suspense, type ReactElement } from 'react';
import { IrisModal } from '@/shared/components/iris/IrisModal';
import { useIris, useAtalhoIris } from '@/shared/components/iris/useIris';
import { BarraLateral } from '@/shared/components/layout/BarraLateral';
import { AreaDeAbas } from '@/shared/components/layout/abas/Abas';
import { StatusBar } from '@/shared/components/layout/StatusBar';
import { AuthGuard } from '@/shared/components/AuthGuard';
import { useAuthStore } from '@/shared/stores/useAuthStore';
import { AvisoNovaVersao } from '@/shared/components/AvisoNovaVersao';
import { useSobreStore } from '@/shared/stores/useSobreStore';
import { LoginPage } from '@/modules/auth/pages/LoginPage';
import { ConfiguracoesPage } from '@/modules/config/pages/ConfiguracoesPage';
// ── SOBRE sob demanda (02/09/2026) ──────────────────────────────────────────────────────────
// A pagina Sobre traz os logos SVG dos 11 produtos da frota — quase 600 KB, sendo 290 KB so do
// Parking e 188 KB do RepOne. Com `import` direto isso entrava no bundle PRINCIPAL: toda tela
// do sistema baixava os logos de produtos que o AduanExp nem usa, para uma pagina institucional
// que se abre uma vez por ano.
// Em maquina modesta (o caso do PC do operador da Cosmos) isso e meio segundo de parse de JS
// antes do primeiro pixel. `lazy` faz o pedaco ser buscado so quando alguem abre o modal.
const SobrePage = lazy(() => import('@/modules/sobre/SobrePage').then((m) => ({ default: m.SobrePage })));
import { FinanceiroHubPage } from '@/modules/financeiro/pages/FinanceiroHubPage';
import { PlanoContasPage } from '@/modules/financeiro/pages/PlanoContasPage';
import { CentroCustoPage } from '@/modules/financeiro/pages/CentroCustoPage';
import { ContasPagarPage } from '@/modules/financeiro/pages/ContasPagarPage';
import { LivroCaixaPage } from '@/modules/financeiro/pages/LivroCaixaPage';
import { ComprasPage } from '@/modules/compras/pages/ComprasPage';
import { ProcessosHubPage } from '@/modules/processos/pages/ProcessosHubPage';
import { FiscalNfePage } from '@/modules/fiscal/pages/FiscalNfePage';
import { EnvioContadorPage } from '@/modules/fiscal/pages/EnvioContadorPage';
import { EmailsPage } from '@/modules/email/pages/EmailsPage';
import { MicPage } from '@/modules/mic/pages/MicPage';
import { MdfePage } from '@/modules/mdfe/pages/MdfePage';
import { ProformaPage } from '@/modules/proforma/pages/ProformaPage';
import { CrtPage } from '@/modules/crt/pages/CrtPage';
import { DuePage } from '@/modules/due/pages/DuePage';
import { CctPage } from '@/modules/cct/pages/CctPage';
import { FaturaPage } from '@/modules/fatura/pages/FaturaPage';
import { ChaveamentoPage } from '@/modules/chaveamento/pages/ChaveamentoPage';
import { AuditoriaTribPage } from '@/modules/chaveamento/pages/AuditoriaTribPage';
import { MapaEntradasPage } from '@/modules/mapa-entradas/pages/MapaEntradasPage';
import { DevolucaoPage } from '@/modules/devolucao/pages/DevolucaoPage';
import { RelatoriosPage } from '@/modules/relatorios/pages/RelatoriosPage';
import { HubRoot } from '@/modules/hub/pages/HubBIPage';
import { FornecedoresPage } from '@/modules/cadastros/fornecedores/FornecedoresPage';
import { ClientesExportacaoPage } from '@/modules/cadastros/clientes/ClientesExportacaoPage';
import { ClientesLocaisPage } from '@/modules/cadastros/clientes-locais/ClientesLocaisPage';
import { ProdutosPage } from '@/modules/cadastros/produtos/ProdutosPage';
import { TransportadorasPage } from '@/modules/cadastros/transportadoras/TransportadorasPage';
import { MotoristasPage } from '@/modules/cadastros/motoristas/MotoristasPage';
import { VeiculosPage } from '@/modules/cadastros/veiculos/VeiculosPage';
import { ProprietariosPage } from '@/modules/cadastros/proprietarios/ProprietariosPage';
import { RevisaoProprietariosPage } from '@/modules/cadastros/proprietarios/RevisaoProprietariosPage';
import { UsuariosPage } from '@/modules/cadastros/usuarios/UsuariosPage';

const cap = (s = '') => s.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** Tela só para Gerência/Master (o servidor também barra a API; isto evita mostrar uma tela que só daria erro). */
function SoGerencia({ children }: { children: ReactElement }) {
  const role = useAuthStore((s) => s.user?.role);
  return role === 'gerencia' || role === 'master' ? children : <Navigate to="/" replace />;
}

function ModulePlaceholder() {
  const { group, item } = useParams();
  const titulo = [group, item].filter(Boolean).map(cap).join(' · ');
  return (
    <section className="id-raiz" style={{ height: '100%', overflow: 'auto', padding: '24px 22px' }}>
      <div className="id-cartao" style={{ maxWidth: 1480, margin: '0 auto', padding: '20px 22px' }}>
        <div className="id-titulo" style={{ fontSize: 22, fontWeight: 700, color: '#fff' }}>{titulo}</div>
        <div style={{ marginTop: 6, color: 'var(--id-texto-2)' }}>Módulo em construção.</div>
      </div>
    </section>
  );
}

function AppShell() {
  const sobreOpen = useSobreStore((s) => s.open);
  // Atalho global Ctrl+K — ligado UMA vez, aqui no shell.
  useAtalhoIris();
  const irisAberta = useIris((s) => s.aberta);
  const fecharIris = useIris((s) => s.fechar);
  return (
    <div style={{ height: '100%', display: 'flex', overflow: 'hidden', background: 'var(--ae-bg-grad)', color: 'var(--ae-text)' }}>
      <BarraLateral />
      {/* A barra é fixa e o conteúdo se afasta dela pela variável --sb-w (64px no trilho, 260px fixa) — modelo do RepOne V2. */}
      <main style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', paddingBottom: 38, marginLeft: 'var(--sb-w, 64px)', transition: 'margin-left 200ms cubic-bezier(0.2, 0.8, 0.2, 1)' }}>
        <AreaDeAbas>
          <Route path="/" element={<HubRoot />} />
          <Route path="/cadastros/fornecedores" element={<FornecedoresPage />} />
          <Route path="/cadastros/clientes" element={<ClientesExportacaoPage />} />
          <Route path="/cadastros/clientes-locais" element={<ClientesLocaisPage />} />
          <Route path="/cadastros/produtos" element={<ProdutosPage />} />
          <Route path="/cadastros/transportadoras" element={<TransportadorasPage />} />
          <Route path="/cadastros/motoristas" element={<MotoristasPage />} />
          <Route path="/cadastros/veiculos" element={<VeiculosPage />} />
          <Route path="/cadastros/proprietarios" element={<ProprietariosPage />} />
          <Route path="/cadastros/proprietarios/revisao" element={<RevisaoProprietariosPage />} />
          <Route path="/cadastros/usuarios" element={<UsuariosPage />} />
          <Route path="/utilitarios/config" element={<ConfiguracoesPage />} />
          <Route path="/financeiro" element={<FinanceiroHubPage />} />
          <Route path="/financeiro/plano-contas" element={<PlanoContasPage />} />
          <Route path="/financeiro/centro-custo" element={<CentroCustoPage />} />
          <Route path="/financeiro/contas-pagar" element={<ContasPagarPage />} />
          <Route path="/financeiro/livro-caixa" element={<LivroCaixaPage />} />
          <Route path="/exportacao/nfe-compra" element={<ComprasPage />} />
          <Route path="/exportacao/processos" element={<ProcessosHubPage />} />
          <Route path="/fiscal/mdfe" element={<MdfePage />} />
          <Route path="/fiscal/nfe" element={<FiscalNfePage />} />
          <Route path="/fiscal/envio-contador" element={<EnvioContadorPage />} />
          <Route path="/utilitarios/emails" element={<EmailsPage />} />
          <Route path="/exportacao/mic" element={<MicPage />} />
          <Route path="/exportacao/crt" element={<CrtPage />} />
          <Route path="/exportacao/due" element={<DuePage />} />
          <Route path="/exportacao/cct" element={<CctPage />} />
          <Route path="/exportacao/proforma" element={<ProformaPage />} />
          <Route path="/exportacao/fatura-agregada" element={<FaturaPage />} />
          <Route path="/exportacao/chaveamento" element={<ChaveamentoPage />} />
          <Route path="/exportacao/auditoria-trib" element={<AuditoriaTribPage />} />
          <Route path="/exportacao/mapa-entradas" element={<MapaEntradasPage />} />
          <Route path="/exportacao/devolucao" element={<DevolucaoPage />} />
          <Route path="/relatorios" element={<SoGerencia><RelatoriosPage /></SoGerencia>} />
          <Route path="/relatorios/:rel" element={<SoGerencia><RelatoriosPage /></SoGerencia>} />
          <Route path="/:group" element={<ModulePlaceholder />} />
          <Route path="/:group/:item" element={<ModulePlaceholder />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </AreaDeAbas>
      </main>
      <StatusBar />
      <AvisoNovaVersao />
      {sobreOpen && <Suspense fallback={null}><SobrePage /></Suspense>}
      <IrisModal aberto={irisAberta} aoFechar={fecharIris} />
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/*" element={<AuthGuard><AppShell /></AuthGuard>} />
    </Routes>
  );
}
