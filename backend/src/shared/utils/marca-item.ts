/**
 * Marca EFETIVA de um item de nota de entrada (11/11/2026) — calculada na LEITURA, não copiada na importação.
 * Ordem: marca gravada no item (digitada pelo operador ou vinda do volume da NF-e) >
 *        marca_padrao do fornecedor > razão social do emitente sem a forma societária.
 * Assim, preencher/alterar `fornecedores.marca_padrao` vale para as faturas JÁ existentes; a marca
 * digitada no item continua mandando.
 * @param nei alias de notas_entrada_itens · @param ne alias de notas_entrada · @param f alias de fornecedores
 */
export function marcaEfetivaSql(nei = 'nei', ne = 'ne', f = 'f'): string {
  return `COALESCE(NULLIF(btrim(${nei}.marca), ''), NULLIF(btrim(${f}.marca_padrao), ''),
    NULLIF(btrim(regexp_replace(regexp_replace(${ne}.emitente_nome, '(^|\s)(LTDA|EIRELI|EPP|S/?A|ME|MEI|CIA)\.?(?=\s|$)', ' ', 'gi'), '\s+', ' ', 'g')), ''))`;
}
