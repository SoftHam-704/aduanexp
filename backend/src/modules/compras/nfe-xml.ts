/**
 * Parser de NF-e (modelo 55) SEM dependência externa. O XML da NF-e usa namespace
 * DEFAULT (xmlns sem prefixo) → as tags são simples (<emit>, <prod>, <det nItem="1">),
 * o que torna a extração por tag confiável. Foca no que a importação de COMPRA precisa.
 * O XML cru é preservado em notas_entrada.xml_conteudo (snapshot legal — regra 4).
 */

const strip = (s: string) => s.replace(/<!\[CDATA\[(.*?)\]\]>/gs, '$1').trim();

/** primeiro valor da tag <name>…</name> dentro de `scope` (não-guloso). */
export function tag(scope: string, name: string): string {
  const m = scope.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? strip(m[1]) : '';
}
const num = (v: string) => (v ? Number(v) : null);

/** extrai o primeiro bloco <name ...>…</name> (com atributos) de `scope`. */
export function block(scope: string, name: string): string {
  const m = scope.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
}
/** todos os blocos <name ...>…</name>. */
export function blocks(scope: string, name: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(scope))) out.push(m[1]);
  return out;
}

export interface NFeItem {
  numero_item: number; codigo_fornecedor: string; descricao: string; ncm: string; cfop: string;
  unidade: string; quantidade: number; valor_unitario: number | null; valor_total: number | null;
  valor_icms: number | null; valor_ipi: number | null;
  // UAT 2026-08-01: a NF-e traz DUPLA unidade por item — uCom/qCom (comercial) e uTrib/qTrib
  // (tributável = onde mora o PESO real, ex. uTrib=KG). Antes só uCom/qCom eram lidos e o peso
  // se perdia. Aditivo — unidade/quantidade (comercial) continuam intocadas.
  unidade_trib: string; quantidade_trib: number;
}
export interface NFeDuplicata { numero: string; vencimento: string | null; valor: number | null }
export interface NFeParsed {
  chave: string; numero: string; serie: string; data_emissao: string | null; natureza: string;
  /** ide/tpNF: '0' = entrada, '1' = saída. Opcional: só serve p/ reconhecer a NF-e de ENTRADA PRÓPRIA. */
  tp_nf?: string;
  emit: { cnpj: string; nome: string; fantasia: string; ie: string; uf: string };
  dest: { cnpj: string; nome: string; ie?: string; uf?: string };
  valor_total: number | null; valor_produtos: number | null; bc_icms: number | null;
  valor_icms: number | null; valor_ipi: number | null; modalidade_frete: string | null;
  frete: number | null;
  seguro: number | null; outras_despesas: number | null; desconto: number | null; valor_st: number | null;
  vol: { quantidade: number | null; especie: string; marca: string; numeracao: string; peso_liquido: number | null; peso_bruto: number | null };
  itens: NFeItem[]; duplicatas: NFeDuplicata[];
    /** Nota SEM cobrança: bonificação/brinde/doação (CFOP x910 em todos os itens), forma de pagamento 90 ("sem pagamento") e nenhuma duplicata. Não gera conta a pagar. */
  sem_cobranca: boolean;
}

const onlyDate = (raw: string): string | null => {
  if (!raw) return null;
  const m = raw.match(/(\d{4}-\d{2}-\d{2})/); return m ? m[1] : null;
};

export function parseNFe(xml: string): NFeParsed {
  // normaliza: remove prefixos de namespace das tags (<ns2:emit> → <emit>) p/ robustez
  xml = xml.replace(/<(\/?)[A-Za-z][\w.-]*:/g, '<$1');
  // chave: Id="NFe<44>" (tolera aspas simples/duplas e o prefixo NFe opcional)
  const idm = xml.match(/<infNFe[^>]*\bId=["']?(?:NFe)?(\d{44})/i);
  const chave = idm ? idm[1] : '';
  if (chave.length !== 44) throw new Error('XML não é uma NF-e modelo 55 válida (chave de 44 dígitos não encontrada). Pode ser NFC-e/CT-e/evento.');

  const ide = block(xml, 'ide');
  const emitB = block(xml, 'emit');
  const destB = block(xml, 'dest');
  const enderEmit = block(emitB, 'enderEmit');
  const total = block(xml, 'total');
  const icmsTot = block(total, 'ICMSTot');
  const transp = block(xml, 'transp');
  const volB = block(transp, 'vol');
  const cobr = block(xml, 'cobr');

  const itens: NFeItem[] = blocks(xml, 'det').map((det, i) => {
    const prod = block(det, 'prod');
    const imposto = block(det, 'imposto'); // nItem é atributo do <det> → usamos a ordem (i+1)
    return {
      numero_item: i + 1,
      codigo_fornecedor: tag(prod, 'cProd'),
      descricao: tag(prod, 'xProd'),
      ncm: tag(prod, 'NCM'),
      cfop: tag(prod, 'CFOP'),
      unidade: tag(prod, 'uCom'),
      quantidade: Number(tag(prod, 'qCom')) || 0,
      valor_unitario: num(tag(prod, 'vUnCom')),
      valor_total: num(tag(prod, 'vProd')),
      valor_icms: num(tag(imposto, 'vICMS')),
      valor_ipi: num(tag(imposto, 'vIPI')),
      unidade_trib: tag(prod, 'uTrib'),
      quantidade_trib: Number(tag(prod, 'qTrib')) || 0,
    };
  });

  const duplicatas: NFeDuplicata[] = blocks(cobr, 'dup').map((d) => ({
    numero: tag(d, 'nDup'), vencimento: onlyDate(tag(d, 'dVenc')), valor: num(tag(d, 'vDup')),
  }));

  // Forma de pagamento: tPag 90 = "Sem pagamento" (bonificação, amostra, remessa). Só vale como "sem cobrança" se o XML
  // declara o grupo <pag> e NENHUMA duplicata — na dúvida (sem <pag>, ou com duplicata) a nota continua gerando a conta.
  const formasPag = blocks(block(xml, 'pag'), 'detPag').map((d) => tag(d, 'tPag'));
  // O tPag 90 SOZINHO não basta: medido na Aquidaban (15/12/2026), 14 de 17 notas com 90 e sem duplicata eram compras/vendas
  // normais (CFOP 6501/6502/6102…) cujo fornecedor marca 90 mesmo cobrando. Por isso exige também CFOP de bonificação (5910/6910/7910).
  const sem_cobranca = formasPag.length > 0 && formasPag.every((t) => t === '90') && duplicatas.length === 0
    && itens.length > 0 && itens.every((i) => /^[567]910$/.test(i.cfop));

  return {
    chave,
    numero: tag(ide, 'nNF'),
    serie: tag(ide, 'serie'),
    data_emissao: onlyDate(tag(ide, 'dhEmi') || tag(ide, 'dEmi')),
    natureza: tag(ide, 'natOp'),
    tp_nf: tag(ide, 'tpNF'),
    emit: {
      cnpj: tag(emitB, 'CNPJ') || tag(emitB, 'CPF'),
      nome: tag(emitB, 'xNome'),
      fantasia: tag(emitB, 'xFant'),
      ie: tag(emitB, 'IE'),
      uf: tag(enderEmit, 'UF'),
    },
    dest: {
      cnpj: tag(destB, 'CNPJ') || tag(destB, 'CPF'),
      nome: tag(destB, 'xNome'),
      ie: tag(destB, 'IE'),
      uf: tag(block(destB, 'enderDest'), 'UF'),
    },
    valor_total: num(tag(icmsTot, 'vNF')),
    valor_produtos: num(tag(icmsTot, 'vProd')),
    bc_icms: num(tag(icmsTot, 'vBC')),
    valor_icms: num(tag(icmsTot, 'vICMS')),
    valor_ipi: num(tag(icmsTot, 'vIPI')),
    modalidade_frete: tag(transp, 'modFrete') || null,
    frete: num(tag(icmsTot, 'vFrete')),
    // ── DESPESAS QUE COMPÕEM O CUSTO (03/09/2026) ───────────────────────────────────────────
    // O que a indústria cobra ALÉM da mercadoria e que o operador rateava na mão antes de
    // aplicar a margem. Ficavam de fora do custo, e a venda saía barata: na nota 113339 da
    // Colorado, R$ 144,46 de frete viraram R$ 156,02 a menos no preço de venda.
    // `vDesc` entra NEGATIVO — desconto reduz o custo, não aumenta.
    seguro: num(tag(icmsTot, 'vSeg')),
    outras_despesas: num(tag(icmsTot, 'vOutro')),
    desconto: num(tag(icmsTot, 'vDesc')),
    valor_st: num(tag(icmsTot, 'vST')),
    vol: {
      quantidade: num(tag(volB, 'qVol')),
      especie: tag(volB, 'esp'),
      marca: tag(volB, 'marca'),
      numeracao: tag(volB, 'nVol'),
      peso_liquido: num(tag(volB, 'pesoL')),
      peso_bruto: num(tag(volB, 'pesoB')),
    },
    itens,
    duplicatas, sem_cobranca,
  };
}

// ════════════════════════════════════════════════════════════════════
// UAT 2026-08-01: diagnóstico de consistência da NF-e importada (Importar XML no
// Processo). Três travas de severidades DIFERENTES:
//  T1 destinatário ≠ empresa do tenant → sem caso legítimo, o CALLER bloqueia (400).
//  T2 emitente ≠ fornecedor do memorando → misturar fornecedores é suportado (toggle
//     "todos" do estoque) → só avisa.
//  T3 item com CFOP fora de fim específico (5501/5502/6501/6502) → não é mercadoria de
//     exportação (erro do comprador/fornecedor, segundo o contador) → só avisa.
// Função pura (sem I/O) — quem chama busca o CNPJ do tenant (config_emitente) e do
// fornecedor do memorando e decide o que fazer com destinatario_ok (bloquear ou não).
// ════════════════════════════════════════════════════════════════════
const CFOP_FIM_ESPECIFICO = ['5501', '5502', '6501', '6502'];

// ── NF-e de ENTRADA PRÓPRIA (23/10/2026, Rio Aquidaban / exportação direta 7102) ────────────
// Quando a empresa compra de quem NÃO emite nota (leilão, pessoa física), ela mesma emite a
// NF-e de entrada: emitente = o tenant, tpNF = 0, destinatário = o VENDEDOR. É o documento de
// aquisição do bem que depois sai com CFOP 7102 (caso real: NF-e 10.317 → saída 10.319).
// Reconhecida SÓ por: tpNF=0 + emitente igual ao CNPJ do tenant + destinatário com documento.
// Qualquer outra nota segue exatamente as regras de antes (T1: destinatário = tenant).
export function ehEntradaPropria(nf: NFeParsed, tenantCnpj?: string): boolean {
  const d = (s?: string) => String(s || '').replace(/\D/g, '');
  const t = d(tenantCnpj);
  return !!t && String(nf.tp_nf || '').trim() === '0' && d(nf.emit?.cnpj) === t && !!d(nf.dest?.cnpj);
}

/** Quem é o "fornecedor" da nota: o emitente, ou o destinatário (vendedor) numa entrada própria. */
export function contraparteNFe(nf: NFeParsed, tenantCnpj?: string): { cnpj: string; nome: string; ie: string; uf: string } {
  if (ehEntradaPropria(nf, tenantCnpj)) {
    return { cnpj: nf.dest.cnpj, nome: nf.dest.nome, ie: nf.dest.ie || '', uf: nf.dest.uf || '' };
  }
  return { cnpj: nf.emit.cnpj, nome: nf.emit.nome, ie: nf.emit.ie, uf: nf.emit.uf };
}

export interface NFeDiagnostico {
  entrada_propria?: boolean;
  destinatario_ok: boolean; destinatario_cnpj: string;
  fornecedor_confere: boolean; emit_cnpj: string; memorando_fornecedor_cnpj: string;
  itens_fora_fim_especifico: { numero_item: number; cfop: string; descricao: string }[];
}

export function diagnosticarNFe(nf: NFeParsed, opts: { tenantCnpj?: string; memorandoFornecedorCnpj?: string } = {}): NFeDiagnostico {
  const d = (s?: string) => String(s || '').replace(/\D/g, '');
  const destCnpj = d(nf.dest?.cnpj);
  const tenantCnpj = d(opts.tenantCnpj);
  // sem config_emitente preenchido OU sem <dest> no XML → não dá p/ comparar, não bloqueia.
  const propria = ehEntradaPropria(nf, opts.tenantCnpj);
  const destinatario_ok = propria || !tenantCnpj || !destCnpj || destCnpj === tenantCnpj;
  const emitCnpj = d(contraparteNFe(nf, opts.tenantCnpj).cnpj);
  const fornCnpj = d(opts.memorandoFornecedorCnpj);
  // sem memorando/fornecedor pra comparar (fora do contexto de um processo) → não avisa à toa.
  const fornecedor_confere = !fornCnpj || !emitCnpj || emitCnpj === fornCnpj;
  const itens_fora_fim_especifico = nf.itens
    .filter((it) => it.cfop && !CFOP_FIM_ESPECIFICO.includes(it.cfop))
    .map((it) => ({ numero_item: it.numero_item, cfop: it.cfop, descricao: it.descricao }));
  return {
    entrada_propria: propria,
    destinatario_ok, destinatario_cnpj: nf.dest?.cnpj || '',
    fornecedor_confere, emit_cnpj: contraparteNFe(nf, opts.tenantCnpj).cnpj || '', memorando_fornecedor_cnpj: opts.memorandoFornecedorCnpj || '',
    itens_fora_fim_especifico,
  };
}
