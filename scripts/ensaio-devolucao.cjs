/**
 * ENSAIO DA DEVOLUÇÃO EM HOMOLOGAÇÃO — roda NO SERVIDOR (onde vivem as credenciais da ACBr).
 *
 * Por que existe: em 31/08/2026 a 1ª emissão real do módulo morreu num 400 de CONTRATO da ACBr
 * (`orig` como texto). A Colorado está em PRODUÇÃO — cada tentativa lá é uma nota de verdade.
 * Este script transmite o MESMO caso pelo tenant de homologação, para os erros de contrato
 * aparecerem sem custar documento fiscal.
 *
 * O que faz:
 *   1. lê o rascunho REAL da devolução no tenant de produção (XML, itens, transporte)
 *   2. remonta o payload com o emitente do tenant de HOMOLOGAÇÃO
 *   3. transmite à ACBr em homologação e mostra o retorno
 *
 * ⚠️ SOMENTE LEITURA no banco. Não grava nfes_saida, não avança numeração, não altera rascunho.
 *
 * Uso: node scripts/ensaio-devolucao.cjs <schema-origem> <schema-homologacao>
 */
const path = require('path');
const BACK = path.join(__dirname, '..', 'backend');
const req = (m) => require(path.join(BACK, 'node_modules', m));
req('dotenv').config({ path: path.join(BACK, '.env') });
const { Client } = req('pg');
const dist = (m) => require(path.join(BACK, 'dist', 'src', m));
const { parseNotaFiscalCompleta } = dist('modules/devolucao/nfe-fiscal');
const { buildDevolucaoPayload } = dist('modules/devolucao/devolucao-payload');
const { emitirNfe, consultarNfe } = dist('services/acbr.service');

const [, , origem, homolog] = process.argv;
if (!origem || !homolog) { console.error('uso: node scripts/ensaio-devolucao.cjs <schema-origem> <schema-homologacao>'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function conecta() {
  return new Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD, ssl: false });
}

(async () => {
  const c = await conecta(); await c.connect();

  await c.query(`SET search_path TO "${origem}", public`);
  const v = (await c.query(
    `SELECT id, chave_referenciada, xml_origem, observacoes, modalidade_frete, qtd_volumes,
            especie_volumes, marca_volumes, peso_bruto, peso_liquido,
            transportadora_nome, transportadora_documento, transportadora_ie,
            transportadora_endereco, transportadora_municipio, transportadora_uf,
            veiculo_placa, veiculo_uf, veiculo_rntrc
       FROM vendas_locais WHERE finalidade='DEVOLUCAO' ORDER BY criado_em DESC LIMIT 1`)).rows[0];
  if (!v) { console.error(`Nenhum rascunho de devolução em ${origem}.`); process.exit(1); }
  const itensSel = (await c.query(
    `SELECT numero_item_origem, quantidade, cfop FROM vendas_locais_itens
      WHERE venda_id=$1 ORDER BY numero_item_origem`, [v.id])).rows;

  console.log('═'.repeat(72));
  console.log(`  ENSAIO · rascunho de ${origem} transmitido como ${homolog} (HOMOLOGAÇÃO)`);
  console.log(`  origem: NF-e chave ${v.chave_referenciada} · ${itensSel.length} item(ns)`);
  console.log('═'.repeat(72));

  await c.query(`SET search_path TO "${homolog}", public`);
  const ce = (await c.query(
    `SELECT cnpj, razao_social, inscricao_estadual AS ie, crt, endereco, numero, bairro, uf, cep,
            municipio_ibge, telefone AS fone, ambiente, certificado_enviado_em
       FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0] || {};
  if (Number(ce.ambiente) === 1) { console.error(`✗ ${homolog} está em PRODUÇÃO. Abortado — o ensaio só roda em homologação.`); process.exit(1); }
  if (!ce.certificado_enviado_em) { console.error(`✗ ${homolog} sem certificado na ACBr.`); process.exit(1); }
  const municipioNome = (await c.query(
    `SELECT nome FROM public.cidades WHERE codigo_ibge=$1 LIMIT 1`, [ce.municipio_ibge])).rows[0]?.nome || '';
  // Número alto e fora da faixa usada: ensaio não pode disputar série com nada.
  const numero = 900000 + Math.floor(Math.random() * 90000);

  const nf = parseNotaFiscalCompleta(v.xml_origem);
  const payload = buildDevolucaoPayload({
    nf, numero, ambiente: 'homologacao',
    sel: itensSel.map((r) => ({ numero_item: Number(r.numero_item_origem), quantidade: Number(r.quantidade), cfop_manual: r.cfop })),
    emit: { cnpj: ce.cnpj, razao_social: ce.razao_social, ie: ce.ie, crt: Number(ce.crt) || 3,
      endereco: ce.endereco, numero: ce.numero, bairro: ce.bairro, uf: ce.uf, cep: ce.cep,
      municipio_ibge: ce.municipio_ibge, municipio_nome: municipioNome, fone: ce.fone },
    transporte: {
      modFrete: v.modalidade_frete ?? '1', qVol: v.qtd_volumes ?? undefined,
      esp: v.especie_volumes ?? undefined, marca: v.marca_volumes ?? undefined,
      pesoB: v.peso_bruto ?? undefined, pesoL: v.peso_liquido ?? undefined,
      transportadora_nome: v.transportadora_nome ?? undefined,
      transportadora_documento: v.transportadora_documento ?? undefined,
      transportadora_ie: v.transportadora_ie ?? undefined,
      transportadora_endereco: v.transportadora_endereco ?? undefined,
      transportadora_municipio: v.transportadora_municipio ?? undefined,
      transportadora_uf: v.transportadora_uf ?? undefined,
      veiculo_placa: v.veiculo_placa ?? undefined, veiculo_uf: v.veiculo_uf ?? undefined,
      veiculo_rntrc: v.veiculo_rntrc ?? undefined,
    },
    observacoes: v.observacoes || '',
  });
  await c.end();

  console.log(`\nemitente do ensaio: ${ce.razao_social} · ${ce.cnpj} · ${ce.uf} · nº ${numero}`);
  console.log(`total da nota: R$ ${payload.infNFe.total.ICMSTot.vNF.toFixed(2)}`);

  let id = '';
  try {
    const reg = await emitirNfe('homologacao', payload);
    id = String(reg?.id || '');
    console.log(`\n✓ ACBr ACEITOU o JSON — id ${id}`);
  } catch (e) {
    console.log(`\n✗ ACBr RECUSOU o payload:\n   ${e.message}`);
    process.exit(1);
  }

  for (let i = 0; i < 8; i++) {
    const cons = await consultarNfe('homologacao', id);
    const au = cons?.autorizacao || {};
    if (au.codigo_status) {
      const ok = Number(au.codigo_status) === 100;
      console.log(`\n${ok ? '✓ AUTORIZADA' : '✗ REJEITADA'} · cStat ${au.codigo_status} · ${au.motivo_status || ''}`);
      if (au.chave_acesso) console.log(`   chave ${au.chave_acesso}`);
      console.log('\n' + '═'.repeat(72));
      console.log(ok ? '  Contrato e regra fiscal validados. Pode emitir em produção.'
                     : '  Rejeição da SEFAZ — corrigir antes de tentar em produção.');
      console.log('═'.repeat(72));
      process.exit(ok ? 0 : 1);
    }
    await sleep(1500);
  }
  console.log('\n… sem retorno da SEFAZ em 12s (ainda PROCESSANDO). id ' + id);
})().catch((e) => { console.error('ERRO', e.message); process.exit(1); });
