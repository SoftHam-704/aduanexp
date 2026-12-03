import { Request, Response, NextFunction } from 'express';

// ════════════════════════════════════════════════════════════════════════════════════════════
// RATEIO DO PESO LÍQUIDO POR NOTA, PROPORCIONAL À QUANTIDADE (02/12/2026, pedido do dono).
//
// Reproduz a regra observada numa DU-E registrada via FazComex, conferida item a item no Portal:
//   1. item com unidade tributável KG → peso líquido = quantidade estatística;
//   2. demais itens (UN, M2, ...)     → em CADA nota, o que sobra do peso líquido da nota depois
//      dos itens em KG é dividido proporcionalmente à QUANTIDADE (não ao valor);
//   3. o resíduo de arredondamento vai no último item rateado: a soma fecha com a nota.
//
// Peso líquido da nota = vol.pesoL do payload AUTORIZADO (snapshot fiscal, só leitura); sem ele,
// o peso do processo (aba Volumes).
//
// Só roda quando o operador clica (nunca na criação) e recalcula TODOS os itens da DU-E,
// inclusive os já preenchidos. Depois disso cada item continua editável.
// ════════════════════════════════════════════════════════════════════════════════════════════

const num = (v: any) => Number(v || 0);
const r4 = (v: number) => Number(v.toFixed(4));
const ehKg = (u: any) => /^kg$/i.test(String(u ?? '').trim());
const falha = (message: string) => Object.assign(new Error(message), { status: 422 });

export interface ItemRateio { id: string; sequencia: number; unidade: string | null; quantidade: any }
export interface NotaRateio { nfe: string | number; pesoNota: number; itens: ItemRateio[] }
export interface PesoRateado { id: string; sequencia: number; peso: number; rateado: boolean }

/** Pura. Devolve o peso de cada item da nota; lança {status:422} quando não dá para calcular. */
export function ratearNota(n: NotaRateio): { pesos: PesoRateado[]; aviso: string | null } {
  const semQtd = n.itens.filter((i) => !(num(i.quantidade) > 0));
  if (semQtd.length) throw falha(`NF-e ${n.nfe}: item(ns) ${semQtd.map((i) => i.sequencia).join(', ')} sem quantidade estatística.`);

  const kg = n.itens.filter((i) => ehKg(i.unidade));
  const outros = n.itens.filter((i) => !ehKg(i.unidade));
  const somaKg = r4(kg.reduce((a, i) => a + num(i.quantidade), 0));
  const pesos: PesoRateado[] = kg.map((i) => ({ id: i.id, sequencia: i.sequencia, peso: r4(num(i.quantidade)), rateado: false }));

  if (!outros.length) {
    // pesoL sai na NF-e com 3 casas: diferença menor que isso é arredondamento, não divergência.
    const diverge = n.pesoNota > 0 && Math.abs(n.pesoNota - somaKg) >= 0.001;
    return {
      pesos,
      aviso: diverge ? `NF-e ${n.nfe}: os itens em KG somam ${somaKg} kg e o peso líquido da nota é ${n.pesoNota} kg.` : null,
    };
  }

  if (!(n.pesoNota > 0)) throw falha(`NF-e ${n.nfe} sem peso líquido (nem na nota, nem na aba Volumes do processo).`);
  const sobra = r4(n.pesoNota - somaKg);
  if (!(sobra > 0)) {
    throw falha(`NF-e ${n.nfe}: os itens em KG somam ${somaKg} kg e o peso líquido da nota é ${n.pesoNota} kg — não sobra peso para os demais itens.`);
  }

  const somaQtd = outros.reduce((a, i) => a + num(i.quantidade), 0);
  let acumulado = 0;
  outros.forEach((i, idx) => {
    const peso = idx === outros.length - 1 ? r4(sobra - acumulado) : r4(sobra * num(i.quantidade) / somaQtd);
    acumulado = r4(acumulado + peso);
    if (!(peso > 0)) throw falha(`NF-e ${n.nfe}: o rateio deixaria o item ${i.sequencia} sem peso.`);
    pesos.push({ id: i.id, sequencia: i.sequencia, peso, rateado: true });
  });
  return { pesos, aviso: null };
}

/** POST /api/due/:id/ratear-peso — tudo ou nada: se uma nota não fecha, nada é gravado. */
export async function ratearPeso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const d = (await db.query(`SELECT status FROM due WHERE id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    if (!['RASCUNHO', 'REJEITADA'].includes(d.status)) {
      res.status(409).json({ success: false, message: `DU-E ${d.status} não é editável.` }); return;
    }

    const linhas = (await db.query(`
      SELECT di.id, di.sequencia, di.nfe_saida_id, di.quantidade_estatistica,
             COALESCE(NULLIF(TRIM(ip.unidade_tributaria), ''), ip.unidade) AS unidade,
             ns.numero AS nfe_numero,
             (SELECT SUM((v->>'pesoL')::numeric)
                FROM jsonb_array_elements(COALESCE(ns.payload->'infNFe'->'transp'->'vol', '[]'::jsonb)) v) AS peso_nota,
             (SELECT SUM(pv.peso_liquido) FROM processo_volumes pv WHERE pv.processo_id = ns.processo_id) AS peso_processo
        FROM due_itens di
        LEFT JOIN itens_processo ip ON ip.id = di.item_processo_id
        LEFT JOIN nfes_saida ns ON ns.id = di.nfe_saida_id
       WHERE di.due_id = $1
       ORDER BY di.sequencia`, [id])).rows;
    if (!linhas.length) { res.status(422).json({ success: false, message: 'DU-E sem itens.' }); return; }
    if (linhas.some((l: any) => !l.nfe_saida_id)) {
      res.status(422).json({ success: false, message: 'DU-E antiga, sem item ligado à nota — exclua o rascunho e crie de novo.' }); return;
    }

    const notas = new Map<string, NotaRateio>();
    for (const l of linhas as any[]) {
      let n = notas.get(l.nfe_saida_id);
      if (!n) { n = { nfe: l.nfe_numero, pesoNota: num(l.peso_nota) || num(l.peso_processo), itens: [] }; notas.set(l.nfe_saida_id, n); }
      n.itens.push({ id: l.id, sequencia: l.sequencia, unidade: l.unidade, quantidade: l.quantidade_estatistica });
    }

    const planos = [...notas.values()].map(ratearNota);
    const pesos = planos.flatMap((p) => p.pesos);
    const avisos = planos.map((p) => p.aviso).filter(Boolean) as string[];

    await db.transaction(async (c: any) => {
      await c.query(`
        UPDATE due_itens di SET peso_liquido = t.peso
          FROM unnest($2::uuid[], $3::numeric[]) AS t(id, peso)
         WHERE di.id = t.id AND di.due_id = $1`,
        [id, pesos.map((p) => p.id), pesos.map((p) => p.peso)]);
    });

    const rateados = pesos.filter((p) => p.rateado).length;
    const total = r4(pesos.reduce((a, p) => a + p.peso, 0));
    res.json({ success: true, data: {
      total, rateados, em_kg: pesos.length - rateados, notas: notas.size, avisos,
      mensagem: `${pesos.length} itens em ${notas.size} nota(s): ${pesos.length - rateados} em KG (peso = quantidade) e ${rateados} rateado(s) por quantidade. Total ${total.toLocaleString('pt-BR', { maximumFractionDigits: 4 })} kg.`,
    } });
  } catch (e: any) {
    if (e?.status === 422) { res.status(422).json({ success: false, message: e.message }); return; }
    next(e);
  }
}
