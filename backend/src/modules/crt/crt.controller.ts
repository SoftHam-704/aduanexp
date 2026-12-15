import { Request, Response, NextFunction } from 'express';
import { dueParaImpressao } from '../../shared/utils/due';

// CRT (Conhecimento Rodoviário de Transporte / Carta de Porte Internacional) — Fase 2.
// CRT 1:N MIC: agrupa vários MICs. Ao finalizar, os MICs-filhos recebem o nº do CRT
// (conhecimento + crt_id) e os processos têm a aba DUE/CRT atualizada (crt + mic).
// Nº do CRT = menor nº de MIC do grupo (mesma base BR6300), como no legado.

const HEADER_COLS = [
  'numero', 'data', 'prazo_entrega', 'memorando_id', 'cliente_id', 'transportadora_id',
  'local_emissao', 'local_responsabilidade', 'local_entrega',
  'cidade_emissao_id', 'cidade_transportador_id', 'cidade_entrega_id',
  'quantidade', 'peso_bruto', 'peso_liquido', 'peso_cubado', 'moeda_id',
  'valor', 'valor_declarado', 'valor_frete',
  'remetente', 'destinatario', 'consignatario', 'notificar', 'transportador',
  'documentos_anexos', 'fatura_comercial', 'registro_exportacao', 'due', 'observacoes',
];
const norm = (v: any) => (v === '' ? null : v);

/** GET /api/crt — lista os CRTs. */
export async function listCrt(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT c.id, c.numero, to_char(c.data,'DD/MM/YYYY') AS data, c.data AS data_iso, c.valor, c.peso_bruto,
             tr.nome AS transportadora_nome, cl.razao_social AS cliente_nome,
             (SELECT count(*) FROM mic m WHERE m.crt_id = c.id)::int AS mics,
             -- 11/12/2026 — leitura para a lista: local de entrega, frete e a moeda do CRT.
             c.local_entrega, c.valor_frete, mo.codigo AS moeda,
             du.processos_total, du.processos_com_due, du.dues
      FROM crt c
      -- Vínculo com a DU-E: processos das notas dos MICs deste CRT (mesmo critério da lista de MIC).
      LEFT JOIN LATERAL (
        SELECT count(DISTINCT p.id)::int AS processos_total,
               count(DISTINCT p.id) FILTER (WHERE COALESCE(NULLIF(p.numero_due,''), NULLIF(p.chave_due,'')) IS NOT NULL)::int AS processos_com_due,
               count(DISTINCT COALESCE(NULLIF(p.numero_due,''), NULLIF(p.chave_due,'')))::int AS dues
          FROM mic m
          JOIN mic_nfes_saida mn ON mn.mic_id = m.id
          JOIN nfes_saida ns ON ns.id = mn.nfe_saida_id
          JOIN processos p ON p.id = ns.processo_id
         WHERE m.crt_id = c.id AND m.ativo = true
      ) du ON true
      LEFT JOIN transportadoras tr ON tr.id = c.transportadora_id
      LEFT JOIN clientes cl ON cl.id = c.cliente_id
      LEFT JOIN public.moedas mo ON mo.id = c.moeda_id
      WHERE c.ativo = true ORDER BY c.data DESC NULLS LAST, c.numero DESC`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** GET /api/crt/proximo-numero — Cód. AANT + sequência PRÓPRIA do CRT, independente do MIC.
 *
 *  UAT 2026-08-01 — CORRIGIDO. Fonte de verdade agora é numeracao_fiscal (tipo 'CRT'), editável
 *  em Configurações → Transporte. Ofício do dono: "São independentes, e por uma razão simples:
 *  o CRT engloba vários MICs, a sequência nunca será a mesma." → linha própria para 'CRT', linha
 *  própria para 'MIC' (ver mic.controller.ts), contadores que não se cruzam.
 *
 *  FALLBACK (linha ainda não existe / DDL db/numeracao_mic_crt_2026-08-01.sql não rodou): antes
 *  este fallback devolvia o Cód. AANT PURO (ex.: "BR6300") quando não havia CRT anterior — bug
 *  gêmeo do que já foi corrigido no MIC (MIC_SEQ_DIGITOS): o AANT puro seria casado pelo regex
 *  /^(.*?)(\d+)$/ como prefixo+número e "consumido" como contador no CRT seguinte. Agora replica
 *  a mesma correção: sem registro anterior, nasce com a sequência ZERADA (AANT + 00001). */
import { seqDigitosAant } from '../../shared/utils/aant';
const CRT_SEQ_DIGITOS = 5;   // mesmo padrão do MIC: BR6300 + 03909

export async function proximoNumero(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const aant = (await db.query(`SELECT cod_aant FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0]?.cod_aant || '';
    const nf = (await db.query(`SELECT proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo = 'CRT'`)).rows[0];
    if (nf) {
      res.json({ success: true, data: { proximo: aant + String(nf.proximo_numero).padStart(seqDigitosAant(aant), '0') } });
      return;
    }
    // Fallback: comportamento antigo, agora com a correção do AANT puro replicada do MIC.
    const last = (await db.query(`SELECT numero FROM crt ORDER BY criado_em DESC LIMIT 1`)).rows[0]?.numero || '';
    const mm = String(last).match(/^(.*?)(\d+)$/);
    const proximo = mm
      ? mm[1] + String(BigInt(mm[2]) + 1n).padStart(mm[2].length, '0')
      : (aant ? aant + '1'.padStart(seqDigitosAant(aant), '0') : '');
    res.json({ success: true, data: { proximo } });
  } catch (e) { next(e); }
}

/** Avança numeracao_fiscal a partir do sufixo numérico do nº efetivamente gravado (mesmo padrão
 *  de mic.controller.ts — ver comentário lá: o sufixo são os ÚLTIMOS `seqDigitos` caracteres,
 *  NÃO "todos os dígitos finais" via regex genérico, porque o Cód. AANT também termina em
 *  dígitos). `proximo_numero <= sufixo` evita RETROCEDER o contador quando o operador digita,
 *  na mão, um número menor que o já registrado. Sem linha em numeracao_fiscal → não faz nada
 *  (nunca cria linha silenciosamente). */
async function avancarNumeracao(c: any, tipoDocumentoCodigo: string, numeroGravado: string, seqDigitos: number): Promise<void> {
  const raw = String(numeroGravado || '');
  if (raw.length < seqDigitos) return;
  const sufixo = raw.slice(-seqDigitos);
  if (!/^\d+$/.test(sufixo)) return; // formato inesperado (nº manual fora do padrão) — não mexe no contador
  const seq = BigInt(sufixo);
  await c.query(
    `UPDATE numeracao_fiscal SET proximo_numero = $1, atualizado_em = now()
       WHERE tipo_documento_codigo = $2 AND proximo_numero <= $3`,
    [Number(seq + 1n), tipoDocumentoCodigo, Number(seq)]);
}

/** GET /api/crt/mics-disponiveis[?crt_id=] — os MICs que podem entrar NESTA tela.
 *
 *  Mesma regra do MIC (ofício do dono, 2026-08-01): editando, só os MICs DESTE CRT; CRT novo, só os
 *  MICs ainda sem CRT. Antes devolvia "os deste CRT + todos os livres" ao editar, misturando o que
 *  já está fechado com o que ainda está solto. */
export async function micsDisponiveis(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const crtId = String(req.query.crt_id || '') || null;
    const rows = (await req.db!.query(`
      SELECT m.id, m.numero, to_char(m.data,'DD/MM/YYYY') AS data, m.valor, m.peso_bruto,
             m.crt_id, tr.nome AS transportadora_nome,
             (SELECT count(*) FROM mic_nfes_saida mn WHERE mn.mic_id = m.id)::int AS notas
      FROM mic m LEFT JOIN transportadoras tr ON tr.id = m.transportadora_id
      WHERE m.ativo = true
        AND (($1::uuid IS NULL AND m.crt_id IS NULL) OR m.crt_id = $1::uuid)
      ORDER BY m.numero`, [crtId])).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** GET /api/crt/sugeridos — "CRTs sugeridos" (28/11/2026): os MICs ativos que ainda não têm CRT, AGRUPADOS por
 *  importador + transportadora + DIA do MIC. Na Colorado, 103 MICs em 31 CRTs: cada grupo (dia, importador,
 *  transportadora) tem exatamente 1 CRT — nenhum CRT mistura dias, importadores ou transportadoras. Só LEITURA:
 *  o CRT nasce no formulário normal (que preenche o resto pela sugestão), com a conferência de quem está na tela.
 *  `outros_dias` avisa quando o mesmo importador + transportadora tem MICs soltos em OUTRO dia (o operador decide
 *  se junta, em "Novo CRT"). */
export async function sugeridos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT m.id, m.numero, m.data, to_char(m.data,'DD/MM/YYYY') AS data_fmt, m.valor, m.peso_bruto,
             m.cliente_id, c.razao_social AS cliente, m.transportadora_id, tr.nome AS transportadora,
             (SELECT count(*) FROM mic_nfes_saida mn WHERE mn.mic_id = m.id)::int AS notas
        FROM mic m
        LEFT JOIN clientes c ON c.id = m.cliente_id
        LEFT JOIN transportadoras tr ON tr.id = m.transportadora_id
       WHERE m.ativo = true AND m.crt_id IS NULL
       ORDER BY m.data, m.numero`)).rows;
    const grupos = new Map<string, any>();
    for (const r of rows) {
      const dia = r.data ? new Date(r.data).toISOString().slice(0, 10) : 'sem-data';
      const key = `${r.cliente_id || '-'}|${r.transportadora_id || '-'}|${dia}`;
      let g = grupos.get(key);
      if (!g) { g = { key, cliente: r.cliente || null, transportadora: r.transportadora || null, data: r.data_fmt || null, par: `${r.cliente_id || '-'}|${r.transportadora_id || '-'}`, mics: [], valor_total: 0, peso_total: 0, notas: 0, outros_dias: false }; grupos.set(key, g); }
      g.mics.push({ id: r.id, numero: r.numero, valor: r.valor, peso_bruto: r.peso_bruto, notas: r.notas });
      g.valor_total += Number(r.valor || 0); g.peso_total += Number(r.peso_bruto || 0); g.notas += r.notas;
    }
    const lista = [...grupos.values()];
    const porPar = new Map<string, number>();
    for (const g of lista) porPar.set(g.par, (porPar.get(g.par) || 0) + 1);
    for (const g of lista) { g.outros_dias = (porPar.get(g.par) || 0) > 1; delete g.par; }
    res.json({ success: true, data: lista });
  } catch (e) { next(e); }
}

/** POST /api/crt/sugestao { mic_ids } — agrega os dados dos MICs selecionados p/ o CRT. */
export async function sugestao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const ids: string[] = req.body?.mic_ids || [];
    if (!ids.length) { res.json({ success: true, data: {} }); return; }
    const mics = (await db.query(`
      SELECT m.numero, m.valor, m.frete, m.peso_bruto, m.peso_liquido, m.qtd_volumes, m.tipo_volumes,
             m.transportadora_id, m.cliente_id, m.alfandega_origem, m.alfandega_destino, m.local_destino, m.moeda_id
      FROM mic m WHERE m.id = ANY($1::uuid[])`, [ids])).rows;
    if (!mics.length) { res.json({ success: true, data: {} }); return; }
    // exportador (remetente) e importador (destinatário) — blocos impressos
    const em = (await db.query(`
      SELECT ce.razao_social, ce.cnpj, ce.inscricao_estadual AS ie, ce.endereco, ce.numero, ce.bairro, ce.cep, ce.uf, ce.email, ci.nome AS cidade
      FROM config_emitente ce LEFT JOIN public.cidades ci ON ci.codigo_ibge = ce.municipio_ibge LIMIT 1`)).rows[0] || {};
    const clientes = [...new Set(mics.map((m: any) => m.cliente_id).filter(Boolean))];
    const transps = [...new Set(mics.map((m: any) => m.transportadora_id).filter(Boolean))];
    const cli = clientes.length === 1 ? (await db.query(
      `SELECT c.razao_social, c.documento, c.endereco, c.numero, c.bairro, c.cidade, c.uf,
              upper(pa.nome_pt) AS pais
         FROM clientes c LEFT JOIN public.paises pa ON pa.id = c.pais_id WHERE c.id = $1`,
      [clientes[0]])).rows[0] : null;
    // NFs de todos os processos dos MICs
    const nfs = (await db.query(`
      SELECT DISTINCT p.numero, p.registro_exportacao, p.numero_due, p.chave_due, p.numero_fatura
      FROM mic m JOIN mic_nfes_saida mn ON mn.mic_id = m.id
      JOIN nfes_saida ns ON ns.id = mn.nfe_saida_id JOIN processos p ON p.id = ns.processo_id
      WHERE m.id = ANY($1::uuid[]) ORDER BY p.numero`, [ids])).rows;
    const nums = (nfs.map((n: any) => Number(n.numero)).filter((n: number) => !isNaN(n)) as number[]).sort((a, b) => a - b);
    const min = nums[0], max = nums[nums.length - 1];
    const nfsLabel = !nums.length ? '' : (min === max ? `${min}` : `${min} A ${max}`);
    const volMap = new Map<string, number>();
    for (const m of mics) if (Number(m.qtd_volumes)) { const k = (m.tipo_volumes || 'VOLUMES').toUpperCase(); volMap.set(k, (volMap.get(k) || 0) + Number(m.qtd_volumes)); }
    const partesVol = [...volMap.entries()].map(([esp, q]) => `${q} ${esp}`);
    // Preferência: numero_due (03/09/2026, campo dedicado) → chave_due SE tiver formato de DU-E
    // (é texto livre na tela do processo, e em 10/08/2026 uma anotação do operador — "RESTANTE
    // DA NOTA FISCAL --" — foi parar impressa sob o rótulo "DUE:" num MIC já na aduana) →
    // registro_exportacao (regime anterior). Antes a query nem buscava numero_due, então uma
    // DU-E já registrada no processo nunca chegava à sugestão do CRT (o print de 03/09 mostrava
    // "FACTURA COMERCIAL Nº 039/2026" sem a linha "DUE: …" ao lado).
    const due = nfs.map((n: any) => n.numero_due || dueParaImpressao(n.chave_due)).find(Boolean)
      || nfs.find((n: any) => n.registro_exportacao)?.registro_exportacao || '';
    const fatura = nfs.find((n: any) => n.numero_fatura)?.numero_fatura || '';
    const brl = (await db.query(`SELECT id FROM public.moedas WHERE codigo = 'BRL' LIMIT 1`)).rows[0]?.id || mics[0].moeda_id || null;
    res.json({ success: true, data: {
      transportadora_id: transps.length === 1 ? transps[0] : null,
      cliente_id: clientes.length === 1 ? clientes[0] : null,
      moeda_id: brl,
      peso_bruto: mics.reduce((s: number, m: any) => s + Number(m.peso_bruto || 0), 0) || null,
      peso_liquido: mics.reduce((s: number, m: any) => s + Number(m.peso_liquido || 0), 0) || null,
      valor: Number(mics.reduce((s: number, m: any) => s + Number(m.valor || 0), 0).toFixed(2)) || null,
      valor_declarado: Number(mics.reduce((s: number, m: any) => s + Number(m.valor || 0), 0).toFixed(2)) || null,
      valor_frete: Number(mics.reduce((s: number, m: any) => s + Number(m.frete || 0), 0).toFixed(2)) || null,
      local_emissao: localidade(em.cidade, em.uf, 'BRASIL') || cabeLocal(mics[0].alfandega_origem),
      local_responsabilidade: localidade(em.cidade, em.uf, 'BRASIL') || cabeLocal(mics[0].alfandega_origem),
      local_entrega: localidade(cli?.cidade, cli?.uf, cli?.pais) || cabeLocal(mics[0].local_destino || mics[0].alfandega_destino),
      quantidade: partesVol.length ? `${partesVol.join(' + ')} CONFORME DESCRITO NAS NFS: ${nfsLabel}, EM ANEXO.` : '',
      documentos_anexos: [nfsLabel ? `NFs de ${nfsLabel}` : '', fatura ? `FACTURA COMERCIAL Nº ${fatura}` : '', due ? `DUE: ${due}` : ''].filter(Boolean).join('\n'),
      registro_exportacao: nfs.find((n: any) => n.registro_exportacao)?.registro_exportacao || '', due, fatura_comercial: fatura,
      // Campo 1 — rótulos iguais aos do modelo do Delphi: "Cep:" e "CNPJ/MF n°: … Insc. Est: …".
      remetente: em.razao_social ? `${em.razao_social}\n${linhaEndereco(em.endereco, em.numero, em.bairro)}\nCep: ${em.cep || ''} ${em.cidade || ''} / ${em.uf || ''}\nCNPJ/MF n°: ${em.cnpj || ''} Insc. Est: ${em.ie || ''}` : '',
      destinatario: cli ? `${cli.razao_social}
${linhaEndereco(cli.endereco, cli.numero, cli.bairro)}
${cli.cidade || ''}/${cli.uf || ''}` : '',
      consignatario: cli ? `${cli.razao_social}
${linhaEndereco(cli.endereco, cli.numero, cli.bairro)}
${cli.cidade || ''}/${cli.uf || ''}` : '',
      notificar: cli ? `${cli.razao_social}
${linhaEndereco(cli.endereco, cli.numero, cli.bairro)}
${cli.cidade || ''}/${cli.uf || ''}` : '',
      transportador_id: transps[0] || null,
    } });
  } catch (e) { next(e); }
}

// UAT 2026-08-01: o CIMENTÃO tem `endereco` terminando em vírgula E o número repetido
// dentro da rua ("CALLE NANAWA N 118 C/PANCHITO LOPEZ," + numero "118"), então o
// join(', ') cru imprimia "…LOPEZ,, 118" no bloco do destinatário. O CRT é documento
// impresso que cruza a fronteira — lixo de concatenação ali é visível ao conferente.
// Limpa pontuação pendurada e não repete o número quando a rua já termina nele.
function linhaEndereco(endereco?: string, numero?: string, bairro?: string): string {
  const rua = String(endereco || '').trim().replace(/[,;\s]+$/, '');
  const num = String(numero || '').trim().replace(/[,;\s]+$/, '');
  // Ofício do dono (2026-08-01): "o endereço deve ser igual ao do cadastro do importador".
  // Portanto NÃO se omite nem se deduz nada — o bloco reproduz o cadastro. Uma versão anterior
  // detectava o número já presente na rua e o suprimia; isso imprimia diferente do cadastrado,
  // que é exatamente o que a regra proíbe. Se o número sai duplicado, o defeito é do cadastro
  // e se conserta lá (o legado registra numero = "S/N" quando o número já está na rua).
  // O único tratamento que resta é higiene de pontuação pendurada, que nunca é dado real.
  return [[rua, num].filter(Boolean).join(', '), String(bairro || '').trim()]
    .filter(Boolean).join(' ');
}

// Campos 5/7/8 do CRT: "Localidade, país e data". O legado imprime "CIDADE - UF / PAÍS".
/**
 * Localidade no formato do CRT: `PONTA PORÃ - MS / BRASIL`.
 *
 * ⚠️ Cheguei a mudar o campo 8 para `PEDRO JUAN CABALLERO/PY/PARAGUAI` porque é assim que sai no
 * CRT `BR630004026` da Colorado. **Revertido**: o CRT `BR598000807` da Cosmos, do mesmo Delphi,
 * imprime `PEDRO JUAN CABALLERO - PY / PARAGUAI` — o formato que já tínhamos. Os dois legados
 * discordam porque o texto é DIGITADO no cadastro de cada empresa, não gerado. Como o campo é
 * gravado no CRT e editável na tela, o default fica no formato único (06/08/2026).
 */
/** Tira o país do fim da localidade: "PONTA PORÃ - MS / BRASIL" → "PONTA PORÃ - MS". */
function semPais(local?: string): string {
  const partes = String(local || '').split('/').map((p) => p.trim()).filter(Boolean);
  if (partes.length <= 1) return partes[0] || '';
  return partes.slice(0, -1).join(' / ');
}

/** Campos 5, 7 e 8 do CRT: varchar(40), o tamanho do quadro no formulário oficial. */
const MAX_LOCAL = 40;
const LOCAL_COLS = ['local_emissao', 'local_responsabilidade', 'local_entrega'] as const;
const ROTULO_LOCAL: Record<string, string> = { local_emissao: 'Local de emissão', local_responsabilidade: 'Local de responsabilidade', local_entrega: 'Local/país de entrega' };

/** Sugestão "Cidade - UF / PAÍS" que CABE em 40 (04/12/2026: "PEDRO JUAN CABALLERO - AMAMBAY / PARAGUAI"
 *  tem 41 e o salvar quebrava com o erro cru do banco). Encolhe tirando a UF, depois o país. */
function localidade(cidade?: string, uf?: string, pais?: string): string {
  const ci = String(cidade || '').trim(); if (!ci) return '';
  const u = String(uf || '').trim(), pa = String(pais || '').trim();
  const opcoes = [[ci + (u ? ` - ${u}` : ''), pa], [ci, pa], [ci + (u ? ` - ${u}` : '')], [ci]]
    .map((p) => p.filter(Boolean).join(' / '));
  return opcoes.find((s) => s.length <= MAX_LOCAL) ?? ci.slice(0, MAX_LOCAL);
}
const cabeLocal = (s?: string | null) => String(s || '').slice(0, MAX_LOCAL);

/** Recusa com mensagem de negócio o local que não cabe no quadro (antes: 500 com o texto do Postgres). */
function localGrandeDemais(body: any): string | null {
  for (const k of LOCAL_COLS) {
    const v = body?.[k];
    if (typeof v === 'string' && v.trim().length > MAX_LOCAL)
      return `${ROTULO_LOCAL[k]} tem ${v.trim().length} caracteres; o quadro do CRT aceita até ${MAX_LOCAL}. Abrevie (ex.: a UF do Paraguai como "PY").`;
  }
  return null;
}

async function carregarCrt(db: any, id: string) {
  const c = (await db.query(`
    SELECT c.*, tr.nome AS transportadora_nome, cl.razao_social AS cliente_nome, m.referencia AS memorando_ref
    FROM crt c LEFT JOIN transportadoras tr ON tr.id = c.transportadora_id
    LEFT JOIN clientes cl ON cl.id = c.cliente_id LEFT JOIN memorandos m ON m.id = c.memorando_id WHERE c.id = $1`, [id])).rows[0];
  if (!c) return null;
  c.mics = (await db.query(`SELECT id, numero, to_char(data,'DD/MM/YYYY') AS data, valor FROM mic WHERE crt_id = $1 ORDER BY numero`, [id])).rows;
  return c;
}

/** GET /api/crt/:id/print-doc — Carta de Porte (campos 1-26) p/ impressão do formulário oficial. */
export async function getCrtPrint(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const c = (await db.query(`
      SELECT c.*, to_char(c.data,'DD/MM/YYYY') AS data_fmt, to_char(c.prazo_entrega,'DD/MM/YYYY') AS prazo_fmt,
             mo.codigo_num AS moeda_num, mo.simbolo AS moeda_simbolo
      FROM crt c LEFT JOIN public.moedas mo ON mo.id = c.moeda_id WHERE c.id = $1`, [id])).rows[0];
    if (!c) { res.status(404).json({ success: false, message: 'CRT não encontrado.' }); return; }
    // Campo 3 — bloco do transportador (com CNPJ/IE/email)
    let transportador = c.transportador || '';
    if (c.transportadora_id) {
      const t = (await db.query(`
        SELECT tr.nome, tr.endereco, tr.numero, tr.bairro, tr.uf, tr.cnpj, tr.inscricao_estadual AS ie, tr.email, ci.nome AS cidade
        FROM transportadoras tr LEFT JOIN public.cidades ci ON ci.id = tr.cidade_id WHERE tr.id = $1`, [c.transportadora_id])).rows[0];
      if (t) transportador = [
        t.nome, [t.endereco, t.numero].filter(Boolean).join(', '), t.bairro,
        [t.cidade && `${t.cidade} - ${t.uf || ''}`, 'BRASIL'].filter(Boolean).join(' / '),
        [t.cnpj && `CNPJ: ${t.cnpj}`, t.ie && `I/E: ${t.ie}`].filter(Boolean).join(' '),
        t.email && `Email: ${t.email}`,
      ].filter(Boolean).join('\n');
    }
    // 28/11/2026 (plano 3.8): o CRT guarda "Documentos anexos" como TEXTO digitado/sugerido no dia em que foi
    // criado. Se a DU-E só foi registrada DEPOIS (o João lança a DU-E antes do MIC/CRT, mas o nº do Portal chega
    // quando ele registra), o texto ficou sem "DUE: …" embora os processos já tenham o numero_due. Na impressão
    // completa-se a linha a partir dos processos dos MICs — sem gravar nada e sem mexer no que já foi digitado.
    let documentosAnexos: string = c.documentos_anexos || '';
    if (!/DUE\s*:/i.test(documentosAnexos)) {
      const dues = (await db.query(`
        SELECT DISTINCT p.numero_due
          FROM mic m JOIN mic_nfes_saida mn ON mn.mic_id = m.id
          JOIN nfes_saida ns ON ns.id = mn.nfe_saida_id JOIN processos p ON p.id = ns.processo_id
         WHERE m.crt_id = $1 AND m.ativo AND NULLIF(p.numero_due, '') IS NOT NULL
         ORDER BY p.numero_due`, [id])).rows
        .map((r: any) => dueParaImpressao(r.numero_due)).filter(Boolean);
      if (dues.length) documentosAnexos = [documentosAnexos, `DUE: ${dues.join(' / ')}`].filter(Boolean).join('\n');
    }
    const meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const dt = c.data ? new Date(c.data) : null;
    // Campo 25 assina "04 ago 2026" — dia com DOIS dígitos, como no modelo. Saía "6 ago 2026".
    const dataCurta = dt ? `${String(dt.getUTCDate()).padStart(2, '0')} ${meses[dt.getUTCMonth()]} ${dt.getUTCFullYear()}` : '';
    const moeda = c.moeda_num ? `${c.moeda_num} (${c.moeda_simbolo || ''})`.trim() : (c.moeda_simbolo || '');
    res.json({ success: true, data: {
      numero: c.numero,                                                   // 2
      remetente: c.remetente || '',                                       // 1
      transportador,                                                      // 3
      destinatario: c.destinatario || '',                                 // 4
      local_emissao: c.local_emissao || '', data_emissao: c.data_fmt || '',           // 5
      consignatario: c.consignatario || '',                              // 6
      local_responsabilidade: c.local_responsabilidade || '', data_responsabilidade: c.data_fmt || '', // 7
      // Campo 8 leva data no modelo, e `prazo_entrega` quase nunca é digitado (a entrega é no
      // mesmo dia — Ponta Porã e Pedro Juan Caballero são cidades coladas na fronteira). Sem
      // fallback o campo saía sem data, diferente dos campos 5 e 7 ao lado.
      local_entrega: c.local_entrega || '', data_entrega: c.prazo_fmt || c.data_fmt || '',      // 8
      notificar: c.notificar || '',                                      // 9
      quantidade: c.quantidade || '',                                    // 11
      peso_bruto: Number(c.peso_bruto || 0), peso_liquido: Number(c.peso_liquido || 0), peso_cubado: Number(c.peso_cubado || 0), // 12-14
      valor: Number(c.valor || 0), moeda,                                // 15-16
      valor_frete: Number(c.valor_frete || 0),                           // 17
      // Campo 17 tem uma PRIMEIRA COLUNA que estava faltando: o TRECHO do frete, escrito em três
      // linhas — origem / "A" / destino —, como no CRT BR598000807 da Cosmos ("Ponta Porã - MS /
      // A / Pedro Juan Caballero - PY"). Vem dos campos 5 e 8 SEM o país: quem lê o quadro de
      // gastos quer saber o percurso cobrado, e o país já está logo acima. (06/08/2026)
      gastos_origem: semPais(c.local_responsabilidade || c.local_emissao),
      gastos_destino: semPais(c.local_entrega),
      valor_declarado: Number(c.valor_declarado || 0),                   // 18
      documentos_anexos: documentosAnexos,                               // 19
      observacoes: c.observacoes || '',                                  // 24
      transportadora_nome: transportador.split('\n')[0] || '',           // 25
      data_curta: dataCurta,                                             // 25
    } });
  } catch (e) { next(e); }
}

/** GET /api/crt/:id */
export async function getCrt(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const c = await carregarCrt(req.db!, req.params.id);
    if (!c) { res.status(404).json({ success: false, message: 'CRT não encontrado.' }); return; }
    res.json({ success: true, data: c });
  } catch (e) { next(e); }
}

/**
 * GET /api/crt/:id/frete-doc — dados da FATURA DE FRETE (documento comercial do exportador cobrando o frete do
 * importador; NÃO é documento fiscal). Tudo sai do CRT: número, data, importador, trecho e valor do frete; o nº da
 * fatura comercial é o do CRT ou, na falta, o dos processos dos MICs. A moeda NÃO vem do CRT: no CRT o frete
 * costuma estar em R$ e a fatura de frete é em US$ — quem escolhe é a tela de impressão (padrão US$).
 */
export async function getCrtFrete(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const c = (await db.query(`
      SELECT c.numero, to_char(c.data,'DD/MM/YYYY') AS data_fmt, c.local_emissao, c.local_responsabilidade, c.local_entrega,
             c.valor_frete, c.fatura_comercial,
             cl.razao_social AS imp_nome, cl.documento AS imp_doc, cl.endereco AS imp_end, cl.numero AS imp_num,
             cl.cidade AS imp_cidade, pa.codigo_iso AS imp_pais
      FROM crt c LEFT JOIN clientes cl ON cl.id = c.cliente_id LEFT JOIN public.paises pa ON pa.id = cl.pais_id
      WHERE c.id = $1`, [id])).rows[0];
    if (!c) { res.status(404).json({ success: false, message: 'CRT não encontrado.' }); return; }
    let fatura = String(c.fatura_comercial || '').trim();
    if (!fatura) {
      fatura = (await db.query(`
        SELECT string_agg(DISTINCT p.numero_fatura, ' / ') AS f
          FROM mic m JOIN mic_nfes_saida mn ON mn.mic_id = m.id
          JOIN nfes_saida ns ON ns.id = mn.nfe_saida_id JOIN processos p ON p.id = ns.processo_id
         WHERE m.crt_id = $1 AND m.ativo AND NULLIF(p.numero_fatura, '') IS NOT NULL`, [id])).rows[0]?.f || '';
    }
    const em = (await db.query(`
      SELECT ce.razao_social, ce.cnpj, ce.endereco, ce.numero, ce.bairro, ce.cep, ce.uf, ce.telefone, ce.email,
             ce.logotipo, ci.nome AS cidade
      FROM config_emitente ce LEFT JOIN public.cidades ci ON ci.codigo_ibge = ce.municipio_ibge LIMIT 1`)).rows[0] || {};
    // O cadastro guarda "Cidade - EX / PAÍS" para destinos no exterior: o "EX" (UF) não faz sentido num documento comercial.
    const limpa = (v?: string) => String(v || '').replace(/\s*-\s*EX\b/i, '').trim();
    const destino = limpa(c.local_entrega);
    res.json({ success: true, data: {
      numero: c.numero, data: c.data_fmt || '', fatura,
      importador: { nome: c.imp_nome || '', documento: c.imp_doc || '',
        endereco: [[c.imp_end, c.imp_num].filter(Boolean).join(', '), [c.imp_cidade, c.imp_pais].filter(Boolean).join(' – ')].filter(Boolean).join(' - ') },
      origem: limpa(c.local_responsabilidade || c.local_emissao), destino, porto_descarga: destino,
      valor_frete: Number(c.valor_frete || 0),
      emitente: { nome: em.razao_social || '', cnpj: em.cnpj || '', endereco: [em.endereco, em.numero].filter(Boolean).join(', '), bairro: em.bairro || '',
        cep: em.cep || '', cidade: em.cidade || '', uf: em.uf || '', telefone: em.telefone || '', email: em.email || '' },
      logo: em.logotipo || null,
    } });
  } catch (e) { next(e); }
}

/** CCT (revisão 26/11/2026, achado 6): MIC manifestado (ou em andamento) no CCT em PRODUÇÃO leva o CRT junto
 *  no XML — o CRT dele não pode mudar, sumir, nem o MIC ser religado a outro CRT. Tenant sem a migration = sem trava. */
class TravaCct extends Error {}
async function checarTravaCct(c: any, crtId: string | null, micIds: string[]): Promise<void> {
  // Dentro de transação um 42P01 ABORTA tudo (25P02 depois) — checar a existência da tabela sem gerar erro.
  if (!(await c.query(`SELECT to_regclass('mic_manifestacoes_cct') IS NOT NULL AS ok`)).rows[0].ok) return;
  try {
    const r = (await c.query(`
      SELECT m.numero FROM mic m
       WHERE (m.crt_id = $1 OR m.id = ANY($2::uuid[]))
         AND EXISTS (SELECT 1 FROM mic_manifestacoes_cct z WHERE z.mic_id = m.id AND z.viva AND z.ambiente = 'producao')
       FOR UPDATE OF m`, [crtId, micIds])).rows;
    if (r.length) throw new TravaCct(`MIC ${r.map((x: any) => x.numero).join(', ')} já manifestado no CCT (produção) — o CRT dele não pode mais ser alterado, excluído nem trocado.`);
  } catch (e: any) {
    if (e instanceof TravaCct) throw e;
    if (e?.code !== '42P01') throw e;
  }
}

/** Vincula os MICs ao CRT (conhecimento + crt_id) e atualiza a aba DUE/CRT dos processos. */
async function vincular(c: any, crtId: string, crtNumero: string, micIds: string[]) {
  // limpa processos dos MICs atualmente neste CRT
  await c.query(`
    UPDATE processos p SET crt = NULL, mic = NULL, atualizado_em = now()
    FROM (SELECT DISTINCT ns.processo_id FROM mic m JOIN mic_nfes_saida mn ON mn.mic_id = m.id JOIN nfes_saida ns ON ns.id = mn.nfe_saida_id WHERE m.crt_id = $1) s
    WHERE p.id = s.processo_id`, [crtId]);
  // UAT 2026-08-01: gravava só `conhecimento` e deixava `crt_numero` NULL — mas a grade do MIC
  // (coluna "CRT") e o formulário ("CRT / Conhecimento") leem `crt_numero`. Resultado: o CRT
  // finalizava, o vínculo existia no banco, e o operador via "—" na tela do MIC.
  // As duas colunas guardam o MESMO fato (campo 23 do MIC/DTA = nº do conhecimento = nº do CRT).
  // 🔧 PENDENTE consolidar numa só — enquanto convivem, escrever e limpar as DUAS, sempre juntas.
  await c.query(`UPDATE mic SET crt_id = NULL, conhecimento = NULL, crt_numero = NULL WHERE crt_id = $1`, [crtId]);
  for (const mid of micIds) await c.query(`UPDATE mic SET crt_id = $1, conhecimento = $2, crt_numero = $2 WHERE id = $3`, [crtId, crtNumero, mid]);
  // grava crt + mic na aba DUE/CRT dos processos dos MICs vinculados
  await c.query(`
    UPDATE processos p SET crt = $2, mic = s.micnum, atualizado_em = now()
    FROM (SELECT DISTINCT ns.processo_id, m.numero AS micnum FROM mic m JOIN mic_nfes_saida mn ON mn.mic_id = m.id JOIN nfes_saida ns ON ns.id = mn.nfe_saida_id WHERE m.crt_id = $1) s
    WHERE p.id = s.processo_id`, [crtId, crtNumero]);
}

/** POST /api/crt — cria o CRT e vincula os MICs (finaliza o vínculo). */
export async function createCrt(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const body = req.body || {};
    if (!String(body.numero || '').trim()) { res.status(400).json({ success: false, message: 'Informe o número do CRT.' }); return; }
    const grande = localGrandeDemais(body);
    if (grande) { res.status(400).json({ success: false, message: grande }); return; }
    const cols = HEADER_COLS.filter((k) => body[k] !== undefined);
    const id = await db.transaction(async (c: any) => {
      if (Array.isArray(body.mic_ids) && body.mic_ids.length) await checarTravaCct(c, null, body.mic_ids);
      const ins = await c.query(`INSERT INTO crt (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, cols.map((k) => norm(body[k])));
      const crtId = ins.rows[0].id;
      if (Array.isArray(body.mic_ids)) await vincular(c, crtId, body.numero, body.mic_ids);
      const aantCfg = (await c.query(`SELECT cod_aant FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0]?.cod_aant;
      await avancarNumeracao(c, 'CRT', body.numero, seqDigitosAant(aantCfg));
      return crtId;
    });
    res.json({ success: true, data: await carregarCrt(db, id) });
  } catch (e: any) {
    if (e instanceof TravaCct) { res.status(409).json({ success: false, message: e.message }); return; }
  // A-10 (UAT 2026-08-01): sem esta tradução, número duplicado subia como 500 com a mensagem
  // crua do Postgres e o operador perdia o formulário inteiro (cabeçalho + veículos +
  // motoristas + notas). Aconteceu ao vivo: o contador de numeracao_fiscal estava em 1 e o
  // BR630000001 já existia. 409 com mensagem de negócio + o número que colidiu.
    if (e?.code === '23505') {
      res.status(409).json({ success: false, error: 'NUMERO_CRT_DUPLICADO',
        message: `Já existe CRT com o número informado. Ajuste "Próximo nº do CRT" em Configurações → Transporte e tente de novo.` });
      return;
    }
    next(e);
  }
}

/** PUT /api/crt/:id — atualiza + revincula MICs. */
export async function updateCrt(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params; const body = req.body || {};
    const grande = localGrandeDemais(body);
    if (grande) { res.status(400).json({ success: false, message: grande }); return; }
    const cols = HEADER_COLS.filter((k) => body[k] !== undefined);
    await db.transaction(async (c: any) => {
      await checarTravaCct(c, id, Array.isArray(body.mic_ids) ? body.mic_ids : []);
      if (cols.length) {
        const set = cols.map((k, i) => `${k} = $${i + 1}`).join(', ');
        await c.query(`UPDATE crt SET ${set}, atualizado_em = now() WHERE id = $${cols.length + 1}`, [...cols.map((k) => norm(body[k])), id]);
      }
      if (Array.isArray(body.mic_ids)) await vincular(c, id, body.numero, body.mic_ids);
    });
    const c = await carregarCrt(db, id);
    if (!c) { res.status(404).json({ success: false, message: 'CRT não encontrado.' }); return; }
    res.json({ success: true, data: c });
  } catch (e) {
    if (e instanceof TravaCct) { res.status(409).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

/** DELETE /api/crt/:id — desvincula MICs/processos e exclui. */
export async function deleteCrt(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    await db.transaction(async (c: any) => {
      await checarTravaCct(c, id, []);
      await vincular(c, id, '', []); // limpa mics + processos
      await c.query(`DELETE FROM crt WHERE id = $1`, [id]);
    });
    res.json({ success: true });
  } catch (e: any) {
    if (e instanceof TravaCct) { res.status(409).json({ success: false, message: e.message }); return; }
    // FK RESTRICT due.crt_id → crt (db/due_por_crt_2026-11-24.sql): CRT com DU-E (mesmo rascunho) não some.
    if (e?.code === '23503' && e?.constraint === 'fk_due_crt') {
      res.status(409).json({ success: false, error: 'CRT_COM_DUE', message: 'CRT tem DU-E vinculada — resolva/exclua a DU-E antes de excluir o CRT.' });
      return;
    }
    next(e);
  }
}
