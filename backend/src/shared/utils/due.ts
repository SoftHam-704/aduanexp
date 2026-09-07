// Número da DU-E — validação de formato.
//
// Por que isto existe (incidente de 10/08/2026): o campo `processos.chave_due` é texto livre na
// tela do processo, e um operador anotou ali "RESTANTE DA NOTA FISCAL --". O campo 36 do MIC dá
// PRECEDÊNCIA a esse campo sobre o `registro_exportacao` digitado, então o MIC foi para a aduana
// com a frase impressa no lugar do número da DU-E — enquanto a DU-E correta (26BR001424417-7)
// estava gravada ao lado e era ignorada.
//
// A lição não é "o operador errou": é que um documento que vai à fiscalização nunca deve imprimir
// texto livre sob um rótulo que promete um número oficial. Quem imprime valida antes.
//
// Formato da DU-E: AA + "BR" + 9 dígitos + dígito verificador — com ou sem hífen antes do DV.
//   26BR001424417-7   (15 caracteres, como o Siscomex devolve)
//   26BR0000000001    (14, sem hífen)
const FORMATO_DUE = /^\d{2}BR\d{9}-?\d$/i;

/** `true` quando o valor tem cara de número de DU-E de verdade. */
export function ehNumeroDue(valor: unknown): boolean {
  return FORMATO_DUE.test(String(valor ?? '').trim());
}

// ── CHAVE DE ACESSO ≠ NÚMERO (03/09/2026) ───────────────────────────────────────────────────
// Ao separar os dois campos na tela (o legado Delphi sempre os teve separados), a validação
// acima passou a barrar a CHAVE — que tem outro formato:
//     número  26BR000610445-0   ano + BR + 9 dígitos + DV
//     chave   26CEF164987944    ano + 3 letras do órgão + dígitos
// A regra que protege continua a mesma: o campo não aceita texto livre, porque o MIC e o CRT
// imprimem o conteúdo sob um rótulo que promete identificador oficial. Só o desenho do que é
// "válido" muda — alfanumérico curto, sem espaço, e nunca uma frase.
const FORMATO_CHAVE_DUE = /^[0-9A-Z]{10,30}$/i;

/** `true` quando o valor tem cara de CHAVE de acesso da DU-E (não do número). */
export function ehChaveDue(valor: unknown): boolean {
  const v = String(valor ?? '').trim();
  // Sem espaço é o que separa identificador de anotação: "RESTANTE DA NOTA FISCAL" tem espaços,
  // e foi exatamente o que entrou no campo em 10/08. Aceita o número também — quem digitar o
  // número na chave erra de campo, não de conteúdo, e o documento continua imprimindo algo real.
  return FORMATO_CHAVE_DUE.test(v) || ehNumeroDue(v);
}

/**
 * Devolve o número da DU-E pronto para impressão, ou `''` quando o conteúdo não é uma DU-E.
 * Use SEMPRE isto antes de imprimir "DUE: …" em MIC, CRT ou qualquer documento de fronteira.
 */
export function dueParaImpressao(valor: unknown): string {
  const v = String(valor ?? '').trim();
  return ehNumeroDue(v) ? v.toUpperCase() : '';
}
