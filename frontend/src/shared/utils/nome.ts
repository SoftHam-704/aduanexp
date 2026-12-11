// Nome de pessoa/empresa para EXIBIÇÃO (11/12/2026). Cadastros antigos vêm TODOS em caixa alta ("LOIDIMAR ROMERO ROSSATTI"),
// o que pesa na leitura do grid. Aqui só se converte quando o texto inteiro está em maiúsculas; o que já tem
// minúsculas é respeitado como foi digitado. Nunca grava nada: o dado do banco não muda.
const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'y', 'del', 'la', 'las', 'los', 'em', 'a', 'o']);
const SIGLAS = new Set(['LTDA', 'ME', 'EPP', 'EIRL', 'SRL', 'SA', 'SAS', 'SPA', 'CIA', 'EIRELI', 'MEI', 'CNPJ', 'CPF', 'RG', 'BR', 'PY', 'AR', 'UY', 'CL', 'BO', 'MS', 'PR', 'SP', 'II', 'III', 'IV']);

export function nomeProprio(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (s !== s.toUpperCase() || s === s.toLowerCase()) return s; // já tem minúsculas, ou não tem letras
  return s.split(/(\s+)/).map((tok, i) => {
    if (/^\s+$/.test(tok)) return tok;
    const limpo = tok.replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (!limpo) return tok;                                    // números, "S/A" já tratado abaixo
    if (SIGLAS.has(limpo) || /^[A-Z]{1,2}(\.[A-Z]{1,2})+\.?$/.test(tok) || /^[A-Z]\/[A-Z]$/.test(tok)) return tok; // LTDA, S.A., S/A
    if (i > 0 && LIGACAO.has(limpo.toLowerCase())) return tok.toLowerCase();
    return tok.toLowerCase().replace(/(^|[-'’./(])([a-zà-ÿ])/g, (_m, a, b) => a + b.toUpperCase());
  }).join('');
}
