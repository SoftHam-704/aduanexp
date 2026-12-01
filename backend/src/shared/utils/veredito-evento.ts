/**
 * Veredito de um EVENTO fiscal (cancelamento, encerramento, CC-e, condutor, DF-e) a partir da resposta da ACBr.
 *
 * Por que existe (01/12/2026): a ACBr responde HTTP 200 mesmo quando a SEFAZ RECUSA o evento; o veredito vem DENTRO da
 * resposta (`codigo_status` / `status` / `autorizacao.codigo_status`). Gravar "cancelada" só porque a chamada não deu
 * erro deixou a NF-e 17707 da Colorado cancelada aqui e autorizada na SEFAZ. Este é o ÚNICO lugar que interpreta isso.
 *
 * Três saídas — a terceira existe porque "não sei" não pode virar nem "valeu" nem "recusou":
 *  - OK            a SEFAZ registrou o evento (135/136, ou situação "registrado" quando não há código; `extraOk` p/ 155).
 *  - RECUSADO      a SEFAZ recusou (código fora do aceito, ou situação "rejeitado").
 *  - DUPLICADO     573/631: o evento JÁ foi registrado antes (a 1ª resposta pode ter se perdido). Decide-se pela CONSULTA.
 *  - INDETERMINADO sem código e sem situação conclusiva (pendente, erro…): a SEFAZ pode registrar depois. Consultar.
 */
export type Veredito =
  | { tipo: 'OK'; codigo: number | null }
  | { tipo: 'RECUSADO'; codigo: number | null; motivo: string }
  | { tipo: 'DUPLICADO'; codigo: number; motivo: string }
  | { tipo: 'INDETERMINADO'; codigo: number | null; motivo: string };

/** 135 evento registrado e vinculado · 136 registrado sem vínculo. */
export const EVENTO_ACEITO = [135, 136];
/** 573 duplicidade de evento (NF-e) · 631 duplicidade de evento (MDF-e). */
export const EVENTO_DUPLICADO = [573, 631];

export function vereditoEvento(r: any, extraOk: number[] = []): Veredito {
  const codigo = Number(r?.codigo_status ?? r?.cStat ?? r?.autorizacao?.codigo_status) || null;
  const motivoBruto = r?.motivo_status ?? r?.motivo ?? r?.xMotivo ?? r?.autorizacao?.motivo_status ?? '';
  const situacao = String(r?.status ?? '').trim().toLowerCase();
  const motivo = String(motivoBruto || '').trim();

  if (codigo != null) {
    if ([...EVENTO_ACEITO, ...extraOk].includes(codigo)) return { tipo: 'OK', codigo };
    if (EVENTO_DUPLICADO.includes(codigo)) return { tipo: 'DUPLICADO', codigo, motivo: motivo || 'evento já registrado' };
    return { tipo: 'RECUSADO', codigo, motivo: motivo || 'sem motivo informado' };
  }
  if (situacao === 'registrado') return { tipo: 'OK', codigo: null };
  if (situacao === 'rejeitado') return { tipo: 'RECUSADO', codigo: null, motivo: motivo || 'rejeitado pela SEFAZ' };
  return { tipo: 'INDETERMINADO', codigo: null, motivo: motivo || (situacao ? `situação "${situacao}"` : 'resposta sem código nem situação') };
}

/** "501 — motivo" ou só o motivo. */
export const descreve = (v: { codigo: number | null; motivo?: string }) =>
  `${v.codigo ?? ''}${v.codigo && v.motivo ? ' — ' : ''}${v.motivo ?? ''}`.trim();
