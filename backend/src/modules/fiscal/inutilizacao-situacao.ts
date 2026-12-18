/**
 * O que fazer com um pedido de inutilização conforme a resposta (ou o erro) da ACBr.
 *
 * Regra de fundo: PENDENTE reserva a faixa, REJEITADA e ERRO liberam. Só libera quando há certeza de
 * que a SEFAZ NÃO homologou; na dúvida fica PENDENTE e o operador reconsulta.
 */
export type SituacaoInutilizacao = 'PENDENTE' | 'HOMOLOGADA' | 'REJEITADA' | 'ERRO';

/** 102 = homologada; 563 = a SEFAZ já tem pedido homologado desta mesma faixa. */
const HOMOLOGOU = new Set([102, 563]);

export function situacaoDoRetorno(r: any): SituacaoInutilizacao {
  const codigo = Number(r?.codigo_status || 0);
  if (HOMOLOGOU.has(codigo)) return 'HOMOLOGADA';
  // `erro` da ACBr não diz se a SEFAZ chegou a receber: continua PENDENTE.
  if (String(r?.status || '').toLowerCase() === 'rejeitado') return 'REJEITADA';
  return 'PENDENTE';
}

/** Falha do POST: 4xx é recusa antes de chegar na SEFAZ. Rede, tempo esgotado e 5xx são dúvida. */
export function situacaoDaFalha(status: number): SituacaoInutilizacao {
  return status >= 400 && status < 500 && status !== 408 ? 'ERRO' : 'PENDENTE';
}
