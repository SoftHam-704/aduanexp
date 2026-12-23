import { Request, Response, NextFunction } from 'express';
import { dueParaImpressao } from '../../shared/utils/due';

// MIC (Manifesto Internacional de Cargas) — Fase 2 transporte.
// Cada MIC = um caminhão; agrupa NF-es de exportação AUTORIZADAS (o gerente encaixa
// a carga conforme a capacidade). Fluxo: escolhe as notas autorizadas → preenche o transporte.

const HEADER_COLS = [
  'numero', 'data', 'data_retorno', 'local_origem', 'local_destino', 'transportadora_id', 'cliente_id',
  'moeda_id', 'cidade_destino_id', 'origem_mercadoria', 'valor', 'frete', 'seguro',
  'tipo_volumes', 'qtd_volumes', 'marca_volumes', 'peso_bruto', 'peso_liquido',
  'remetente', 'destinatario', 'consignatario', 'capacidade', 'doc_transporte', 'transito_aduaneiro',
  'crt_numero', 'conhecimento', 'fatura_comercial', 'registro_exportacao',
  'alfandega_origem', 'alfandega_destino', 'rota_id', 'observacoes',
];
const norm = (v: any) => (v === '' ? null : v);

/** GET /api/mic — lista os manifestos. */
export async function listMic(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT m.id, m.numero, to_char(m.data,'DD/MM/YYYY') AS data, m.crt_numero, m.valor, m.peso_bruto, m.data AS data_iso,
             tr.nome AS transportadora_nome, c.razao_social AS cliente_nome,
             (SELECT count(*) FROM mic_nfes_saida mn WHERE mn.mic_id = m.id)::int AS notas,
             COALESCE(vc.veiculos, '[]'::json) AS veiculos,
             -- 11/12/2026 — leitura para a lista: motorista titular e a situação da DU-E dos processos das notas do MIC.
             (SELECT mm.nome FROM mic_motoristas mm WHERE mm.mic_id = m.id ORDER BY (mm.papel::text = 'titular') DESC, mm.id LIMIT 1) AS motorista_nome,
             du.processos_total, du.processos_com_due
      FROM mic m
      LEFT JOIN LATERAL (
        SELECT count(DISTINCT p.id)::int AS processos_total,
               count(DISTINCT p.id) FILTER (WHERE COALESCE(NULLIF(p.numero_due,''), NULLIF(p.chave_due,'')) IS NOT NULL)::int AS processos_com_due
          FROM mic_nfes_saida mn
          JOIN nfes_saida ns ON ns.id = mn.nfe_saida_id
          JOIN processos p ON p.id = ns.processo_id
         WHERE mn.mic_id = m.id
      ) du ON true
      LEFT JOIN transportadoras tr ON tr.id = m.transportadora_id
      LEFT JOIN clientes c ON c.id = m.cliente_id
      -- 11/12/2026: placas da lista = retrato gravado no MIC (mic_veiculos); do cadastro vem só a UF.
      -- Uma agregação para a lista inteira (nada de consulta por MIC).
      LEFT JOIN (
        -- marca/chassi/renavam = o que sai no campo 12 do MIC (a busca da lista acha por eles).
        -- to_jsonb: nem todo schema tem a cópia congelada em mic_veiculos; sem ela vale o cadastro.
        SELECT mv.mic_id, json_agg(json_build_object('papel', mv.papel, 'placa', mv.placa, 'uf', v.uf,
                 'marca', mv.marca,
                 'chassi', COALESCE(to_jsonb(mv)->>'chassi', to_jsonb(v)->>'chassi'),
                 'renavam', COALESCE(to_jsonb(mv)->>'renavam', to_jsonb(v)->>'renavam'))
                 ORDER BY array_position(ARRAY['cavalo','reboque','semi']::text[], mv.papel::text), mv.placa) AS veiculos
          FROM mic_veiculos mv
          JOIN mic ma ON ma.id = mv.mic_id AND ma.ativo = true
          LEFT JOIN veiculos v ON v.id = mv.veiculo_id
         WHERE mv.placa <> ''   -- inclui o caminhão substituto: a busca por placa tem de achá-lo
         GROUP BY mv.mic_id
      ) vc ON vc.mic_id = m.id
      WHERE m.ativo = true ORDER BY m.data DESC NULLS LAST, m.numero DESC`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** GET /api/mic/proximo-numero — Cód. AANT + sequência de 5 dígitos.
 *
 *  UAT 2026-08-01 — fonte de verdade agora é numeracao_fiscal (tipo 'MIC'), a MESMA tabela que
 *  já controla a numeração da NF-e e já é editada em Configurações. Ofício do dono: "São
 *  independentes, e por uma razão simples: o CRT engloba vários MICs, a sequência nunca será a
 *  mesma." → MIC e CRT têm cada um sua própria linha (contadores que não se cruzam). Isto também
 *  resolve o 2º defeito do bug antigo: dá pra CONTINUAR a sequência do legado (a Colorado já tem
 *  MIC BR630003909 em produção) só editando numeracao_fiscal['MIC'].proximo_numero na tela.
 *
 *  FALLBACK (linha ainda não existe / DDL db/numeracao_mic_crt_2026-08-01.sql não rodou): mantém
 *  o comportamento antigo — deriva do ÚLTIMO registro gravado, preservando a correção já feita
 *  aqui: sem registro anterior, nasce com a sequência ZERADA (nunca o Cód. AANT puro, que seria
 *  consumido como contador no cálculo seguinte).
 *
 *  Nota (A-10, ainda aberto): a leitura do fallback é solta (sem lock) e ordena por criado_em.
 *  Dois operadores pedindo o próximo número ao mesmo tempo recebem o mesmo; o UNIQUE de
 *  mic.numero barra o segundo. Reservar dentro da transação do INSERT é melhoria pendente. */
import { seqDigitosAant } from '../../shared/utils/aant';
const MIC_SEQ_DIGITOS = 5;   // padrão do CRT/MIC da Colorado: BR6300 + 03909

export async function proximoNumero(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const aant = (await db.query(`SELECT cod_aant FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0]?.cod_aant || '';
    const nf = (await db.query(`SELECT proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo = 'MIC'`)).rows[0];
    if (nf) {
      res.json({ success: true, data: { proximo: aant + String(nf.proximo_numero).padStart(seqDigitosAant(aant), '0') } });
      return;
    }
    // Fallback: comportamento antigo (sem a linha em numeracao_fiscal).
    const ult = (await db.query(`SELECT numero FROM mic ORDER BY criado_em DESC LIMIT 1`)).rows[0]?.numero || '';
    const mm = String(ult).match(/^(.*?)(\d+)$/);
    const proximo = mm
      ? mm[1] + String(BigInt(mm[2]) + 1n).padStart(mm[2].length, '0')
      : (aant ? aant + '1'.padStart(seqDigitosAant(aant), '0') : '');
    res.json({ success: true, data: { proximo } });
  } catch (e) { next(e); }
}

/** Avança numeracao_fiscal a partir do sufixo numérico do nº efetivamente gravado. Roda DENTRO
 *  da transação do INSERT. `proximo_numero <= sufixo` evita RETROCEDER o contador quando o
 *  operador digita, na mão, um número menor que o já registrado. Sem linha em numeracao_fiscal
 *  → não faz nada (nunca cria linha silenciosamente — a linha nasce só via DDL/Configurações).
 *
 *  IMPORTANTE: o sufixo é os ÚLTIMOS `seqDigitos` caracteres do número — NÃO "todos os dígitos
 *  finais" via regex genérico. O Cód. AANT termina em dígitos (ex.: "BR6300"), então em
 *  "BR630003910" o "final numérico" inteiro é "630003910" (9 dígitos): pegar isso por engano
 *  gravaria proximo_numero=630003911 em vez de 3911. numeracao_fiscal.proximo_numero guarda só
 *  a SEQUÊNCIA (5 dígitos), então cortamos exatamente MIC_SEQ_DIGITOS caracteres do fim. */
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

/** GET /api/mic/nfes-disponiveis[?mic_id=] — NF-es export AUTORIZADAS + o MIC em que já estão.
 *  Disponível p/ um novo MIC = mic_id null. Ao editar, as notas do próprio MIC continuam selecionáveis. */
/** GET /api/mic/nfes-disponiveis[?mic_id=] — a carga que pode entrar NESTA tela.
 *
 *  Ofício do dono (2026-08-01): "editando o MIC, no campo de seleção apenas deve aparecer as notas
 *  que pertencem a ele; em MIC novo, apenas as notas que ainda não foram 'micadas'".
 *
 *  Antes daqui a query devolvia TODAS as notas autorizadas e o frontend apenas DESABILITAVA as de
 *  outros MICs — que continuavam listadas, apagadas, poluindo a escolha. Filtro no servidor:
 *    • sem mic_id (MIC novo)  → só notas sem MIC
 *    • com mic_id (edição)    → só as notas DESTE MIC
 */
export async function nfesDisponiveis(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const micId = String(req.query.mic_id || '') || null;
    const rows = (await req.db!.query(`
      SELECT ns.id AS nfe_saida_id, ns.numero, to_char(ns.criado_em,'DD/MM/YYYY') AS data,
             p.total_nota AS valor, ns.chave_acesso, p.numero AS processo,
             p.transportadora_id, tr.nome AS transportadora_nome,
             mn.mic_id, m.numero AS mic_numero, (ns.status = 'DEVOLVIDA') AS devolvida
      FROM nfes_saida ns
      JOIN processos p ON p.id = ns.processo_id
      LEFT JOIN transportadoras tr ON tr.id = p.transportadora_id
      LEFT JOIN mic_nfes_saida mn ON mn.nfe_saida_id = ns.id
      LEFT JOIN mic m ON m.id = mn.mic_id
      WHERE ns.tipo='EXPORTACAO' AND (ns.status='AUTORIZADA' OR (ns.status='DEVOLVIDA' AND mn.mic_id = $1::uuid))
        AND (($1::uuid IS NULL AND mn.mic_id IS NULL) OR mn.mic_id = $1::uuid)
      ORDER BY ns.numero`, [micId])).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** GET /api/mic/sugeridos — "MICs sugeridos" (28/11/2026): as NF-es de exportação AUTORIZADAS que ainda não têm MIC,
 *  AGRUPADAS pelo veículo (cavalo) do processo — MIC = 1 caminhão. Só LEITURA; o MIC nasce no formulário normal
 *  (que preenche o resto pela sugestão), com a conferência de quem está na tela. Na Colorado 101 dos 104 MICs
 *  têm exatamente 1 veículo entre as notas, então o agrupamento por cavalo acerta a regra. NF-e cujo processo não
 *  tem veículo vai para o grupo "sem veículo" (o operador escolhe). Mesmo critério de `nfesDisponiveis`. */
export async function sugeridos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT ns.id AS nfe_saida_id, ns.numero AS nfe_numero, p.numero AS processo, p.total_nota AS valor,
             to_char(ns.criado_em,'DD/MM/YYYY') AS data, p.veiculo_id, v.placa, mo.nome AS motorista,
             c.razao_social AS cliente
        FROM nfes_saida ns
        JOIN processos p ON p.id = ns.processo_id
        LEFT JOIN veiculos v ON v.id = p.veiculo_id
        LEFT JOIN motoristas mo ON mo.id = v.motorista_id
        LEFT JOIN clientes c ON c.id = p.cliente_id
       WHERE ns.tipo = 'EXPORTACAO' AND ns.status = 'AUTORIZADA'
         AND NOT EXISTS (SELECT 1 FROM mic_nfes_saida mn WHERE mn.nfe_saida_id = ns.id)
       ORDER BY ns.numero`)).rows;
    const grupos = new Map<string, any>();
    for (const r of rows) {
      const key = r.veiculo_id || 'sem-veiculo';
      let g = grupos.get(key);
      if (!g) { g = { key, veiculo_id: r.veiculo_id || null, placa: r.placa || null, motorista: r.motorista || null, nfes: [], valor_total: 0 }; grupos.set(key, g); }
      g.nfes.push({ nfe_saida_id: r.nfe_saida_id, nfe_numero: r.nfe_numero, processo: r.processo, valor: r.valor, data: r.data, cliente: r.cliente });
      g.valor_total += Number(r.valor || 0);
    }
    // grupos com veículo primeiro (pela 1ª NF-e); "sem veículo" por último
    const lista = [...grupos.values()].sort((x, y) => (x.veiculo_id ? 0 : 1) - (y.veiculo_id ? 0 : 1) || Number(x.nfes[0].nfe_numero) - Number(y.nfes[0].nfe_numero));
    res.json({ success: true, data: lista });
  } catch (e) { next(e); }
}

/** POST /api/mic/sugestao { nfe_ids } — auto-preenche campos do MIC a partir das notas
 *  selecionadas (remetente=exportadora, cliente, valor, pesos, volumes, "NF Nº X a Y", DU-E, destino). */
export async function sugestao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const ids: string[] = req.body?.nfe_ids || [];
    if (!ids.length) { res.json({ success: true, data: {} }); return; }
    const cfg = (await db.query(`SELECT razao_social, alfandega_origem, alfandega_destino, limite_peso_liquido_kg FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0] || {};
    const exp = cfg.razao_social || '';
    const brl = (await db.query(`SELECT id FROM public.moedas WHERE codigo = 'BRL' LIMIT 1`)).rows[0]?.id || null;
    const rows = (await db.query(`
      -- ⚠️ ns.numero, NÃO p.numero (03/09/2026). O nº do PROCESSO é fixado na criação; o nº da
      -- NF-e pode ser outro depois de uma reemissão (rejeição → auto-retry pega o próximo nº
      -- livre). Processo 18015 da Cosmos: NF-e 18015 REJEITADA, reemitida como NF-e 18016
      -- AUTORIZADA — usar p.numero fazia o MIC anotar "NF Nº 18015", a nota que não existe.
      SELECT ns.numero, p.total_nota, p.registro_exportacao, p.numero_due, p.chave_due, p.numero_fatura,
             p.cliente_id, c.razao_social AS cliente_nome,
             p.transportadora_id, p.veiculo_id, pa.nome_pt AS pais, v.peso_bruto, v.peso_liquido, v.quantidade AS qtd_vol, v.especie,
             -- Frete (03/09/2026): é dado LOGÍSTICO, informado na aba Volumes do processo, e o
             -- lugar dele é aqui — campo 28 do MIC. Não vai na NF-e (ver nfe-export-payload).
             v.frete
      FROM nfes_saida ns JOIN processos p ON p.id = ns.processo_id
      LEFT JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN public.paises pa ON pa.id = c.pais_id
      LEFT JOIN processo_volumes v ON v.processo_id = p.id
      WHERE ns.id = ANY($1::uuid[])`, [ids])).rows;
    if (!rows.length) { res.json({ success: true, data: {} }); return; }
    const nums: number[] = ([...new Set(rows.map((r: any) => Number(r.numero)).filter((n: number) => !isNaN(n)))] as number[]).sort((a, b) => a - b);
    const min = nums[0], max = nums[nums.length - 1];
    const contiguo = nums.length === (max - min + 1);
    const nfsLabel = nums.length <= 1 ? `${min}` : (contiguo ? `${min} A ${max}` : nums.join(', '));
    const faixa = `Nº ${nfsLabel}`;
    const clientes = [...new Set(rows.map((r: any) => r.cliente_id).filter(Boolean))];
    const transps = [...new Set(rows.map((r: any) => r.transportadora_id).filter(Boolean))];
    // volumes podem variar por processo → agrupa por espécie (cada item = "qtd ESPÉCIE")
    const volMap = new Map<string, number>();
    for (const r of rows) { if (Number(r.qtd_vol)) { const k = (r.especie || 'VOLUMES').toUpperCase(); volMap.set(k, (volMap.get(k) || 0) + Number(r.qtd_vol)); } }
    const partesVol = [...volMap.entries()].map(([esp, q]) => `${q} ${esp}`);
    const especie = volMap.size === 1 ? [...volMap.keys()][0] : (volMap.size > 1 ? 'DIVERSOS' : '');
    const qtdVol = [...volMap.values()].reduce((a: number, b: number) => a + b, 0);
    const pesoB = rows.reduce((s: number, r: any) => s + Number(r.peso_bruto || 0), 0);
    const pesoL = rows.reduce((s: number, r: any) => s + Number(r.peso_liquido || 0), 0);
    const valor = rows.reduce((s: number, r: any) => s + Number(r.total_nota || 0), 0);
    // `due`: preferência numero_due (03/09/2026, campo dedicado) → chave_due (formato de nº,
    // legado) → registro_exportacao (regime anterior). ANTES a query nem buscava numero_due,
    // então uma DU-E já registrada e gravada no processo nunca chegava à sugestão do MIC.
    const due = rows.find((r: any) => r.numero_due || r.registro_exportacao || r.chave_due);
    const fatura = rows.find((r: any) => r.numero_fatura)?.numero_fatura || null;
    // Veículos: do veículo (cavalo) do processo → cavalo + reboque + semi (cadastro linka reboque_id/semi_reboque_id).
    const veicIds = [...new Set(rows.map((r: any) => r.veiculo_id).filter(Boolean))];
    const veiculos: any[] = []; const motoristas: any[] = [];
    if (veicIds.length === 1) {
      const cav = (await db.query(`SELECT id, placa, marca, ano, reboque_id, semi_reboque_id, motorista_id FROM veiculos WHERE id = $1`, [veicIds[0]])).rows[0];
      if (cav) {
        veiculos.push({ papel: 'cavalo', veiculo_id: cav.id, placa: cav.placa || '', marca: cav.marca || '', ano: cav.ano ? String(cav.ano) : '' });
        for (const [rid, slot] of [[cav.reboque_id, 'reboque'], [cav.semi_reboque_id, 'semi']] as const) {
          if (rid) { const rv = (await db.query(`SELECT id, placa, marca, ano, tipo FROM veiculos WHERE id = $1`, [rid])).rows[0];
            // O papel vem do TIPO do próprio veículo, não do slot que o linkou ao cavalo: a
            // Colorado tem semi-reboque pendurado em `reboque_id`, e o campo 15 do MIC marcava
            // "Reboque" num SR/LIBRELATO cadastrado como Semi-reboque (06/08/2026).
            const papel = /semi/i.test(String(rv?.tipo || '')) ? 'semi' : slot;
            if (rv) veiculos.push({ papel, veiculo_id: rv.id, placa: rv.placa || '', marca: rv.marca || '', ano: rv.ano ? String(rv.ano) : '' }); }
        }
        // Motorista titular = motorista do cavalo (cadastro do veículo).
        if (cav.motorista_id) {
          const mt = (await db.query(`SELECT id, nome, cpf FROM motoristas WHERE id = $1`, [cav.motorista_id])).rows[0];
          if (mt) motoristas.push({ papel: 'titular', motorista_id: mt.id, nome: mt.nome || '', documento: mt.cpf || '' });
        }
      }
    }
    // ── UAT 2026-08-01 — LIMITE DE PESO, no lugar certo ──────────────────────────
    // O aviso de limite foi construído primeiro na emissão da NF-e. Estava no lugar errado:
    // a NF-e é documento de MERCADORIA; o MIC é documento de VEÍCULO — e o limite é do
    // caminhão. Ofício do dono: "MIC = 1 caminhão" e "o limite de 32t é imposto pela SEFAZ;
    // eles pesam a mercadoria antes de embarcar". Aqui é onde 32 t significa alguma coisa.
    // AVISA, não bloqueia: quem pesou sabe da carga, e o limite varia por aduana.
    const avisos: string[] = [];
    const limite = Number(cfg.limite_peso_liquido_kg || 0);
    if (limite > 0 && pesoL > limite) {
      avisos.push(`Peso líquido da carga (${pesoL.toFixed(3)} kg) excede o limite de ${limite.toFixed(3)} kg da aduana. `
        + `Excesso de ${(pesoL - limite).toFixed(3)} kg — MIC é 1 caminhão; considere dividir em dois manifestos.`);
    }
    res.json({ success: true, data: {
      avisos,
      veiculos, motoristas,
      remetente: exp,
      cliente_id: clientes.length === 1 ? clientes[0] : null,
      transportadora_id: transps.length === 1 ? transps[0] : null,
      moeda_id: brl,
      valor: Number(valor.toFixed(2)),
      // Soma o frete dos processos agrupados neste MIC (1 caminhão pode levar vários).
      // Sugestão preenchida, não imposição: o operador confere e ajusta antes de finalizar.
      frete: Number(rows.reduce((sm: number, r: any) => sm + Number(r.frete || 0), 0).toFixed(2)) || null,
      peso_bruto: pesoB || null, peso_liquido: pesoL || null,
      qtd_volumes: qtdVol || null, tipo_volumes: especie || null,
      origem_mercadoria: 'BRASILEIRA',
      alfandega_origem: cfg.alfandega_origem || null,
      alfandega_destino: cfg.alfandega_destino || null,
      documentos_anexos: `NF ${faixa}`,
      marca_volumes: partesVol.length ? `${partesVol.join(' + ')} CONFORME DESCRITO NAS NFS: ${nfsLabel}, EM ANEXO.` : '',
      // Só sugere quando é mesmo uma DU-E — senão a anotação do operador entra no campo do
      // documento e depois sai impressa como se fosse número oficial (incidente de 10/08).
      // numero_due é o campo dedicado (03/09/2026) — não precisa passar por dueParaImpressao,
      // que valida FORMATO; ele já nasce validado na tela do processo.
      registro_exportacao: due ? (due.numero_due || due.registro_exportacao || dueParaImpressao(due.chave_due) || null) : null,
      // Fatura comercial (03/09/2026): processos.numero_fatura nunca chegava até aqui — o
      // campo "Fatura comercial" do MIC nascia sempre vazio mesmo com a fatura preenchida
      // no processo.
      fatura_comercial: fatura,
      local_destino: rows.find((r: any) => r.pais)?.pais || null,
    } });
  } catch (e) { next(e); }
}

async function carregarMic(db: any, id: string) {
  const m = (await db.query(`
    SELECT m.*, tr.nome AS transportadora_nome, c.razao_social AS cliente_nome
    FROM mic m LEFT JOIN transportadoras tr ON tr.id = m.transportadora_id
    LEFT JOIN clientes c ON c.id = m.cliente_id WHERE m.id = $1`, [id])).rows[0];
  if (!m) return null;
  m.veiculos = (await db.query(`SELECT id, papel, veiculo_id, placa, marca, ano FROM mic_veiculos WHERE mic_id = $1`, [id])).rows;
  m.motoristas = (await db.query(`SELECT id, papel, motorista_id, nome, documento FROM mic_motoristas WHERE mic_id = $1`, [id])).rows;
  m.nfes = (await db.query(`
    SELECT ns.id AS nfe_saida_id, ns.numero, ns.chave_acesso, p.total_nota AS valor, p.numero AS processo
    FROM mic_nfes_saida mn JOIN nfes_saida ns ON ns.id = mn.nfe_saida_id
    JOIN processos p ON p.id = ns.processo_id WHERE mn.mic_id = $1 ORDER BY ns.numero`, [id])).rows;
  return m;
}

/** GET /api/mic/:id — MIC completo (cabeçalho + veículos + motoristas + notas). */
export async function getMic(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const m = await carregarMic(req.db!, req.params.id);
    if (!m) { res.status(404).json({ success: false, message: 'MIC não encontrado.' }); return; }
    res.json({ success: true, data: m });
  } catch (e) { next(e); }
}

/** Regra do dono: 1 MIC = 1 caminhão = 1 transportador. Notas com transportadores
 *  distintos (quando preenchidos no processo) não podem ir no mesmo MIC. */
async function checarTransportador(db: any, nfeIds: any[]): Promise<string | null> {
  if (!Array.isArray(nfeIds) || !nfeIds.length) return null;
  const tr = (await db.query(`
    SELECT DISTINCT p.transportadora_id FROM nfes_saida ns JOIN processos p ON p.id = ns.processo_id
    WHERE ns.id = ANY($1::uuid[]) AND p.transportadora_id IS NOT NULL`, [nfeIds])).rows;
  return tr.length > 1 ? 'As notas selecionadas têm transportadores diferentes — um MIC = um caminhão = um transportador.' : null;
}

// ── Regra 4 (documento preservado como emitido) — 27/11/2026, Fase 0 da proposta dos proprietários ──
// A reimpressão do MIC lia RENAVAM, chassi, capacidade e o PROPRIETÁRIO ao vivo do cadastro: corrigir o nome de um dono
// hoje mudava MIC antigo. Agora, quando o MIC grava a lista de veículos, copia esses dados para mic_veiculos e a
// impressão lê a cópia. Tenant ainda sem db/mic_veiculos_snapshot_2026-11-27.sql: segue lendo ao vivo (não para o MIC).
const COLS_CONGELADAS = ['renavam', 'chassi', 'capacidade', 'proprietario_nome', 'proprietario_cpf_cnpj',
  'proprietario_cidade', 'proprietario_uf', 'proprietario_pais'];
async function temCongelamento(c: any): Promise<boolean> {
  return (await c.query(`SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'mic_veiculos' AND column_name = 'dados_congelados_em'`)).rows.length > 0;
}
async function congelarVeiculosMic(c: any, micId: string): Promise<void> {
  if (!(await temCongelamento(c))) return;
  await c.query(
    `UPDATE mic_veiculos mv SET ${COLS_CONGELADAS.map((k) => `${k} = v.${k}`).join(', ')}, dados_congelados_em = now()
       FROM veiculos_com_dono v WHERE mv.mic_id = $1 AND v.id = mv.veiculo_id`, [micId]);   // congela o dono do cadastro próprio
}

async function salvarFilhos(c: any, micId: string, body: any) {
  if (Array.isArray(body.nfe_ids)) {
    await c.query(`DELETE FROM mic_nfes_saida WHERE mic_id = $1`, [micId]);
    for (const nid of body.nfe_ids) await c.query(`INSERT INTO mic_nfes_saida (mic_id, nfe_saida_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [micId, nid]);
  }
  // CCT (26/11/2026): `lacres` (mic_veiculos) e `documento_tipo` (mic_motoristas) entram na manifestação.
  // Estas listas são apagadas e reinseridas a cada salvar — se a tela não mandar o campo, PRESERVA o valor
  // anterior da mesma placa/papel (senão um "salvar" comum apagaria os lacres já informados).
  // Tenant ainda sem db/cct_manifestacao_tenant.sql: grava como antes (o MIC não pode parar por causa do CCT).
  const cct = (await c.query(`SELECT count(*)::int AS n FROM information_schema.columns
     WHERE table_schema = current_schema() AND ((table_name = 'mic_veiculos' AND column_name = 'lacres')
        OR (table_name = 'mic_motoristas' AND column_name = 'documento_tipo'))`)).rows[0].n === 2;
  if (!cct) {
    if (Array.isArray(body.veiculos)) {
      await c.query(`DELETE FROM mic_veiculos WHERE mic_id = $1`, [micId]);
      for (const v of body.veiculos) if (v && v.papel) await c.query(
        `INSERT INTO mic_veiculos (mic_id, papel, veiculo_id, placa, marca, ano) VALUES ($1,$2,$3,$4,$5,$6)`,
        [micId, v.papel, norm(v.veiculo_id), norm(v.placa), norm(v.marca), norm(v.ano)]);
      await congelarVeiculosMic(c, micId);
    }
    if (Array.isArray(body.motoristas)) {
      await c.query(`DELETE FROM mic_motoristas WHERE mic_id = $1`, [micId]);
      for (const mo of body.motoristas) if (mo && mo.papel && (mo.motorista_id || mo.nome)) await c.query(
        `INSERT INTO mic_motoristas (mic_id, papel, motorista_id, nome, documento) VALUES ($1,$2,$3,$4,$5)`,
        [micId, mo.papel, norm(mo.motorista_id), norm(mo.nome), norm(mo.documento)]);
    }
    return;
  }
  if (Array.isArray(body.veiculos)) {
    const antes = new Map<string, string[] | null>(
      (await c.query(`SELECT papel, upper(placa) AS placa, lacres FROM mic_veiculos WHERE mic_id = $1`, [micId])).rows
        .map((r: any) => [`${r.papel}|${r.placa}`, r.lacres]));
    await c.query(`DELETE FROM mic_veiculos WHERE mic_id = $1`, [micId]);
    for (const v of body.veiculos) if (v && v.papel) {
      const lacres = Array.isArray(v.lacres)
        ? v.lacres.map((l: any) => String(l || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15)).filter(Boolean).slice(0, 4)
        : (antes.get(`${v.papel}|${String(v.placa || '').toUpperCase()}`) ?? null);
      await c.query(
        `INSERT INTO mic_veiculos (mic_id, papel, veiculo_id, placa, marca, ano, lacres) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [micId, v.papel, norm(v.veiculo_id), norm(v.placa), norm(v.marca), norm(v.ano), lacres && lacres.length ? lacres : null]);
    }
    await congelarVeiculosMic(c, micId);
  }
  if (Array.isArray(body.motoristas)) {
    const antes = new Map<string, string | null>(
      (await c.query(`SELECT papel, documento_tipo FROM mic_motoristas WHERE mic_id = $1`, [micId])).rows.map((r: any) => [r.papel, r.documento_tipo]));
    await c.query(`DELETE FROM mic_motoristas WHERE mic_id = $1`, [micId]);
    for (const mo of body.motoristas) if (mo && mo.papel && (mo.motorista_id || mo.nome)) await c.query(
      `INSERT INTO mic_motoristas (mic_id, papel, motorista_id, nome, documento, documento_tipo) VALUES ($1,$2,$3,$4,$5,$6)`,
      [micId, mo.papel, norm(mo.motorista_id), norm(mo.nome), norm(mo.documento),
        mo.documento_tipo !== undefined ? norm(String(mo.documento_tipo || '').toUpperCase().slice(0, 3)) : (antes.get(mo.papel) ?? null)]);
  }
}

/** POST /api/mic — cria o MIC com as notas/veículos/motoristas selecionados. */
export async function createMic(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const body = req.body || {};
    if (!String(body.numero || '').trim()) { res.status(400).json({ success: false, message: 'Informe o número do MIC.' }); return; }
    const errT = await checarTransportador(db, body.nfe_ids); if (errT) { res.status(400).json({ success: false, message: errT }); return; }
    const cols = HEADER_COLS.filter((k) => body[k] !== undefined);
    const id = await db.transaction(async (c: any) => {
      const vals = cols.map((k) => norm(body[k]));
      const ins = await c.query(`INSERT INTO mic (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, vals);
      const micId = ins.rows[0].id;
      await salvarFilhos(c, micId, body);
      const aantCfg = (await c.query(`SELECT cod_aant FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0]?.cod_aant;
      await avancarNumeracao(c, 'MIC', body.numero, seqDigitosAant(aantCfg));
      return micId;
    });
    const m = await carregarMic(db, id);
    res.json({ success: true, data: m });
  } catch (e: any) {
  // A-10 (UAT 2026-08-01): sem esta tradução, número duplicado subia como 500 com a mensagem
  // crua do Postgres e o operador perdia o formulário inteiro (cabeçalho + veículos +
  // motoristas + notas). Aconteceu ao vivo: o contador de numeracao_fiscal estava em 1 e o
  // BR630000001 já existia. 409 com mensagem de negócio + o número que colidiu.
    if (e?.code === '23505') {
      res.status(409).json({ success: false, error: 'NUMERO_MIC_DUPLICADO',
        message: `Já existe MIC com o número informado. Ajuste "Próximo nº do MIC" em Configurações → Transporte e tente de novo.` });
      return;
    }
    next(e);
  }
}

/** PUT /api/mic/:id — atualiza cabeçalho + substitui notas/veículos/motoristas. */
export async function updateMic(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params; const body = req.body || {};
    const errT = await checarTransportador(db, body.nfe_ids); if (errT) { res.status(400).json({ success: false, message: errT }); return; }
    const cols = HEADER_COLS.filter((k) => body[k] !== undefined);
    let travaCct: string | null = null;
    await db.transaction(async (c: any) => {
      // CCT (revisão 26/11, achado 6): trava a LINHA do MIC e confere a manifestação no MESMO passo — a
      // manifestação também trava o MIC (FOR UPDATE) antes de montar, então não há janela entre os dois.
      await c.query(`SELECT 1 FROM mic WHERE id = $1 FOR UPDATE`, [id]);
      travaCct = await manifestacaoCctViva(c, id);
      if (travaCct) return;
      if (cols.length) {
        const set = cols.map((k, i) => `${k} = $${i + 1}`).join(', ');
        await c.query(`UPDATE mic SET ${set}, atualizado_em = now() WHERE id = $${cols.length + 1}`, [...cols.map((k) => norm(body[k])), id]);
      }
      await salvarFilhos(c, id, body);
    });
    if (travaCct) { res.status(409).json({ success: false, message: travaCct }); return; }
    const m = await carregarMic(db, id);
    if (!m) { res.status(404).json({ success: false, message: 'MIC não encontrado.' }); return; }
    res.json({ success: true, data: m });
  } catch (e) { next(e); }
}

/** GET /api/mic/:id/print-doc — dados montados para o formulário oficial MIC/DTA (Mercosul). */
/** CPF tem 11 dígitos; Cédula de Identidad paraguaia, não. É o único jeito de separar os dois
 *  quando o valor veio do campo antigo, antes de existir `motoristas.rg_cedula`. */
const isCpf = (v: any) => String(v || '').replace(/\D/g, '').length === 11;

/** Campo 8 do MIC — "Cidade e país de destino final", no formato do legado:
 *  "PEDRO JUAN CABALLERO/PY/PARAGUAI".
 *
 *  A fonte é `config_emitente.alfandega_destino`, cujo próprio rótulo na tela é
 *  "ALFÂNDEGA DE DESTINO (PADRÃO MIC)" — foi cadastrada para isto. Ela vem como
 *  "PEDRO JUAN CABALLERO - PY"; aqui vira cidade/sigla/país por extenso.
 *
 *  O `local_destino` digitado no MIC continua tendo precedência QUANDO estiver completo
 *  (contém '/' ou '-'). O que ele não pode mais é reduzir o campo ao nome do país sozinho —
 *  era o que acontecia ("Paraguai"), perdendo a cidade que a aduana confere. */
const PAIS_POR_SIGLA: Record<string, string> = {
  PY: 'PARAGUAI', AR: 'ARGENTINA', UY: 'URUGUAI', BO: 'BOLIVIA', CL: 'CHILE',
};
// Sigla de UF brasileira → o país é BRASIL. Serve ao campo 7 ("PONTA PORÃ/MS/BRASIL").
const UF_BR = new Set(['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA',
  'PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO']);

/** "PEDRO JUAN CABALLERO - PY" → "PEDRO JUAN CABALLERO/PY/PARAGUAI"
 *  "PONTA PORA - MS"           → "PONTA PORA/MS/BRASIL"
 *
 *  ⚠️ "já formatado" é detectado pela BARRA, não pelo hífen. A primeira versão testava
 *  /[/-]/ e o hífen de "CIDADE - PY" fazia o valor passar direto, sem virar o formato final —
 *  o campo 24 continuou saindo "PEDRO JUAN CABALLERO - PY" (06/08/2026). O separador do
 *  formato alvo é a barra; o hífen é justamente a marca do valor CRU do cadastro. */
function localMic(valor: any, padrao: any): string {
  const compor = (s: string): string | null => {
    const m = s.match(/^(.*?)\s*-\s*([A-Za-z]{2})$/);
    if (!m) return null;
    const cidade = m[1].trim().toUpperCase(), sigla = m[2].toUpperCase();
    const pais = UF_BR.has(sigla) ? 'BRASIL' : PAIS_POR_SIGLA[sigla];
    return [cidade, sigla, pais].filter(Boolean).join('/');
  };
  const v = String(valor || '').trim();
  // 1) já no formato final (tem barra) → respeita o que o operador escreveu
  if (v.includes('/')) return v.toUpperCase();
  // 2) no formato do cadastro ("CIDADE - UF") → compõe
  const doValor = v ? compor(v) : null;
  if (doValor) return doValor;
  // 3) valor incompleto (ex.: só "Paraguai", que perde a cidade) → cai no padrão do emitente.
  //    Esta ordem importa: priorizar o valor do MIC sem checar se ele é COMPLETO fez o campo 8
  //    voltar a imprimir só "PARAGUAI" (06/08/2026).
  const p = String(padrao || '').trim();
  return (p ? (compor(p) || p.toUpperCase()) : v.toUpperCase());
}
const destinoFinalMic = localMic;

/** Placa no formato do MIC oficial: 3 letras + hífen + resto — "ADZ-8H72", "FAF-203",
 *  "BAA-833", "MAT-1973". Confirmado em dois MICs do Delphi (06/08/2026). Placa que já venha
 *  com hífen ou com menos de 4 caracteres é devolvida como está. */
function placaMic(p: any): string {
  const s = String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length > 3 ? `${s.slice(0, 3)}-${s.slice(3)}` : s;
}

/** Data no formato do campo 39 — "21 mai 2026" (dia, mês abreviado minúsculo, ano).
 *  O legado imprime assim; estávamos em DD/MM/YYYY. */
function dataMic(d: any): string {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return '';
  const mes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `${String(dt.getUTCDate()).padStart(2, '0')} ${mes[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}

/** Capacidade do veículo no formato do campo 13 do MIC ("40 TON").
 *  A coluna `veiculos.capacidade` da Colorado mistura unidades (40.00 em tonelada, 32000.00 em
 *  quilo) — ver a pendência registrada em docs/PENDENCIA-DUE-2026-08-05.md. Enquanto o cadastro
 *  não for normalizado, o corte em 1000 separa os dois casos sem inventar dado: acima disso só
 *  pode ser quilo (nenhum caminhão traciona 1000 toneladas). */
function capacidadeTon(v: any): string {
  const n = Number(v || 0);
  if (!n) return '';
  const ton = n >= 1000 ? n / 1000 : n;
  return `${ton.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} TON`;
}

export async function getMicPrint(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const m = (await db.query(`
      SELECT m.*, tr.nome AS tr_nome, tr.endereco AS tr_end, tr.numero AS tr_num, tr.bairro AS tr_bairro,
             tr.uf AS tr_uf, tr.cnpj AS tr_cnpj, tr.inscricao_estadual AS tr_ie, ci.nome AS tr_cidade,
             c.razao_social AS cli_nome, mo.codigo AS moeda_codigo, mo.simbolo AS moeda_simbolo, mo.codigo_num AS moeda_num
      FROM mic m
      LEFT JOIN transportadoras tr ON tr.id = m.transportadora_id
      LEFT JOIN public.cidades ci ON ci.id = tr.cidade_id
      LEFT JOIN clientes c ON c.id = m.cliente_id
      LEFT JOIN public.moedas mo ON mo.id = m.moeda_id
      WHERE m.id = $1`, [id])).rows[0];
    if (!m) { res.status(404).json({ success: false, message: 'MIC não encontrado.' }); return; }
    // Regra 4 (27/11): com cópia congelada, imprime A CÓPIA (inclusive vazio — é o que o MIC tinha); sem cópia
    // (tenant sem a migration, ou veículo sem cadastro), lê do cadastro como antes.
    const congelado = await temCongelamento(db);
    const campo = (k: string) => congelado ? `CASE WHEN mv.dados_congelados_em IS NOT NULL THEN mv.${k} ELSE v.${k} END AS ${k}` : `v.${k}`;
    const veics = (await db.query(`
      SELECT mv.papel, mv.placa, mv.marca, mv.ano, v.tipo, ${COLS_CONGELADAS.map(campo).join(', ')}
      FROM mic_veiculos mv LEFT JOIN veiculos_com_dono v ON v.id = mv.veiculo_id WHERE mv.mic_id = $1`, [id])).rows;
    // O MIC copia nome/documento do motorista no momento da emissão (mic_motoristas), mas o
    // RG/Cédula mora no CADASTRO — daí o LEFT JOIN. Campo 36 imprime "RG x  CPF: y", e para
    // motorista paraguaio o "RG" recebe a Cédula de Identidad (não há RG nem CPF).
    const motos = (await db.query(`
      SELECT mm.papel, mm.nome, mm.documento, mo.cpf AS cad_cpf, mo.rg_cedula AS cad_rg
        FROM mic_motoristas mm
        LEFT JOIN motoristas mo ON mo.id = mm.motorista_id
       WHERE mm.mic_id = $1`, [id])).rows;
    // Alfândegas padrão do emitente — a de DESTINO alimenta o campo 8 ("Cidade e país de
    // destino final"), que saía só com o nome do país. O rótulo dela na tela de Configurações
    // é literalmente "(PADRÃO MIC)".
    const cfgEmit = (await db.query(`
      SELECT ce.alfandega_origem, ce.alfandega_destino, ce.uf AS emit_uf, ci.nome AS emit_cidade
        FROM config_emitente ce
        LEFT JOIN public.cidades ci ON ci.codigo_ibge = ce.municipio_ibge
       WHERE ce.singleton = true LIMIT 1`)).rows[0] || {};
    // Campos 33/34/35 do MIC repetem CIDADE / UF / PAÍS embaixo do nome da parte — é assim no
    // MIC do Delphi ("COMERCIAL EXPORTADORA COLORADO LTDA" + "PONTA PORÃ / MS / BRASIL").
    // O nosso mostrava só o nome, e quem confere na aduana perde a localidade.
    const origemRemetente = [cfgEmit.emit_cidade, cfgEmit.emit_uf, 'BRASIL']
      .filter(Boolean).map((s: any) => String(s).toUpperCase()).join(' / ');
    // DU-E dos processos deste MIC (campo 36 "Documentos anexos"). O MIC legado imprime
    // "DUE: 26BR001266157-9" ali, e o nosso não trazia — o dado existe em processos.chave_due,
    // alcançável pela RELAÇÃO mic → mic_nfes_saida → nfes_saida → processos.
    // Comparação com o MIC do Delphi feita pelo dono em 06/08/2026.
    // `chave_due` é texto livre na tela do processo. Em 10/08/2026 um MIC foi para a aduana com
    // "RESTANTE DA NOTA FISCAL --" impresso sob o rótulo "DUE:", porque a anotação do operador
    // tinha precedência sobre o `registro_exportacao` — que trazia a DU-E certa. Agora só passa
    // o que TEM FORMATO de DU-E; qualquer outra coisa é descartada e o fallback assume.
    const dues = (await db.query(`
      SELECT DISTINCT COALESCE(NULLIF(p.numero_due,''), p.chave_due) AS due
        FROM mic_nfes_saida mn
        JOIN nfes_saida ns ON ns.id = mn.nfe_saida_id
        JOIN processos p ON p.id = ns.processo_id
       WHERE mn.mic_id = $1 AND COALESCE(NULLIF(p.numero_due,''), NULLIF(p.chave_due,'')) IS NOT NULL
       ORDER BY 1`, [id])).rows
      // 24/11/2026: prefere numero_due (nº gravado pelo registro da DU-E no sistema).
      .map((r: any) => dueParaImpressao(r.due))
      .filter(Boolean);
    const by = (p: string) => veics.find((v: any) => v.papel === p) || {};
    const cav = by('cavalo'), reb = by('reboque'), semi = by('semi'), subst = by('substituto');
    const titular = motos.find((x: any) => x.papel === 'titular') || {};
    const enLast = motos.find((x: any) => x.papel === 'en_lastre') || {};
    const trCidUF = [m.tr_cidade, m.tr_uf].filter(Boolean).join(' - ') + (m.tr_cidade || m.tr_uf ? ' / BRASIL' : '');
    // Campo 12 "Marca e número": o NÚMERO é o chassi (26/11/2026 — Rubens/Aquidaban: "não está aparecendo o
    // número do chassi das placas"). Cosmos e Aquidaban sempre guardaram o chassi colado na marca e não têm
    // renavam; a Colorado usa o renavam. Ordem: chassi (campo próprio, criado para o CCT) → renavam. Se a
    // marca do MIC já traz o número (cadastro antigo com o chassi colado), não repete.
    const marcaNum = (v: any) => {
      const num = String(v.chassi || v.renavam || '').trim();
      const marca = String(v.marca || '').trim();
      return marca && num && marca.toUpperCase().includes(num.toUpperCase()) ? marca : [marca, num].filter(Boolean).join(' - ');
    };
    const propCid = (v: any) => [v.proprietario_cidade, v.proprietario_uf, v.proprietario_pais].filter(Boolean).join('/');
    const dataFmt = (d: any) => (d ? new Date(d).toLocaleDateString('pt-BR') : '');
    // EN LASTRE = viagem de retorno com o veículo VAZIO (sem carga): motorista de volta,
    // rota invertida, sem mercadorias/valores. Mesmo veículo e transportador.
    // Frase do campo 38 nos DOIS enlastres, copiada LETRA POR LETRA do modelo do Delphi
    // (sem acento em VEICULO — é assim que a aduana está acostumada a ver).
    const VAZIO_EN_LASTRE = 'EL VEICULO SE VA VAZIO (EN LASTRE)';
    const modo = String(req.query.modo || '');
    const pyCopy = modo === 'enlastre';          // enlastre NUMERADO (nº PY) p/ a aduana paraguaia
    const retorno = modo === 'enlastre-branco';  // documento de RETORNO (veículo voltando VAZIO)
    // Nos dois enlastres é a MESMA viagem de volta → o mesmo motorista (o "en lastre", se houver).
    const moto = (pyCopy || retorno) && enLast.nome ? enLast : titular;
    const data: any = {
      numero: m.numero, data_emissao: dataFmt(m.data), data_emissao_mic: dataMic(m.data), transito_aduaneiro: !!m.transito_aduaneiro, enlastre: retorno,
      transportador: { nome: m.tr_nome || '', endereco: [m.tr_end, m.tr_num].filter(Boolean).join(' '), bairro: m.tr_bairro || '', cidade_uf_pais: trCidUF, cnpj: m.tr_cnpj || '', ie: m.tr_ie || '' },
      // Campo 7 no mesmo formato do legado: "PONTA PORÃ/MS/BRASIL".
      alfandega_partida: localMic(m.alfandega_origem, cfgEmit.alfandega_origem),
      destino_final: destinoFinalMic(m.local_destino, cfgEmit.alfandega_destino),
      // Campo 24 "Alfândega de destino" — MESMA composição do campo 8 (cidade/sigla/país).
      // Auditoria do dono em 06/08/2026: nos 10 MICs da COSMOS o campo 24 é IGUAL ao 8. Os
      // MICs da Colorado no Delphi traziam "PONTA PORÃ/MS/BRASIL" ali — divergência do operador
      // legado, não regra. Nosso valor já apontava o destino certo; faltava só o formato.
      alfandega_destino: destinoFinalMic(m.alfandega_destino, cfgEmit.alfandega_destino),
      conhecimento: m.conhecimento || m.crt_numero || '',
      // Moeda no formato do MIC oficial: CÓDIGO NUMÉRICO + símbolo — "790 (R$)". Estávamos
      // imprimindo "BRL (790 R$)", que mistura o código ISO (que não vai no formulário) com o
      // numérico. O modelo do legado e docs/IMPRESSAO_MIC_CRT.md trazem "790 (R$)".
      moeda: m.moeda_num ? `${m.moeda_num}${m.moeda_simbolo ? ` (${m.moeda_simbolo})` : ''}`
           : (m.moeda_codigo || 'R$'),
      origem_mercadoria: m.origem_mercadoria || '',
      remetente: m.remetente || '', destinatario: m.destinatario || m.cli_nome || '', consignatario: m.consignatario || m.cli_nome || '',
      // Mesma composição do campo 8: cidade/sigla/país. Aparece sob o destinatário (34) e o
      // consignatário (35). `origem_remetente` faz o par no campo 33.
      destino_dest: destinoFinalMic(m.local_destino, cfgEmit.alfandega_destino),
      origem_remetente: origemRemetente,
      valor: m.valor, frete: m.frete, seguro: m.seguro,
      tipo_volumes: m.tipo_volumes || '', qtd_volumes: m.qtd_volumes, peso_bruto: m.peso_bruto,
      caminhao_original: { proprietario: cav.proprietario_nome || m.tr_nome || '', cidade_uf_pais: propCid(cav) || trCidUF, cadastro: (cav.proprietario_cpf_cnpj || m.tr_cnpj || '').replace(/\D/g, ''), placa: placaMic(cav.placa), marca_numero: [marcaNum(cav), marcaNum(reb), marcaNum(semi)].filter(Boolean).join('\n'),
        // Campo 13 "Capacidade de tração (t)": saía VAZIO porque só olhava `mic.capacidade`
        // (digitado no MIC). O cadastro do VEÍCULO tem o dado — usar como fallback, no formato
        // do legado ("40 TON"). ⚠️ `veiculos.capacidade` mistura tonelada e quilo na frota da
        // Colorado (40.00 vs 32000.00, ver docs/PENDENCIA-DUE): valor >= 1000 é tratado como
        // quilo e convertido, senão já está em tonelada.
        capacidade: m.capacidade || capacidadeTon(cav.capacidade),
        ano: [cav.ano, reb.ano, semi.ano].filter(Boolean).join(' - '), reboque_placa: placaMic(reb.placa || semi.placa),
        // Campo 15: vale o TIPO cadastrado no veículo. Os MICs já gravados guardam o papel
        // antigo (vindo do slot reboque_id), então a leitura aqui também consulta `v.tipo` —
        // assim o MIC 4028, emitido antes da correção, já sai com "Semi-reboque" marcado.
        reboque_tipo: (semi.placa || /semi/i.test(String(reb.tipo || semi.tipo || ''))) ? 'semi' : 'reboque' },
      caminhao_substituto: { proprietario: subst.proprietario_nome || '', cidade_uf_pais: propCid(subst), cadastro: (subst.proprietario_cpf_cnpj || '').replace(/\D/g, ''), placa: subst.placa || '', marca_numero: marcaNum(subst), capacidade: '', ano: subst.ano || '' },
      // `documento` = o que foi copiado para o MIC (compatibilidade). `rg` e `cpf` vêm do
      // cadastro e alimentam a linha "RG x  CPF: y" do campo 36, no formato do MIC do Delphi.
      // Se o cadastro não tiver RG/Cédula, o que estiver no MIC vira o documento — melhor
      // imprimir o que existe do que deixar a linha vazia.
      motorista: {
        nome: moto.nome || '',
        documento: moto.documento || '',
        rg: moto.cad_rg || (isCpf(moto.documento) ? '' : (moto.documento || '')),
        cpf: moto.cad_cpf || (isCpf(moto.documento) ? moto.documento : ''),
      },
      doc_anexos: m.observacoes || '', registro_exportacao: m.registro_exportacao || '', fatura_comercial: m.fatura_comercial || '',
      // Campo 36 do MIC oficial lista a DU-E junto com motorista, NF-e e fatura.
      due: dues.join(' / '),
      marcas_descricao: m.marca_volumes || '', lacres: '',
    };
    // ───────────────────────────────────────────────────────────────────────────────────────
    // ENLASTRE — viagem com o veículo VAZIO. Os DOIS documentos (numerado e em branco) são o
    // MESMO papel: a única diferença é o campo 4 — o numerado leva o nº com prefixo PY, o outro
    // sai em branco para a aduana paraguaia preencher à mão.
    //
    // Modelo oficial: `C:\tbsExport\Exportacao\Enlastre.pdf` (enlastre PY630004028 gerado no
    // Delphi), entregue pelo dono em 06/08/2026 com "faça exatamente assim". Diferenças em
    // relação ao MIC normal, campo a campo, TODAS conferidas contra esse PDF:
    //    3  Trânsito aduaneiro ..... "Não"
    //    4  Nº ...................... PY<numero> (numerado) · vazio (em branco)
    //    7/8/24 Rota ............... INVERTIDA — é a volta (PY → BR)
    //    9  Proprietário ........... o MOTORISTA + "RG x   CPF: y" (não o dono do caminhão)
    //    10 Cadastro ............... vazio
    //    23 Conhecimento ........... vazio
    //    25 Moeda .................. só o código numérico (790), SEM o símbolo
    //    26 Origem das mercadorias . vazio
    //    27..32 Valores/volumes .... vazios (não há carga)
    //    33/34/35 Partes ........... INVERTIDAS (na volta o importador remete o veículo)
    //    36 Documentos anexos ...... vazio (motorista, DU-E e fatura NÃO entram)
    //    37 Lacres ................. vazio (sem a régua de asteriscos do MIC normal)
    //    38 Marcas ................. a frase do veículo vazio, DUAS vezes
    // ───────────────────────────────────────────────────────────────────────────────────────
    if (pyCopy || retorno) {
      data.numero = pyCopy ? ((m.numero || '').replace(/^BR/i, 'PY') || m.numero || '') : '';
      data.transito_aduaneiro = false;                                    // 3
      data.enlastre = true;
      [data.alfandega_partida, data.alfandega_destino] = [data.alfandega_destino, data.alfandega_partida];
      data.destino_final = data.alfandega_destino || '';                  // 7 · 8 · 24
      const origRem = data.remetente, origDest = data.destinatario;       // 33 · 34 · 35
      data.remetente = origDest; data.destinatario = origRem; data.consignatario = origRem;
      data.destino_dest = ''; data.origem_remetente = '';
      // 9 · 10 — o modelo põe o MOTORISTA no lugar do proprietário do caminhão, com o mesmo
      // formato de documento usado no campo 36 do MIC normal ("RG 2.335.230   CPF:").
      data.caminhao_original.proprietario = data.motorista.nome || '';
      data.caminhao_original.cidade_uf_pais = (data.motorista.rg || data.motorista.cpf)
        ? `RG ${data.motorista.rg || ''}   CPF: ${data.motorista.cpf || ''}`.replace(/\s+$/, '')
        : (data.motorista.documento || '');
      data.caminhao_original.cadastro = '';
      data.conhecimento = '';                                             // 23
      data.moeda = m.moeda_num ? String(m.moeda_num) : (m.moeda_codigo || '');   // 25
      data.origem_mercadoria = '';                                        // 26
      data.valor = null; data.frete = null; data.seguro = null;           // 27 · 28 · 29
      data.tipo_volumes = ''; data.qtd_volumes = null; data.peso_bruto = null;   // 30 · 31 · 32
      // 36 — zerado na FONTE: o motorista já foi para o campo 9, e repeti-lo aqui foi
      // justamente a reclamação do dono. Nada de DU-E, RE ou fatura no enlastre.
      data.motorista = { nome: '', documento: '', rg: '', cpf: '' };
      data.doc_anexos = ''; data.due = ''; data.registro_exportacao = ''; data.fatura_comercial = '';
      data.enlastre_rotulo = '';
      data.lacres = '';                                                   // 37
      // 38 — o modelo do Delphi imprime a frase DUAS vezes; é defeito do gerador antigo, não
      // exigência da aduana. O dono mandou tirar a repetição em 06/08/2026: sai UMA vez.
      data.marcas_descricao = VAZIO_EN_LASTRE;
    }
    res.json({ success: true, data });
  } catch (e) { next(e); }
}

/** DELETE /api/mic/:id — exclui (cascade nos filhos). */
export async function deleteMic(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const travaCct = await manifestacaoCctViva(req.db!, req.params.id);
    if (travaCct) { res.status(409).json({ success: false, message: travaCct }); return; }
    await req.db!.query(`DELETE FROM mic WHERE id = $1`, [req.params.id]);
    res.json({ success: true });
  } catch (e: any) {
    // 23001 = trigger mic_manif_cct_guarda (manifestação viva de produção não pode sumir com o MIC).
    if (e?.code === '23001') { res.status(409).json({ success: false, message: 'Este MIC já foi manifestado no CCT em produção — não pode ser excluído.' }); return; }
    next(e);
  }
}

/** CCT (26/11/2026): MIC com manifestação viva (enviada, em dúvida ou manifestada) não muda mais — o que
 *  está no Portal tem de bater com o que está aqui. Tenant sem a migration (42P01) = sem trava. */
async function manifestacaoCctViva(db: any, micId: string): Promise<string | null> {
  // Chamada também DENTRO de transação (updateMic): lá um 42P01 abortaria tudo — checar sem gerar erro.
  if (!(await db.query(`SELECT to_regclass('mic_manifestacoes_cct') IS NOT NULL AS ok`)).rows[0].ok) return null;
  try {
    // Só PRODUÇÃO trava: um teste no ambiente de validação não pode congelar um MIC real.
    const r = (await db.query(`SELECT status FROM mic_manifestacoes_cct WHERE mic_id = $1 AND viva AND ambiente = 'producao' ORDER BY enviado_em DESC LIMIT 1`, [micId])).rows[0];
    if (!r) return null;
    if (r.status === 'MANIFESTADA') return 'Este MIC já foi manifestado no CCT (produção) — não pode mais ser alterado.';
    return `Este MIC tem uma manifestação no CCT em andamento (produção, ${r.status}). Resolva em Exportação → CCT antes de alterar.`;
  } catch (e: any) {
    if (e?.code === '42P01') return null;
    throw e;
  }
}
