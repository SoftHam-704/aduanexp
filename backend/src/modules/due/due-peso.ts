import { Request, Response, NextFunction } from 'express';

// ════════════════════════════════════════════════════════════════════════════════════════════
// PESO LÍQUIDO DOS ITENS DA DU-E — o campo que travava a rotina inteira.
//
// Situação em 21/08/2026: 29 de 30 itens das 9 DU-Es em rascunho estavam sem peso, e o passo 2
// do wizard bloqueava o registro. Não era falta de dado — era dado que não descia.
//
// De onde o peso vem, em ordem de fidelidade:
//   1. `itens_processo.peso_liquido` — EXATO, mas só existe quando a unidade tributável da nota
//      do fabricante é KG (nos 9 processos isso valia para 1 item de 30).
//   2. `processo_volumes.peso_liquido` — o peso da REMESSA. É o número que vai no MIC e no CRT,
//      e é o que a aduana pesa na balança. Está preenchido nos 9 processos.
//
// Como distribuímos o (2) pelos itens:
//   · Processo de UM item → o peso todo é daquele item. **Exato, não é rateio.**
//   · Vários itens → preserva quem já tem peso real e distribui o RESTANTE proporcionalmente ao
//     valor de cada item. Valor é o melhor proxy quando as unidades divergem (peça, caixa,
//     litro não se somam entre si).
//   · O resíduo de arredondamento vai no último item, para a soma bater EXATAMENTE com o peso
//     do processo — que é o número que a aduana confere.
//
// ⚠️ NÃO é automático na criação, de propósito. Rateio por valor é ESTIMATIVA quando há vários
// itens, e estimativa que entra sozinha em documento fiscal é como número errado vira oficial.
// O operador aciona, o sistema explica o que fez, e ele confere e edita.
// ════════════════════════════════════════════════════════════════════════════════════════════

const num = (v: any) => Number(v || 0);
const r4 = (v: number) => Number(v.toFixed(4));

interface Grupo { nfeId: string | null; processoId: string; processo: number; peso: number; itens: any[] }
interface Plano { alteracoes: { id: string; sequencia: number; peso: number }[]; metodo: 'exato' | 'rateio_valor' | 'rateio_igual'; jaAlocado: number }

/** Distribui o peso de UM processo (uma NF-e da DU-E) pelos itens SEM peso: preserva o peso real
 *  informado, rateia o restante por valor, resíduo no último item — soma bate EXATAMENTE com o processo.
 *  Devolve null se todos os itens do grupo já têm peso. Lança {status,message} se não sobra peso. */
function planejarGrupo(g: Grupo): Plano | null {
  const comPeso = g.itens.filter((i: any) => num(i.peso_liquido) > 0);
  const semPeso = g.itens.filter((i: any) => !(num(i.peso_liquido) > 0));
  if (!semPeso.length) return null;
  const jaAlocado = comPeso.reduce((a: number, i: any) => a + num(i.peso_liquido), 0);
  const aDistribuir = r4(g.peso - jaAlocado);
  if (!(aDistribuir > 0)) {
    throw Object.assign(new Error(
      `Processo ${g.processo}: os itens que já têm peso somam ${jaAlocado} kg, que é igual ou maior que o peso do `
      + `processo (${g.peso} kg). Não sobra peso para distribuir — confira os valores.`), { status: 422 });
  }
  // Chave do rateio: valor. Se todos os valores forem zero (não deveria, mas o mundo é o
  // mundo), cai para partes iguais — nunca divide por zero nem deixa item sem peso.
  const somaValor = semPeso.reduce((a: number, i: any) => a + num(i.valor_local_embarque), 0);
  const porValor = somaValor > 0;
  const metodo = semPeso.length === 1 && comPeso.length === 0
    ? 'exato'                                   // 1 item = o peso do processo é dele
    : (porValor ? 'rateio_valor' : 'rateio_igual');
  let acumulado = 0;
  const alteracoes = semPeso.map((it: any, idx: number) => {
    const ultimo = idx === semPeso.length - 1;
    let peso: number;
    if (ultimo) {
      // Resíduo no último: garante que a soma bate EXATAMENTE com o peso do processo.
      peso = r4(aDistribuir - acumulado);
    } else {
      const fracao = porValor ? num(it.valor_local_embarque) / somaValor : 1 / semPeso.length;
      peso = r4(aDistribuir * fracao);
      acumulado = r4(acumulado + peso);
    }
    return { id: it.id, sequencia: it.sequencia, peso };
  });
  return { alteracoes, metodo, jaAlocado };
}

/** POST /api/due/:id/distribuir-peso — preenche o peso dos itens a partir do peso de CADA processo
 *  (uma DU-E tem N NF-e/processos: a distribuição é POR NOTA, nunca misturando processos). */
export async function distribuirPeso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;

    const d = (await db.query(`SELECT id, status, processo_id, nfe_saida_id FROM due WHERE id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    if (!['RASCUNHO', 'REJEITADA'].includes(d.status)) {
      res.status(409).json({ success: false, message: `DU-E ${d.status} não é editável.` });
      return;
    }

    // Processos da DU-E (due_nfes; DU-E legada sem vínculo: d.processo_id) com o peso do processo.
    const procs = (await db.query(`
      SELECT x.nfe_saida_id, p.id AS processo_id, p.numero AS processo,
             (SELECT SUM(v.peso_liquido) FROM processo_volumes v WHERE v.processo_id = p.id) AS peso_processo
        FROM (SELECT nfe_saida_id, processo_id FROM due_nfes WHERE due_id = $1
              UNION ALL SELECT d.nfe_saida_id, d.processo_id FROM due d
               WHERE d.id = $1 AND d.processo_id IS NOT NULL
                 AND NOT EXISTS (SELECT 1 FROM due_nfes WHERE due_id = $1)) x
        JOIN processos p ON p.id = x.processo_id
       ORDER BY p.numero`, [id])).rows;
    if (!procs.length) { res.status(422).json({ success: false, message: 'DU-E sem NF-e/processo vinculado.' }); return; }

    const itens = (await db.query(
      `SELECT id, nfe_saida_id, sequencia, peso_liquido, valor_local_embarque, quantidade_estatistica
         FROM due_itens WHERE due_id = $1 ORDER BY sequencia`, [id])).rows;
    if (!itens.length) { res.status(422).json({ success: false, message: 'DU-E sem itens.' }); return; }

    const grupos: Grupo[] = procs.map((p: any) => ({
      nfeId: p.nfe_saida_id, processoId: p.processo_id, processo: p.processo, peso: num(p.peso_processo),
      // item legado sem nfe_saida_id só é atribuível quando há UM processo
      itens: itens.filter((i: any) => (i.nfe_saida_id ?? (procs.length === 1 ? p.nfe_saida_id : undefined)) === p.nfe_saida_id),
    }));

    // Só quem PRECISA de peso (nota com item sem peso) exige o peso do processo (aba Volumes). Nota cujos itens
    // já têm peso é ignorada — não trava a DU-E inteira por causa de outra nota.
    const semPesoProc = grupos.filter((g) => g.itens.some((i: any) => !(num(i.peso_liquido) > 0)) && !(g.peso > 0));
    if (semPesoProc.length) {
      res.status(422).json({
        success: false,
        message: `O(s) processo(s) ${semPesoProc.map((g) => g.processo).join(', ')} tem(têm) item sem peso e não tem(têm) peso líquido informado (aba Volumes). `
          + `Sem ele não há de onde tirar o peso dos itens — preencha o peso do processo primeiro, `
          + `ou informe item a item aqui mesmo.`,
      });
      return;
    }

    const planos: { g: Grupo; plano: Plano }[] = [];
    for (const g of grupos) {
      const plano = planejarGrupo(g);   // pode lançar 422 (não sobra peso)
      if (plano) planos.push({ g, plano });
    }
    if (!planos.length) {
      res.json({ success: true, data: { alterados: 0, metodo: 'nada', mensagem: 'Todos os itens já têm peso.' } });
      return;
    }

    await db.transaction(async (c: any) => {
      for (const { plano } of planos) {
        for (const a of plano.alteracoes) {
          await c.query(`UPDATE due_itens SET peso_liquido = $1 WHERE id = $2 AND due_id = $3`, [a.peso, a.id, id]);
        }
      }
    });

    const alteracoes = planos.flatMap(({ plano }) => plano.alteracoes);
    // Conferência por processo: soma final dos itens do grupo = peso do processo (os grupos já completos entram como estão)
    const alvo = planos.map((p) => p.g);   // só as notas que receberam peso entram na conferência
    const somaPorGrupo = alvo.map((g) => {
      const alt = new Map(alteracoes.map((a) => [a.id, a.peso]));
      return r4(g.itens.reduce((a: number, i: any) => a + (alt.has(i.id) ? alt.get(i.id)! : num(i.peso_liquido)), 0));
    });
    const pesoTotal = r4(alvo.reduce((a, g) => a + g.peso, 0));
    const conferencia = r4(somaPorGrupo.reduce((a, x) => a + x, 0));
    const metodos = new Set(planos.map((p) => p.plano.metodo));
    const metodo = metodos.size === 1 ? [...metodos][0] : (metodos.has('rateio_valor') ? 'rateio_valor' : 'rateio_igual');
    const nProc = planos.length;
    res.json({ success: true, data: {
      alterados: alteracoes.length,
      metodo,
      peso_processo: pesoTotal,
      soma_final: conferencia,
      bate: alvo.every((g, i) => Math.abs(somaPorGrupo[i] - g.peso) < 0.0001),
      mensagem: metodo === 'exato'
        ? `${nProc === 1 ? 'Processo de um item só' : `${nProc} processos de um item só`}: o peso do processo é do item. Valor exato, não é estimativa.`
        : metodo === 'rateio_valor'
          ? `${alteracoes.length} item(ns) em ${nProc} processo(s) receberam peso por rateio proporcional ao valor, DENTRO de cada processo. A soma de cada processo bate com o seu peso (total ${pesoTotal} kg). **Confira antes de registrar** — rateio é estimativa.`
          : `${alteracoes.length} item(ns) receberam peso em partes iguais (os valores estavam zerados). **Confira antes de registrar.**`,
      itens: alteracoes,
    } });
  } catch (e: any) {
    if (e?.status === 422) { res.status(422).json({ success: false, message: e.message }); return; }
    next(e);
  }
}
