/**
 * "Informar DU-E registrada" — o despachante (ou o exportador) registrou a DU-E no Portal Único
 * fora do sistema; aqui se traz o número de volta. Fecha o ciclo do pacote de dados.
 *
 * Por que existe (levantamento de 23/10/2026): o registro é ato pessoal (e-CPF) e o Portal não
 * importa XML de DU-E, então o AduanExp não transmite. O número registrado precisa voltar para
 * alimentar o Hub ("exportados"), o checklist e o campo 36 do MIC — via `processos.numero_due` (todos os processos da DU-E).
 *
 * ⚠️ MESMA PROTEÇÃO do registro direto (21/08/2026): o número só é espelhado no processo quando a DU-E é
 * de PRODUÇÃO. Número de treinamento/validação não vale perante a Receita e, se espelhado,
 * faria o painel mentir e o MIC sair com DU-E inexistente. Por isso `producao` tem de vir
 * explícito (checkbox na tela) — o padrão é NÃO espelhar.
 */
import { Request, Response, NextFunction } from 'express';
import { espelharNumeroDue, conflitoDeViva } from './due.controller';

/** Aceita "26BR0014042272", "26BR001404227-2" e minúsculas; devolve o formato do CHECK do banco. */
export function normalizarNumeroDue(raw: unknown): string | null {
  const s = String(raw ?? '').toUpperCase().replace(/[\s-]/g, '');
  return /^[0-9]{2}[A-Z]{2}[0-9]{10}$/.test(s) ? s : null;
}

const STATUS_PERMITIDOS = ['RASCUNHO', 'REJEITADA', 'ERRO'];

export async function informarRegistroDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const numero = normalizarNumeroDue(req.body?.numero);
    if (!numero) {
      res.status(400).json({ success: false, error: 'NUMERO_DUE_INVALIDO',
        message: 'Número da DU-E inválido. Formato: 2 dígitos do ano + 2 letras + 10 dígitos (ex.: 26BR0014042272).' });
      return;
    }
    const producao = req.body?.producao === true;
    const dataTxt = String(req.body?.data_registro ?? '').slice(0, 10);
    const dataRegistro = /^\d{4}-\d{2}-\d{2}$/.test(dataTxt) ? dataTxt : null;
    if (dataRegistro && dataRegistro > new Date().toISOString().slice(0, 10)) {
      res.status(400).json({ success: false, message: 'A data de registro não pode ser futura.' }); return;
    }

    const d = (await db.query(`SELECT id, status, numero FROM due WHERE id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    // Já tem número, ou está em andamento no Siscomex (REGISTRANDO/EM_DUVIDA): não sobrescrever.
    if (d.numero || !STATUS_PERMITIDOS.includes(d.status)) {
      res.status(409).json({ success: false,
        message: `DU-E com status ${d.status}${d.numero ? ` (nº ${d.numero})` : ''} não aceita informar registro — só RASCUNHO, REJEITADA ou ERRO, sem número.` });
      return;
    }

    try {
      let aplicado = false;
      await db.transaction(async (c: any) => {
        const up = await c.query(`
          UPDATE due SET status = 'REGISTRADA', numero = $1, ambiente = $2,
                 json_retorno = COALESCE(json_retorno, $3::jsonb), motivo_rejeicao = NULL,
                 data_registro = COALESCE($4::date::timestamptz, now()), atualizado_em = now()
           WHERE id = $5 AND numero IS NULL AND status IN ('RASCUNHO','REJEITADA','ERRO')`,
          [numero, producao ? 'producao' : 'validacao',
           JSON.stringify({ origem: 'INFORMADA_MANUALMENTE', em: new Date().toISOString() }), dataRegistro, id]);
        if (!up.rowCount) return;   // outra ação mudou a DU-E entre a leitura e o UPDATE — nada gravado
        aplicado = true;
        if (producao) await espelharNumeroDue(c, id, numero);   // todos os processos da DU-E, no campo numero_due
      });
      if (!aplicado) {
        res.status(409).json({ success: false, message: 'A DU-E mudou de estado enquanto você informava o registro (já tem número ou saiu de RASCUNHO/REJEITADA/ERRO). Recarregue e confira.' });
        return;
      }
    } catch (e: any) {
      const conflito = await conflitoDeViva(db, e);   // reviver REJEITADA com a NF-e ja em outra DU-E viva
      if (conflito) { res.status(409).json({ success: false, error: 'DUE_ATIVA_EXISTENTE', message: conflito }); return; }
      if (e?.code === '23505') {   // unq_due_numero
        res.status(409).json({ success: false, message: `O número ${numero} já está em outra DU-E deste sistema.` }); return;
      }
      throw e;
    }
    res.json({ success: true, data: { id, numero, ambiente: producao ? 'producao' : 'validacao', espelhado_no_processo: producao },
      message: producao
        ? `DU-E ${numero} registrada e ligada ao processo.`
        : `DU-E ${numero} anotada como de TESTE (validação): não vai para o Hub nem para o MIC.` });
  } catch (e) { next(e); }
}
