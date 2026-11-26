/**
 * CHECK DE MENU ÓRFÃO — roda no build, antes do tsc.
 *
 * Falha o build se algum item do menu apontar para um caminho SEM tela de verdade.
 *
 * Por que isso existe (21/08/2026): o App tem rotas curinga
 *   <Route path="/:group" element={<ModulePlaceholder />} />
 *   <Route path="/:group/:item" element={<ModulePlaceholder />} />
 * então item de menu quebrado NÃO dá 404 — abre um "em construção" e ninguém percebe.
 * Foi assim que "Vendas Locais", "Relatórios", "Reconciliação", "Contas a Receber",
 * "Tabelas" e "Importar XML" ficaram no ar apontando para lugar nenhum, alguns por meses.
 * Menu que promete o que não existe corrói a confiança na ferramenta inteira.
 *
 * O check ignora de propósito o ModulePlaceholder: é justamente ele que mascarava o problema.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const APP = path.join(SRC, 'App.tsx');
const MENU = path.join(SRC, 'shared', 'components', 'layout', 'BarraLateral.tsx');

const app = fs.readFileSync(APP, 'utf8');
const menu = fs.readFileSync(MENU, 'utf8');

// Rotas REAIS: <Route path="..." element={<Algo ... />} /> — exceto placeholder e redirect.
const IGNORAR = /ModulePlaceholder|Navigate/;
const rotas = [...app.matchAll(/<Route\s+path="([^"]+)"\s+element=\{<([A-Za-z0-9_]+)/g)]
  .filter((m) => !IGNORAR.test(m[2]))
  .map((m) => m[1]);

/** '/relatorios/:rel' casa com '/relatorios/notas-entrada'. */
const casa = (rota, alvo) => {
  const r = rota.split('/').filter(Boolean);
  const a = alvo.split('/').filter(Boolean);
  if (r.length !== a.length) return false;
  return r.every((seg, i) => seg.startsWith(':') || seg === a[i]);
};

const itens = [...menu.matchAll(/\{\s*label:\s*'([^']+)',\s*to:\s*'([^']+)'/g)]
  .map((m) => ({ label: m[1], to: m[2] }));

const orfaos = itens.filter((it) => !rotas.some((r) => casa(r, it.to)));

if (orfaos.length) {
  console.error('\n✗ MENU ÓRFÃO — item aponta para caminho sem tela:\n');
  for (const o of orfaos) console.error(`    "${o.label}"  →  ${o.to}`);
  console.error('\n  Duas saídas: construir a tela e registrar a rota em App.tsx,');
  console.error('  ou remover o item de BarraLateral.tsx até a tela existir.');
  console.error('  (o curinga ModulePlaceholder NÃO conta — é ele que esconde o problema)\n');
  process.exit(1);
}

console.log(`✓ menu: ${itens.length} itens, todos com tela (${rotas.length} rotas reais)`);
