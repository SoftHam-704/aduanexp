/**
 * Builder do payload da NF-e de EXPORTAÇÃO (modelo 55, CFOP 7501) para a ACBr API REST.
 * Exportação indireta (comercial exportadora): ICMS imune (CST 41), idDest=3 (exterior),
 * destinatário estrangeiro (idEstrangeiro + UF 'EX' + cPais), detExport.exportInd referenciando
 * a chave da NF-e do fabricante (fim específico) + qExport por item. pag tPag 90 (sem fluxo
 * doméstico — câmbio é externo). Baseado na skill nfe-routines + builder do SoftHam-emissor.
 */

export const UF_CODE: Record<string, number> = {
  AC:12, AL:27, AP:16, AM:13, BA:29, CE:23, DF:53, ES:32, GO:52, MA:21, MT:51, MS:50, MG:31,
  PA:15, PB:25, PR:41, PE:26, PI:22, RJ:33, RN:24, RS:43, RO:11, RR:14, SC:42, SP:35, SE:28, TO:17,
};
export const UF_OFFSET: Record<string, number> = { AC:-300, AM:-240, MS:-240, MT:-240, RO:-240, RR:-240 };

const clean = (s: any) => String(s ?? '').replace(/\D/g, '');
const num = (v: any): number => { if (v == null) return 0; const n = typeof v === 'number' ? v : parseFloat(String(v)); return isNaN(n) ? 0 : n; };
const round2 = (n: number) => +n.toFixed(2);
/** Peso na NF-e: máx. 3 casas decimais (nossas colunas são numeric(15,4)). */
const round3 = (n: number) => +n.toFixed(3);
export const HOM_XPROD = 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';

export function buildDhEmi(uf: string): string {
  const offMin = UF_OFFSET[uf] ?? -180;
  const offTag = `-${String(Math.floor(Math.abs(offMin) / 60)).padStart(2, '0')}:00`;
  const d = new Date(Date.now() + offMin * 60_000 - 120_000); // 2 min no passado (clock drift)
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}${offTag}`;
}
/**
 * Higieniza texto livre para os campos de informação da NF-e.
 *
 * ⚠️ PRESERVA QUEBRA DE LINHA (02/09/2026). Antes não preservava, e por dois motivos somados:
 * `[^\x20-\xFF]` removia o \n (0x0A está abaixo de 0x20) e o `\s+ → ' '` colapsaria o resto.
 * Resultado no papel: "...Data 19/06/2026INDUSTRIA CERAMICA FRAGNANI LTDA..." — a nota
 * referenciada colada no nome da indústria, sem separação.
 *
 * As quebras são informação, não formatação: no bloco "DA FIRMA" que a aduana lê, razão social,
 * endereço e CNPJ ficam um por linha. O layout da NF-e aceita \n em infCpl/infAdFisco.
 *
 * Continua colapsando espaços/tabs DENTRO da linha e limitando a 2 quebras seguidas — texto
 * colado de planilha costuma trazer linhas vazias que só gastam espaço no documento.
 */
function sanitizeInf(s: any, max: number): string {
  if (!s) return '';
  return String(s)
    .replace(/\r\n?/g, '\n')                       // CRLF do Windows → \n
    .replace(/[—–−]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/[^\x20-\xFF\n]/g, '')                // mantém \n; tira o resto do controle
    .replace(/[ \t]+/g, ' ')                       // espaços dentro da linha
    .replace(/ *\n */g, '\n')                      // sem espaço sobrando na borda da quebra
    .replace(/\n{3,}/g, '\n\n')                    // no máximo uma linha em branco
    .trim().slice(0, max);
}
/** Campo de uma linha (endereço): o XSD recusa espaço na ponta e caractere fora do Latin-1 (ACBr 400 em xLgr, 14/12/2026). */
function linha(s: any, max: number, padrao: string): string {
  return sanitizeInf(s, 5000).replace(/\n+/g, ' ').trim().slice(0, max).trim() || padrao;
}

function foneValido(s: any): string | null { const d = clean(s); return d.length >= 6 && d.length <= 14 ? d : null; }

export interface EmitData {
  cnpj: string; razao_social: string; nome_fantasia?: string | null; ie?: string | null; crt: number;
  endereco?: string | null; numero?: string | null; bairro?: string | null; uf: string; cep?: string | null;
  municipio_ibge?: string | null; municipio_nome?: string | null; fone?: string | null;
}
export interface DestData {
  documento?: string | null; razao_social: string; endereco?: string | null; numero?: string | null;
  bairro?: string | null; cidade?: string | null; email?: string | null;
  cpais: string; xpais: string;
}
export interface ItemData {
  codigo_fabrica?: string | null; descricao: string; ncm?: string | null; unidade?: string | null;
  quantidade: any; valor_total: any; unidade_trib?: string | null; quantidade_trib?: any;
  /** Preço unitário COMERCIAL (por uCom) → vUnCom. vProd = qCom × vUnCom (SEFAZ rej. 629). */
  valor_unitario_com?: any;
  /** Preço unitário TRIBUTÁVEL (por uTrib) → vUnTrib. Difere do comercial quando uCom ≠ uTrib. */
  valor_unitario_trib: any;
  detExport?: { chNFe: string; qExport: any }[];
}
export interface VolData { quantidade?: any; especie?: string | null; marca?: string | null; numeracao?: string | null; peso_liquido?: any; peso_bruto?: any; frete?: any }
/** Grupo X03 `transporta` — a transportadora contratada. */
export interface TransportadorData {
  nome?: string | null; cnpj?: string | null; ie?: string | null;
  endereco?: string | null; numero?: string | null; municipio?: string | null; uf?: string | null;
  rntrc?: string | null;
}
/** Grupo X18 `veicTransp` / X22 `reboque` — placa + UF + RNTRC (o "Código ANTT" do DANFE). */
export interface VeiculoData { placa?: string | null; uf?: string | null; rntrc?: string | null }

export function buildNfeExportPayload(opts: {
  /** true = importador sem documento sai com idEstrangeiro VAZIO (config `exige_doc_importador=false`). */
  permitirIdEstrangeiroVazio?: boolean;
  ambiente: 'homologacao' | 'producao';
  emit: EmitData;
  dest: DestData;
  numero: number;
  natureza?: string;
  observacoes?: string | null;
  registro_exportacao?: string | null;
  ufSaidaPais?: string | null;
  localExporta?: string | null;
  localDespacho?: string | null;
  cfop?: string;            // '7501' indireta (default) · '7101' direta (smoke test)
  itens: ItemData[];
  volumes?: VolData | null;
  /** modFrete do layout 4.00 — quem contrata o frete (`processos.modalidade_frete`).
   *  0 Remetente (default) · 1 Destinatário · 2 Terceiros · 3 Próprio/Remetente
   *  4 Próprio/Destinatário · 9 Sem ocorrência de transporte. */
  modalidadeFrete?: string | null;
  /** Transportadora e veículos do processo → faixa "TRANSPORTADOR" do DANFE.
   *  Ausentes até 05/08/2026: o `transp` só levava modFrete e vol, e a faixa saía
   *  EM BRANCO no DANFE — nome, CNPJ, placa e Código ANTT (RNTRC) todos vazios. */
  transportador?: TransportadorData | null;
  veiculo?: VeiculoData | null;
  reboques?: VeiculoData[] | null;
  /** Reforma tributária — par CST + classificação tributária do IBS/CBS (`config_nfe`).
   *  Vem do banco porque a SEFAZ mexe na tabela dela sem aviso (ver comentário em ibsCbsItem).
   *  Ausente → cai no padrão fiscalmente correto: 410 / 410004. */
  ibsCbsCst?: string | null;
  ibsCbsCClassTrib?: string | null;
  /** Nº da fatura comercial (`processos.numero_fatura`) → campo NUMERAÇÃO dos volumes. */
  numeroFatura?: string | null;
  valor_desconto?: any;     // processos.valor_desconto — abate de vNF (D-01/A-02)
  outras_despesas?: any;    // processos.outras_despesas — soma em vNF (D-01/A-02)
}): Record<string, unknown> {
  const { ambiente, emit, dest, numero, itens } = opts;
  const cfop = opts.cfop || '7501';
  const indireta = /^750[12]$/.test(cfop); // export INDIRETA (fim específico)
  // 7102 (venda de mercadoria adquirida de terceiros) TAMBÉM referencia a nota de compra: a NF-e
  // 10.319 da Rio Aquidaban (trator), AUTORIZADA em produção em 21/10/2026, leva
  // <NFref><refNFe>…entrada 10317…</refNFe></NFref> e <detExport><exportInd><chNFe>…</chNFe>
  // <qExport>1</qExport></exportInd></detExport>. Seguimos o que já foi aceito em produção.
  const referenciaCompra = indireta || cfop === '7102';
  const tpAmb = ambiente === 'producao' ? 1 : 2;
  const empUF = emit.uf || 'MS';
  const empMun = String(emit.municipio_ibge ?? '9999999');
  const crt = Number(emit.crt) || 3;
  // nRE — Registro de Exportação. Obrigatório na ESTRUTURA do grupo exportInd, mas o RE não é mais
  // emitido (regime anterior à DU-E) e a DU-E só nasce DEPOIS desta nota. As NF-es 7501 nº 17255/17256
  // da Colorado, AUTORIZADAS em produção, transmitiram <nRE>000000000000</nRE> — 12 zeros.
  // padStart garante o elemento preenchido quando não há RE; se houver, o valor real é mantido.
  const nRE = clean(opts.registro_exportacao).slice(0, 12).padStart(12, '0');

  // Chaves distintas das NF-es de remessa consumidas — alimentam o ide/NFref (rej. 701).
  // Só na exportação INDIRETA (7501): na direta não há nota de fabricante a referenciar.
  const refNFes: string[] = referenciaCompra
    ? [...new Set(itens.flatMap((it) => (it.detExport || []).map((e) => e.chNFe)).filter((c) => c && c.length === 44))]
    : [];

  // ICMS export imune: Normal (CRT 3) → CST 41; Simples → CSOSN 400.
  const icmsItem = crt === 3 ? { ICMS40: { orig: 0, CST: '41' } } : { ICMSSN102: { orig: 0, CSOSN: '400' } };

  // ── REFORMA TRIBUTÁRIA — IBS/CBS (NT 2025.002) ────────────────────────────────
  // Rejeição 1115 "IBS/CBS não informado" — CONFIRMADA AO VIVO na SEFAZ-MS em 2026-08-01,
  // homologação. Obrigatório para CRT 3 desde 01/07/2026 (homologação) e 03/08/2026 (produção).
  //
  // A exportação é IMUNE a IBS/CBS (EC 132/2023; LC 214/2025 art. 81) — não há valor a calcular.
  // O que a SEFAZ exige é ESTRUTURA: o grupo com CST + classificação tributária.
  //   CST 410      = imunidade e não-incidência
  //   cClassTrib   = 410004 "Exportações de bens e serviços"
  // Fonte 🟢 lida em 2026-08-01: tabela oficial de Classificação Tributária do Portal da
  // Conformidade Fácil (SVRS) — dfe-portal.svrs.rs.gov.br/DFE/ClassificacaoTributaria.
  // (Um blog secundário afirmava "CST 500"; a tabela oficial diz 410. Par errado = rejeição 1024.)
  //
  // ⚠️ gIBSCBS é VEDADO quando CST=410: sem alíquota, o subgrupo não é preenchido.
  // ⚠️ Depende da ACBr do servidor suportar Det.Imposto.IBSCBS (Trunk2 ~nov/2025) + .xsd novos.
  //    Se a versão for anterior, ela descarta em silêncio e a 1115 volta — aí é infra, não código.
  //
  // 📌 03/08/2026 — POR QUE ESTE PAR SAIU DO CÓDIGO E FOI PARA `config_nfe`.
  // A homologação da SEFAZ-MS passou a recusar o `410004` com `999 Erro nao catalogado`,
  // o MESMO retorno que dá para código inexistente. Provado por experimento controlado:
  // o payload da nota autorizada em 01/08, reenviado sem alteração de conteúdo, tomou 999.
  // Varredura na faixa 410 no mesmo dia: 410001 e 410002 → AUTORIZADAS; 410004 (exportação),
  // 410008 (livros), 410013 e 410027 → 999. Tabela incompleta do lado deles, não regra nossa.
  // Com o par configurável, a troca é do usuário e não espera deploy.
  //
  // ⚠️ NÃO trocar para um código que "só autoriza": 410001 é BONIFICAÇÃO. Nota autorizada
  //    com classificação falsa é pior que nota rejeitada.
  const ibsCbsItem = {
    CST: String(opts.ibsCbsCst || '410').trim(),
    cClassTrib: String(opts.ibsCbsCClassTrib || '410004').trim(),
  };

  // ── O FRETE NÃO VAI NA NF-e (03/09/2026, decisão do dono) ─────────────────────────────────
  // O valor informado na aba VOLUMES do processo é dado LOGÍSTICO: existe para alimentar o
  // **campo 28 do MIC**, que é onde a operação precisa dele. Na nota de exportação ele não tem
  // função — o câmbio é externo e o valor negociado com o importador é o da mercadoria.
  //
  // Histórico curto: em 02/09 a 1ª nota da Cosmos tomou rejeição 535 («Total do Frete difere do
  // somatorio dos itens») porque o frete ia no ICMSTot sem ser rateado nos itens. Implementei o
  // rateio; o dono então esclareceu que o frete NÃO deveria estar na nota, ponto. Melhor:
  // remover um campo que não pertence ao documento é mais simples que rateá-lo corretamente.
  //
  // ⚠️ Por isso `vFrete: 0` fixo no total e nenhum `vFrete` nos itens. Quem consome o valor é
  // o `mic.controller` (sugestão do campo 28), lendo o MESMO `processo_volumes.frete`.
  const vFreteTotal = 0;

  const det = itens.map((it, i) => {
    // ── Preço COMERCIAL × TRIBUTÁVEL (corrigido em 2026-08-01, rejeição 629) ──────
    // O builder usava UM único preço (`valor_unitario_trib`) para vUnCom E vUnTrib.
    // Funcionava por coincidência: antes da dualidade, preco_unitario_trib == valor_unitario.
    // Com uCom=PEC/uTrib=KG os dois divergem (preço por peça × preço por quilo) e a SEFAZ
    // rejeita com 629 "Valor do Produto difere do produto Valor Unitário de Comercialização
    // e Quantidade Comercial", porque vProd ≠ qCom × vUnCom.
    // Agora cada um recebe o seu; vProd continua vindo de valor_total (fonte de verdade).
    const qCom = num(it.quantidade);
    const vProd = round2(num(it.valor_total) || num(it.valor_unitario_com) * qCom);
    const qTrib = num(it.quantidade_trib) || qCom;
    // ── 13/11/2026, rejeição 630 (Rio Aquidaban, NF 10380) ─────────────────────────────────────
    // O unitário vem do banco ARREDONDADO (ex.: 12.492,48 / 79.200 LT = 0,157733… gravado como 0,1577).
    // A SEFAZ confere vProd = qTrib × vUnTrib (630) e vProd = qCom × vUnCom (629): 79.200 × 0,1577 =
    // 12.489,84 ≠ 12.492,48 → rejeição. vProd é a fonte de verdade; se o unitário gravado não fecha
    // com ele no centavo, recalcula com até 10 casas (o layout aceita TDec_1110v).
    const unitarioQueFecha = (q: number, gravado: number) => {
      if (!(q > 0)) return gravado || 0;
      if (gravado && Math.abs(round2(gravado * q) - vProd) < 0.005) return gravado;
      return Number((vProd / q).toFixed(10));
    };
    const vUnCom = unitarioQueFecha(qCom, num(it.valor_unitario_com));
    const vUnTrib = unitarioQueFecha(qTrib, num(it.valor_unitario_trib));
    // detExport (export indireta CFOP 7501): exportInd = { nRE, chNFe, qExport }. SEFAZ rej.701 sem ele.
    const exps = referenciaCompra ? (it.detExport || []).filter((e) => e.chNFe && e.chNFe.length === 44) : [];

    // ── AS DUAS UNIDADES NO DANFE (pedido do operador, 06/08/2026) ──────────────
    // O XML já leva as duas grandezas (uCom/qCom/vUnCom e uTrib/qTrib/vUnTrib), mas o DANFE
    // tem COLUNAS FIXAS e a ACBr imprime só a COMERCIAL. Quem confere na aduana precisa ver
    // também a tributável — é ela que sustenta o peso e o valor declarados.
    // `infAdProd` é o campo previsto no layout para isso: o DANFE o imprime logo abaixo da
    // descrição do item. Não é gambiarra de leiaute — é onde a informação do item mora.
    //
    // Só entra quando as unidades DIVERGEM: em M2→M2 ou UN→UN repetir o mesmo número seria
    // ruído em documento que já é denso.
    const uCom = (it.unidade || 'UN').slice(0, 6);
    const uTrib = (it.unidade_trib || it.unidade || 'UN').slice(0, 6);
    const n4 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
    const n6 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
    const infAdProd = (uCom.toUpperCase() !== uTrib.toUpperCase())
      ? sanitizeInf(`Qtd. comercial: ${n4(qCom)} ${uCom} x ${n6(vUnCom)} | `
                  + `Qtd. tributavel: ${n4(qTrib)} ${uTrib} x ${n6(vUnTrib)}`, 500)
      : '';

    return {
      nItem: i + 1,
      prod: {
        cProd: (it.codigo_fabrica || String(i + 1)).slice(0, 60),
        cEAN: 'SEM GTIN',
        xProd: (tpAmb === 2 && i === 0) ? HOM_XPROD : (it.descricao || 'PRODUTO').slice(0, 120),
        NCM: (clean(it.ncm) || '00000000').padStart(8, '0').slice(0, 8),
        CFOP: cfop,
        uCom: (it.unidade || 'UN').slice(0, 6),
        qCom, vUnCom, vProd,
        cEANTrib: 'SEM GTIN',
        uTrib: (it.unidade_trib || it.unidade || 'UN').slice(0, 6),
        qTrib, vUnTrib,
        indTot: 1,
        ...(exps.length ? { detExport: exps.map((e) => ({ exportInd: { nRE, chNFe: e.chNFe, qExport: num(e.qExport) } })) } : {}),
      },
      // Fora de `prod`: no layout, infAdProd é irmão de prod/imposto dentro de det.
      ...(infAdProd ? { infAdProd } : {}),
      imposto: {
        ICMS: icmsItem,
        PIS: { PISNT: { CST: '07' } },
        COFINS: { COFINSNT: { CST: '07' } },
        IBSCBS: ibsCbsItem,                                  // reforma tributária (rej. 1115)
      },
    };
  });

  const vProd = round2(itens.reduce((s, it) => s + (num(it.valor_total) || num(it.valor_unitario_trib) * num(it.quantidade)), 0));
  const vFrete = vFreteTotal;   // mesma origem do rateio por item — uma verdade só
  // D-01/A-02: fórmula única — vNF = vProd − vDesc + vOutro + vFrete (mesma do recomputeProcessoTotais).
  const vDesc = round2(num(opts.valor_desconto));
  const vOutro = round2(num(opts.outras_despesas));
  const vNF = round2(vProd - vDesc + vOutro + vFrete);

  // destinatário estrangeiro — idEstrangeiro: alfanumérico 5–20 chars (regex SEFAZ).
  let idEstr = String(dest.documento || '').replace(/[^A-Za-z0-9]/g, '');
  if (idEstr.length < 5) idEstr = 'EXTERIOR';
  idEstr = idEstr.slice(0, 20);
  // Empresa que opera com importador SEM documento (Rio Aquidaban): vai VAZIO, como o legado dela —
  // a SEFAZ aceita (schema permite {0} ou 5–20 caracteres; teste em homologação: cStat 100). NUNCA
  // um código interno: o cadastro guarda "LEGADO-123" só para ser único no banco, e sem esta
  // trava ele seguiria como "LEGADO123" na nota fiscal. A AUSÊNCIA da tag é rejeitada pelo esquema,
  // por isso a string vazia, não `undefined`.
  if (opts.permitirIdEstrangeiroVazio
      && (/^legado/i.test(String(dest.documento || '').trim()) || String(dest.documento || '').replace(/[^A-Za-z0-9]/g, '').length < 5)) {
    idEstr = '';
  }
  const enderDest: Record<string, unknown> = {
    xLgr: linha(dest.endereco, 60, 'EXTERIOR'),
    nro: linha(dest.numero, 60, 'S/N'),
    xBairro: linha(dest.bairro, 60, 'EXTERIOR'),
    cMun: '9999999',
    xMun: linha(dest.cidade, 60, 'EXTERIOR'),
    UF: 'EX',
    // 5860 = PARAGUAI na tabela BACEN. Era '2496' — que é ESTADOS UNIDOS — pareado
    // com o texto 'PARAGUAI' na linha de baixo: o código dizia uma coisa e o texto
    // outra, e só o Siscomex (que lê o código) denunciou. Ver db/fix_paises_bacen_2026-08-05.sql.
    cPais: String(dest.cpais || '5860'),
    xPais: (dest.xpais || 'PARAGUAI').slice(0, 60),
  };

  const vol = opts.volumes;
  // modFrete — quem contrata o frete. Histórico:
  //   fixo 9 → contradizia vFrete > 0 ("sem transporte" + "frete custou X"), relatado em 03/08;
  //   derivado `vFrete > 0 ? 1 : 9` → tirou a contradição, mas ESCOLHIA por conta do operador.
  //   05/08 (processo 17313): o operador pediu para escolher, com padrão 0 (Remetente).
  // Agora é DADO (`processos.modalidade_frete`, default '0'), não inferência.
  //
  // Única coerência que continua imposta: 9 = "sem ocorrência de transporte" é incompatível
  // com frete destacado. Se houver vFrete > 0 com 9 escolhido, cai para 0 (Remetente) — a
  // SEFAZ rejeitaria a contradição, e silenciar o valor do frete seria pior que ajustar o código.
  const modEscolhido = String(opts.modalidadeFrete ?? '0').trim() || '0';
  const modFrete = (vFrete > 0 && modEscolhido === '9') ? '0' : modEscolhido;
  const transp: Record<string, unknown> = { modFrete: Number(modFrete) };

  // ── TRANSPORTADOR (X03) e VEÍCULOS (X18/X22) ───────────────────────────────
  // Preenchem a faixa "TRANSPORTADOR / VOLUMES TRANSPORTADOS" do DANFE, que até
  // 05/08/2026 saía inteiramente em branco — inclusive o "Código ANTT", que é o
  // RNTRC do veicTransp. Só entram quando HÁ transporte: com modFrete 9 a nota
  // afirma que não houve, e declarar veículo ali seria contradição.
  const placaLimpa = (p?: string | null) => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const rntrcLimpo = (r?: string | null) => clean(r).slice(0, 8);
  // ⚠️ SEM `RNTRC` aqui. O layout NF-e 4.00 tem o campo em veicTransp (X21), mas a ACBr REST
  // devolve 400 InvalidJsonProperty: `Property "RNTRC" does not refer to a known property in
  // type "Nfe.Sefaz.DTO.TVeiculo"` — o DTO dela não expõe essa propriedade. Bateu na emissão
  // real de 06/08/2026 e travou o operador. `placa` e `UF` passam; só o RNTRC não existe.
  // O Código ANTT do DANFE fica vazio até acharmos onde a ACBr aceita o dado — layout ter o
  // campo não garante que o fornecedor implementou.
  // UF do veículo: o layout aceita as 27 siglas brasileiras + 'EX' (exterior). A frota da
  // Colorado tem caminhão PARAGUAIO cadastrado com uf='PY' — sigla que não existe no tipo TUf
  // e seria recusada. Qualquer sigla não-brasileira vira 'EX', que é o valor previsto para
  // veículo estrangeiro. Sem UF, omite (é opcional).
  const UF_BR = new Set(['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA',
    'PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO']);
  const ufVeiculo = (uf?: string | null) => {
    const s = String(uf || '').toUpperCase().trim().slice(0, 2);
    if (!s) return null;
    return UF_BR.has(s) ? s : 'EX';
  };
  const veicGrupo = (v?: VeiculoData | null) => {
    const placa = placaLimpa(v?.placa);
    if (!placa) return null;
    const uf = ufVeiculo(v?.uf);
    return { placa, ...(uf ? { UF: uf } : {}) };
  };

  if (modFrete !== '9') {
    const t = opts.transportador;
    if (t && (t.nome || t.cnpj)) {
      const doc = clean(t.cnpj);
      const endereco = [t.endereco, t.numero].filter(Boolean).join(', ').trim();
      transp.transporta = {
        // O cadastro guarda transportador autônomo com CPF no campo `cnpj` (A. RODRIGUES,
        // DATA DESPACHOS). O layout tem tags distintas — escolhe pelo tamanho, nunca chuta.
        ...(doc.length === 14 ? { CNPJ: doc } : {}),
        ...(doc.length === 11 ? { CPF: doc } : {}),
        ...(t.nome ? { xNome: String(t.nome).slice(0, 60) } : {}),
        ...(clean(t.ie) ? { IE: clean(t.ie).slice(0, 14) } : {}),
        ...(endereco ? { xEnder: endereco.slice(0, 60) } : {}),
        ...(t.municipio ? { xMun: String(t.municipio).slice(0, 60) } : {}),
        ...(t.uf ? { UF: String(t.uf).toUpperCase().slice(0, 2) } : {}),
      };
    }
    // RNTRC é da EMPRESA transportadora, não da placa: o cadastro do veículo não o tem,
    // então cai para o da transportadora — que é o número impresso em "Código ANTT".
    const rntrcPadrao = rntrcLimpo(opts.veiculo?.rntrc) || rntrcLimpo(t?.rntrc);
    const veic = veicGrupo({ ...(opts.veiculo || {}), rntrc: rntrcPadrao });
    if (veic) transp.veicTransp = veic;
    const rebs = (opts.reboques || []).map((r) => veicGrupo({ ...r, rntrc: rntrcLimpo(r?.rntrc) || rntrcPadrao })).filter(Boolean);
    if (rebs.length) transp.reboque = rebs;
  }

  if (vol && (num(vol.quantidade) || num(vol.peso_bruto) || num(vol.peso_liquido))) {
    transp.vol = [{
      // qVol é INTEIRO no layout (contagem de volumes) — trunca decimal residual.
      ...(num(vol.quantidade) ? { qVol: Math.round(num(vol.quantidade)) } : {}),
      // trim() nos dois (21/10/2026, caso real Colorado/João): a ACBr valida marca/esp contra
      // um regex que exige início E FIM com caractere não-espaço (^[!-ÿ]…[!-ÿ]$). "REAL METAIS "
      // com um espaço esquecido no fim bateu nesse regex e travou a emissão com
      // "ValidationFailed: O campo 'InfNFe.Transp.Vol[0].Marca' não corresponde ao formato
      // esperado" — mensagem técnica que não diz "tem um espaço sobrando". Espaço no fim de um
      // campo de texto é erro de digitação trivial, não deveria travar a transmissão.
      ...(String(vol.especie || '').trim() ? { esp: String(vol.especie).trim() } : {}),
      ...(String(vol.marca || '').trim() ? { marca: String(vol.marca).trim() } : {}),
      // ── nVol = FATURA COMERCIAL (03/09/2026, decisão do dono; prioridade invertida em
      // 08/09/2026, pedido do Amarildo/Cosmos) ──────────────────────────────────────────────
      // O campo NUMERAÇÃO do grupo de volumes leva o nº da fatura comercial. É onde a aduana
      // procura essa referência no DANFE.
      // 🔴 A fatura tinha precedência sobre a numeração manual do volume só quando o campo
      // manual estava VAZIO — mas `processo_volumes.numeracao` é preenchido em quase todo
      // processo (às vezes com um número de lote/carga, não a fatura) e nunca é limpo quando o
      // processo muda de fatura agregada. Resultado real: fatura "040/2026" vinculada ao
      // processo, mas a NF-e saiu com "112" (numeração antiga da aba Volumes) — a fatura nunca
      // aparecia na nota. Agora a FATURA MANDA sempre que preenchida; a numeração manual do
      // volume só entra como fallback quando o processo não tem fatura vinculada.
      ...(opts.numeroFatura ? { nVol: String(opts.numeroFatura).slice(0, 60) }
        : (vol.numeracao ? { nVol: String(vol.numeracao).slice(0, 60) } : {})),
      // pesoL/pesoB: layout aceita no máximo 15 algarismos e 3 CASAS DECIMAIS. Nossas colunas
      // são numeric(15,4) e o peso vindo do qTrib chega com 4 casas (ex.: 25376.0000) — a ACBr
      // recusa antes da SEFAZ ("tem 9 algarismos e 4 casas decimais"). round3 corrigido 2026-08-01.
      ...(num(vol.peso_liquido) ? { pesoL: round3(num(vol.peso_liquido)) } : {}),
      ...(num(vol.peso_bruto) ? { pesoB: round3(num(vol.peso_bruto)) } : {}),
    }];
  }

  const infCpl = sanitizeInf(opts.observacoes, 5000);
  const enderEmit: Record<string, unknown> = {
    xLgr: linha(emit.endereco, 60, 'NAO INFORMADO'),
    nro: linha(emit.numero, 60, 'S/N'),
    xBairro: linha(emit.bairro, 60, 'NAO INFORMADO'),
    cMun: empMun,
    xMun: linha(emit.municipio_nome, 60, 'NAO INFORMADO'),
    UF: empUF,
    CEP: clean(emit.cep).slice(0, 8).padEnd(8, '0'),
    cPais: '1058', xPais: 'BRASIL',
    ...(foneValido(emit.fone) ? { fone: foneValido(emit.fone)! } : {}),
  };

  return {
    ambiente,
    infNFe: {
      versao: '4.00',
      ide: {
        cUF: UF_CODE[empUF] ?? 50,
        cNF: String(Math.floor(10_000_000 + Math.random() * 89_999_999)),
        natOp: (opts.natureza || 'EXPORTACAO').slice(0, 60),
        mod: 55, serie: 1, nNF: numero,
        dhEmi: buildDhEmi(empUF),
        tpNF: 1, idDest: 3, cMunFG: empMun,
        tpImp: 1, tpEmis: 1, cDV: 0, tpAmb,
        finNFe: 1, indFinal: 0, indPres: 9, indIntermed: 0,
        procEmi: 0, verProc: 'AduanExp 1.0',
        // ── NFref — CAUSA DA REJEIÇÃO 701 (corrigido em 2026-08-01) ────────────────
        // A exportação indireta exige a NF-e do fabricante referenciada em DOIS lugares:
        //   1) aqui, no nível da NOTA  → ide/NFref/refNFe   ← faltava, e é o que a SEFAZ cobra
        //   2) no nível do ITEM        → det/prod/detExport/exportInd/chNFe
        // Enviávamos só o (2), e a SEFAZ devolvia 701 "Não informado Nota Fiscal referenciada".
        // EVIDÊNCIA: a NF-e 7501 nº 17255 da Colorado, AUTORIZADA em produção, traz
        //   <NFref><refNFe>3526075688382…</refNFe></NFref> no ide.
        // Chaves distintas (um processo pode consumir várias notas de remessa).
        ...(refNFes.length ? { NFref: refNFes.map((ch) => ({ refNFe: ch })) } : {}),
      },
      emit: {
        CNPJ: clean(emit.cnpj),
        xNome: emit.razao_social,
        ...(emit.nome_fantasia ? { xFant: emit.nome_fantasia } : {}),
        enderEmit,
        ...(clean(emit.ie) ? { IE: clean(emit.ie) } : (crt === 3 ? {} : { IE: 'ISENTO' })),
        CRT: crt,
      },
      dest: {
        idEstrangeiro: idEstr,
        xNome: (dest.razao_social || 'EXTERIOR').slice(0, 60),
        indIEDest: 9,
        enderDest,
        ...(dest.email ? { email: String(dest.email).slice(0, 60) } : {}),
      },
      det,
      total: {
        ICMSTot: {
          vBC: 0, vICMS: 0, vICMSDeson: 0, vFCP: 0, vBCST: 0, vST: 0, vFCPST: 0, vFCPSTRet: 0,
          vProd, vFrete, vSeg: 0, vDesc, vII: 0, vIPI: 0, vIPIDevol: 0, vPIS: 0, vCOFINS: 0, vOutro,
          vNF,
        },
        // ── Totalizador de IBS/CBS (grupo W03 da NT 2025.002) ─────────────────────
        // Obrigatório: sem ele a SEFAZ devolve 1119 "Total de IBS e CBS não informado"
        // (confirmado ao vivo em 2026-08-01, homologação SEFAZ-MS).
        // Exportação é IMUNE (LC 214/2025 art. 81) → todos os valores ZERO. É estrutura, não cálculo.
        //
        // FORMA CONFIRMADA PELO BINDER DA ACBr (sondagem com propriedade-sentinela, 2026-08-01,
        // sem transmitir nada — a sentinela garante 400 antes da emissão):
        //   IBSCBSTot é do tipo TIBSCBSMonoTot; gIBS é do tipo TGIBS.
        //   os NOMES são gIBSUF / gIBSMun (não "…Tot", como a reconstrução do layout sugeria).
        // Todos os campos abaixo são OBRIGATÓRIOS — a ACBr os enumerou um a um, e a estrutura
        // final foi validada por sondagem (payload mínimo: a resposta acusou emit/det/transp
        // faltando e ZERO ocorrências de IBSCBSTot ⇒ o grupo passou inteiro).
        // Histórico das tentativas erradas, para ninguém repetir:
        //   ausente                                  → SEFAZ 1119 "Total de IBS e CBS não informado"
        //   achatado { vBCIBSCBS, vIBS, vCBS, vIS }  → ACBr InvalidJsonProperty
        //   gIBS só com vIBS                          → ACBr ValidationFailed (8 campos faltando)
        //   só { vBCIBSCBS }                          → testado em 03/08: NÃO era a causa do 999
        IBSCBSTot: {
          vBCIBSCBS: 0,
          gIBS: {
            vIBS: 0, vCredPres: 0, vCredPresCondSus: 0,
            gIBSUF:  { vDif: 0, vDevTrib: 0, vIBSUF: 0 },
            gIBSMun: { vDif: 0, vDevTrib: 0, vIBSMun: 0 },
          },
          gCBS: { vCBS: 0, vDif: 0, vDevTrib: 0, vCredPres: 0, vCredPresCondSus: 0 },
        },
      },
      transp,
      pag: { detPag: [{ indPag: 0, tPag: '90', vPag: 0 }] },
      ...(infCpl ? { infAdic: { infCpl } } : {}),
      // Grupo de exportação (obrigatório p/ CFOP 7xxx — local de embarque/saída do país).
      exporta: {
        UFSaidaPais: (opts.ufSaidaPais || empUF).slice(0, 2),
        xLocExporta: sanitizeInf(opts.localExporta || 'EXTERIOR', 60) || 'EXTERIOR',
        ...(opts.localDespacho ? { xLocDespacho: sanitizeInf(opts.localDespacho, 60) } : {}),
      },
      infRespTec: {
        CNPJ: clean(process.env.RESP_TEC_CNPJ || '17504829000124'),
        xContato: (process.env.RESP_TEC_CONTATO || 'HAMILTON LUIZ R SILVA').slice(0, 60),
        email: (process.env.RESP_TEC_EMAIL || 'contato@softham.com.br').slice(0, 60),
        fone: clean(process.env.RESP_TEC_FONE || '67996078885').slice(0, 14),
      },
    },
  };
}
