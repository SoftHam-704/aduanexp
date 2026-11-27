import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';

const app = express();
app.set('trust proxy', 1); // atrás do proxy SaveInCloud → req.ip = IP real do cliente (rate-limit/logs)

app.use(cors({ origin: env.FRONTEND_URL }));
app.use(express.json({ limit: '10mb' }));

// Health
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', app: 'AduanExp API', version: '0.1.0', env: env.NODE_ENV });
});

// Auth (porteiro: CNPJ → empresa → tenant → usuario)
import authRoutes from './modules/auth/auth.routes';
app.use('/api/auth', authRoutes);

// Lookup CNPJ/CEP (proxy BrasilAPI — evita CORS no browser)
import lookupRoutes from './modules/lookup/lookup.routes';
app.use('/api/lookup', lookupRoutes);

// Referências globais (public.*)
import refRoutes from './modules/ref/ref.routes';
app.use('/api/ref', refRoutes);

// Cadastros
import fornecedoresRoutes from './modules/cadastros/fornecedores/fornecedores.routes';
app.use('/api/cadastros/fornecedores', fornecedoresRoutes);
import clientesRoutes from './modules/cadastros/clientes/clientes.routes';
app.use('/api/cadastros/clientes', clientesRoutes);
import clientesLocaisRoutes from './modules/cadastros/clientes-locais/clientes-locais.routes';
app.use('/api/cadastros/clientes-locais', clientesLocaisRoutes);
import produtosRoutes from './modules/cadastros/produtos/produtos.routes';
app.use('/api/cadastros/produtos', produtosRoutes);
import transportadorasRoutes from './modules/cadastros/transportadoras/transportadoras.routes';
app.use('/api/cadastros/transportadoras', transportadorasRoutes);
import motoristasRoutes from './modules/cadastros/motoristas/motoristas.routes';
app.use('/api/cadastros/motoristas', motoristasRoutes);
import veiculosRoutes from './modules/cadastros/veiculos/veiculos.routes';
app.use('/api/cadastros/veiculos', veiculosRoutes);
import proprietariosRoutes from './modules/cadastros/proprietarios/proprietarios.routes';
app.use('/api/cadastros/proprietarios', proprietariosRoutes);
import usuariosRoutes from './modules/cadastros/usuarios/usuarios.routes';
app.use('/api/cadastros/usuarios', usuariosRoutes);
import configRoutes from './modules/config/config.routes';
app.use('/api/config', configRoutes);
import financeiroRoutes from './modules/financeiro/financeiro.routes';
app.use('/api/financeiro', financeiroRoutes);
import livroCaixaRoutes from './modules/livro-caixa/livro-caixa.routes';
app.use('/api/livro-caixa', livroCaixaRoutes);
import comprasRoutes from './modules/compras/compras.routes';
app.use('/api/compras', comprasRoutes);
import devolucaoRoutes from './modules/devolucao/devolucao.routes';
app.use('/api/devolucao', devolucaoRoutes);
import processosRoutes from './modules/processos/processos.routes';
app.use('/api/processos', processosRoutes);
import fiscalRoutes from './modules/fiscal/fiscal.routes';
app.use('/api/fiscal', fiscalRoutes);
import emailRoutes from './modules/email/email.routes';
app.use('/api/email', emailRoutes);
import micRoutes from './modules/mic/mic.routes';
app.use('/api/mic', micRoutes);
import crtRoutes from './modules/crt/crt.routes';
app.use('/api/crt', crtRoutes);
// Módulo DFe (07/08/2026) — MDF-e cobre o trecho brasileiro; CT-e entra depois.
import mdfeRoutes from './modules/mdfe/mdfe.routes';
app.use('/api/mdfe', mdfeRoutes);
// Factura Proforma (08/08/2026) — serviço AVULSO, sem vínculo com o fluxo de exportação.
import proformaRoutes from './modules/proforma/proforma.routes';
app.use('/api/proforma', proformaRoutes);
import faturaRoutes from './modules/fatura/fatura.routes';
app.use('/api/faturas', faturaRoutes);
import chaveamentoRoutes from './modules/chaveamento/chaveamento.routes';
app.use('/api/chaveamento', chaveamentoRoutes);
import mapaEntradasRoutes from './modules/mapa-entradas/mapa-entradas.routes';
app.use('/api/mapa-entradas', mapaEntradasRoutes);
import relatoriosRoutes from './modules/relatorios/relatorios.routes';
app.use('/api/relatorios', relatoriosRoutes);
import dueRoutes from './modules/due/due.routes';
app.use('/api/due', dueRoutes);
// CCT (26/11/2026): manifestação dos dados de embarque do MIC pelo transportador — docs/due/CCT_MANIFESTACAO_2026-11-26.md
import cctRoutes from './modules/cct/cct.routes';
app.use('/api/cct', cctRoutes);

// Demais módulos de negócio entram aqui:
//   import memorandosRoutes from './modules/memorandos/memorandos.routes';
//   app.use('/api/memorandos', memorandosRoutes);

// ── Produção: o Node serve o frontend buildado (frontend/dist) ──
// (compilado roda em backend/dist/src/app.js → frontend/dist fica em ../../../frontend/dist)
const candidates = [
  path.resolve(__dirname, '../../../frontend/dist'),
  path.resolve(__dirname, '../../frontend/dist'),
  path.resolve(process.cwd(), '../frontend/dist'),
];
const frontendPath = candidates.find((p) => fs.existsSync(path.join(p, 'index.html')));
if (frontendPath) {
  app.use(express.static(frontendPath));
  // SPA fallback — ignora /api e /health
  app.get(/^\/(?!api|health).*/, (_req, res) => {
    res.sendFile(path.join(frontendPath, 'index.html'));
  });
}

app.use(errorHandler);

export default app;
