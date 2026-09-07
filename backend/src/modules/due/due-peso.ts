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

/** POST /api/due/:id/distribuir-peso — preenche o peso dos itens a partir do peso do processo. */
export async function distribuirPeso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;

    const d = (await db.query(
      `SELECT d.id, d.status, d.processo_id, p.numero AS processo,
              (SELECT peso_liquido FROM processo_volumes v WHERE v.processo_id = p.id) AS peso_processo
         FROM due d JOIN processos p ON p.id = d.processo_id
        WHERE d.id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    if (!['RASCUNHO', 'REJEITADA'].includes(d.status)) {
      res.status(409).json({ success: false, message: `DU-E ${d.status} não é editável.` });
      return;
    }

    const pesoProcesso = num(d.peso_processo);
    if (!(pesoProcesso > 0)) {
      res.status(422).json({
        success: false,
        message: `O processo ${d.processo} não tem peso líquido informado (aba Volumes). `
          + `Sem ele não há de onde tirar o peso dos itens — preencha o peso do processo primeiro, `
          + `ou informe item a item aqui mesmo.`,
      });
      return;
    }

    const itens = (await db.query(
      `SELECT id, sequencia, peso_liquido, valor_local_embarque, quantidade_estatistica
         FROM due_itens WHERE due_id = $1 ORDER BY sequencia`, [id])).rows;
    if (!itens.length) { res.status(422).json({ success: false, message: 'DU-E sem itens.' }); return; }

    const comPeso = itens.filter((i: any) => num(i.peso_liquido) > 0);
    const semPeso = itens.filter((i: any) => !(num(i.peso_liquido) > 0));
    if (!semPeso.length) {
      res.json({ success: true, data: { alterados: 0, metodo: 'nada', mensagem: 'Todos os itens já têm peso.' } });
      return;
    }

    const jaAlocado = comPeso.reduce((a: number, i: any) => a + num(i.peso_liquido), 0);
    const aDistribuir = r4(pesoProcesso - jaAlocado);
    if (!(aDistribuir > 0)) {
      res.status(422).json({
        success: false,
        message: `Os itens que já têm peso somam ${jaAlocado} kg, que é igual ou maior que o peso do `
          + `processo (${pesoProcesso} kg). Não sobra peso para distribuir — confira os valores.`,
      });
      return;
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

    await db.transaction(async (c: any) => {
      for (const a of alteracoes) {
        await c.query(`UPDATE due_itens SET peso_liquido = $1 WHERE id = $2 AND due_id = $3`, [a.peso, a.id, id]);
      }
    });

    const conferencia = r4(jaAlocado + alteracoes.reduce((a: number, x: any) => a + x.peso, 0));
    res.json({ success: true, data: {
      alterados: alteracoes.length,
      metodo,
      peso_processo: pesoProcesso,
      soma_final: conferencia,
      bate: Math.abs(conferencia - pesoProcesso) < 0.0001,
      mensagem: metodo === 'exato'
        ? `Processo de um item só: os ${pesoProcesso} kg do processo são deste item. Valor exato, não é estimativa.`
        : metodo === 'rateio_valor'
          ? `${alteracoes.length} item(ns) receberam peso por rateio proporcional ao valor. A soma bate com os ${pesoProcesso} kg do processo. **Confira antes de registrar** — rateio é estimativa.`
          : `${alteracoes.length} item(ns) receberam peso em partes iguais (os valores estavam zerados). **Confira antes de registrar.**`,
      itens: alteracoes,
    } });
  } catch (e) { next(e); }
}
