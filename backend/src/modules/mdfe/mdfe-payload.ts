/**
 * Builder do payload MDF-e 3.00 (modelo 58), modal RODOVIÁRIO.
 *
 * ORIGEM: portado de `MeuDFe/backend/src/lib/mdfe-payload.ts`, que tem MDF-e autorizado em
 * SEFAZ-MS desde 30/05/2026 — as regras fiscais vêm de lá e da skill `mdfe-routines`, não de
 * dedução. O que MUDOU na portabilidade: lá a entrada é um `form` jsonb; aqui é o registro
 * relacional (`mdfe` + `mdfe_condutores` + `mdfe_documentos`) e o `config_emitente`, porque o
 * AduanExp já tem frota, motoristas e NF-es como tabelas. Nada de segunda verdade sobre a frota.
 *
 * REJEIÇÕES JÁ MAPEADAS (preservadas do original):
 *   407 — `enderEmit.cMun` precisa ser coerente com `ide.cUF`
 *   578 — `tpEmit = 1` exige `infContratante`
 *   740/745 — veículo próprio NUNCA envia `prop`/`tpTransp`
 *   638/698/699 — datas/hora fora da janela aceita pela SEFAZ
 */

const UF_CODE: Record<string, number> = {
  AC: 12, AL: 27, AP: 16, AM: 13, BA: 29, CE: 23, DF: 53, ES: 32, GO: 52,
  MA: 21, MT: 51, MS: 50, MG: 31, PA: 15, PB: 25, PR: 41, PE: 26, PI: 22,
  RJ: 33, RN: 24, RS: 43, RO: 11, RR: 14, SC: 42, SP: 35, SE: 28, TO: 17,
};

// Fuso por UF: o MDF-e é rejeitado por data fora da janela (638/698/699), e MS é -04:00.
// Manter a tabela do original — Campo Grande não é Brasília.
const UF_OFFSET: Record<string, number> = { AC: -300, AM: -240, MS: -240, MT: -240, RO: -240, RR: -240 };
const ufOffset = (uf: string) => UF_OFFSET[uf] ?? -180;

/**
 * Data-hora de emissão no fuso da UF do emitente, com 2 minutos de recuo.
 * O recuo é deliberado: relógio do servidor adiantado em relação ao da SEFAZ derruba a emissão
 * por "data de emissão futura". Dois minutos cobrem a deriva normal sem sair da janela.
 */
function dhLocal(uf: string, base?: Date): string {
  const offsetMin = ufOffset(uf);
  const offsetH = Math.floor(Math.abs(offsetMin) / 60);
  const tag = `-${String(offsetH).padStart(2, '0')}:00`;
  const ms = (base ? base.getTime() : Date.now()) + offsetMin * 60_000 - 120_000;
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}${tag}`;
}

const dig = (v: unknown) => String(v ?? '').replace(/\D/g, '');
const placaLimpa = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export interface MdfeEmitente {
  razao_social: string; nome_fantasia?: string | null; cnpj: string; inscricao_estadual?: string | null;
  endereco?: string | null; numero?: string | null; bairro?: string | null;
  cidade_nome?: string | null; cidade_ibge?: string | null; cep?: string | null; uf?: string | null;
  telefone?: string | null;
}
export interface MdfeCondutorRow { nome: string; cpf?: string | null }
export interface MdfeDocumentoRow {
  tipo: 'NFE' | 'CTE'; chave: string;
  valor?: number | string | null; peso?: number | string | null;
  municipio_descarga_ibge?: string | null; municipio_descarga_nome?: string | null;
}
export interface MdfeVeiculo {
  placa: string; uf?: string | null; tara?: number | null; renavam?: string | null;
  tipo_rodado?: number | null; tipo_carroceria?: number | null;
  // Proprietário — preenchido SÓ quando o veículo não é do emitente (ver `prop` abaixo).
  proprietario_nome?: string | null; proprietario_doc?: string | null;
  proprietario_ie?: string | null; proprietario_rntrc?: string | null;
  proprietario_tipo?: string | null; proprietario_uf?: string | null;
}

/**
 * `tpProp` do grupo `prop` — quem é o dono do veículo de terceiro:
 *   0 = TAC Agregado · 1 = TAC Independente · 2 = Outros
 * O cadastro guarda texto ("TAC-Agregado"), porque foi preenchido por humano. O default é 2
 * ("Outros"): na dúvida, a classificação menos específica é a que não afirma o que não se sabe.
 */
function tpProp(tipo?: string | null): number {
  const t = String(tipo || '').toUpperCase();
  if (t.includes('AGREGAD')) return 0;
  if (t.includes('INDEPEND')) return 1;
  return 2;
}

/**
 * Tara em QUILOS, como o XML exige.
 *
 * 🔴 A frota da Colorado guarda tara em TONELADA ("17.00"). Mandar 17 como tara de um cavalo
 * mecânico é absurdo e a SEFAZ recusa. Mesma armadilha já encontrada em `veiculos.capacidade`
 * no campo 13 do MIC (06/08/2026), onde o cadastro mistura 40.00 e 32000.00 na mesma coluna.
 * Critério: valor abaixo de 1000 só pode ser tonelada — nenhum veículo rodoviário pesa menos de
 * uma tonelada vazio.
 */
function taraKg(tara?: number | null): number | null {
  const t = Number(tara || 0);
  if (!t) return null;
  return t < 1000 ? Math.round(t * 1000) : Math.round(t);
}
export interface MdfeCabecalho {
  serie: number; numero: number;
  tipo_emitente: 1 | 2;
  uf_inicio: string; uf_fim: string;
  municipio_carga_ibge?: string | null; municipio_carga_nome?: string | null;
  produto_predominante?: string | null;
  valor_carga: number; peso_carga: number; unidade_peso: 1 | 2;
  rntrc?: string | null;
  data_emissao?: Date | null; data_inicio_viagem?: Date | null;
  observacoes?: string | null;
}

export interface MdfeInput {
  cab: MdfeCabecalho;
  emitente: MdfeEmitente;
  veiculo: MdfeVeiculo;
  condutores: MdfeCondutorRow[];
  documentos: MdfeDocumentoRow[];
  ambiente: 'homologacao' | 'producao';
}

export function buildMdfePayload(input: MdfeInput): Record<string, unknown> {
  const { cab, emitente, veiculo, condutores, documentos, ambiente } = input;
  const uf = (emitente.uf || 'MS').toUpperCase();
  const cnpj = dig(emitente.cnpj);
  const dhEmi = dhLocal(uf, cab.data_emissao || undefined);

  // `cMDF` é o código numérico aleatório da chave — 8 dígitos. Aleatório de propósito:
  // é o que impede colisão de chave quando série+número se repetem entre ambientes.
  const cMDF = String(Math.floor(10_000_000 + Math.random() * 89_999_999));

  const ide: Record<string, unknown> = {
    cUF: UF_CODE[uf] ?? 50,
    tpAmb: ambiente === 'producao' ? 1 : 2,
    tpEmit: cab.tipo_emitente,
    mod: 58,
    serie: cab.serie,
    nMDF: cab.numero,
    cMDF,
    modal: 1,          // rodoviário — único modal deste módulo
    dhEmi,
    tpEmis: 1,         // normal (sem contingência)
    procEmi: '0',
    verProc: 'AduanExp 1.0',
    UFIni: cab.uf_inicio.toUpperCase(),
    UFFim: cab.uf_fim.toUpperCase(),
    dhIniViagem: cab.data_inicio_viagem ? dhLocal(uf, cab.data_inicio_viagem) : dhEmi,
    infMunCarrega: [{
      cMunCarrega: cab.municipio_carga_ibge || '9999999',
      xMunCarrega: cab.municipio_carga_nome || 'NAO INFORMADO',
    }],
  };

  // Rejeição 407: o município do emitente tem de pertencer à UF de `ide.cUF`. Por isso o IBGE
  // vem do cadastro (public.cidades) e não é digitado à mão em nenhum ponto da tela.
  const emit = {
    CNPJ: cnpj,
    IE: dig(emitente.inscricao_estadual) || 'ISENTO',
    xNome: emitente.razao_social,
    ...(emitente.nome_fantasia ? { xFant: emitente.nome_fantasia } : {}),
    enderEmit: {
      xLgr: emitente.endereco || 'NAO INFORMADO',
      nro: emitente.numero || 'S/N',
      xBairro: emitente.bairro || 'NAO INFORMADO',
      cMun: emitente.cidade_ibge || '9999999',
      xMun: emitente.cidade_nome || 'NAO INFORMADO',
      CEP: dig(emitente.cep),
      UF: uf,
      ...(emitente.telefone ? { fone: dig(emitente.telefone).slice(0, 14) } : {}),
    },
  };

  // ── Veículo de tração ────────────────────────────────────────────────────────────────────
  // Rejeições 740/745 são as duas metades da MESMA regra:
  //   · veículo PRÓPRIO do emitente  → NUNCA enviar `prop`
  //   · veículo de TERCEIRO          → OBRIGATÓRIO enviar `prop`
  // O original só tratava a primeira metade, porque no MeuDFe a frota é própria. Aqui a maioria
  // dos veículos é de terceiro (dono, 07/08/2026: "a frota é pequena, quase sempre transportadora
  // contratada"), e os 16 veículos da Colorado estão todos com proprietário externo.
  //
  // ⚠️ O discriminador é o DOCUMENTO, não o flag `veiculos.proprio`. Motivo concreto: a placa
  // BWY8015 está com `proprio = false` e proprietário `01.524.628/0001-59` — que é o CNPJ da
  // própria exportadora. Confiar no flag mandaria `prop` num veículo próprio → rejeição 740.
  // Comparar documento com documento acerta nos dois casos e não depende de alguém manter o
  // checkbox coerente.
  const docProp = dig(veiculo.proprietario_doc);
  const ehTerceiro = !!docProp && docProp !== cnpj;

  const veicTracao: Record<string, unknown> = {
    placa: placaLimpa(veiculo.placa),
    tara: taraKg(veiculo.tara) ?? 1000,
    tpRod: String(veiculo.tipo_rodado ?? 1).padStart(2, '0'),
    tpCar: String(veiculo.tipo_carroceria ?? 1).padStart(2, '0'),
    ...(veiculo.renavam ? { RENAVAM: dig(veiculo.renavam) } : {}),
    ...(veiculo.uf ? { UF: String(veiculo.uf).toUpperCase() } : {}),
    ...(ehTerceiro ? {
      prop: {
        // 14 dígitos = CNPJ · 11 = CPF. Documento estrangeiro não cabe aqui e é barrado no
        // validador antes de chegar neste ponto.
        ...(docProp.length === 14 ? { CNPJ: docProp } : { CPF: docProp }),
        ...(veiculo.proprietario_rntrc ? { RNTRC: dig(veiculo.proprietario_rntrc) } : {}),
        xNome: veiculo.proprietario_nome || 'NAO INFORMADO',
        ...(veiculo.proprietario_ie ? { IE: dig(veiculo.proprietario_ie) } : {}),
        ...(veiculo.proprietario_uf ? { UF: String(veiculo.proprietario_uf).toUpperCase() } : {}),
        tpProp: tpProp(veiculo.proprietario_tipo),
      },
    } : {}),
    condutor: condutores
      .filter((c) => String(c.nome || '').trim())
      .map((c) => ({ xNome: c.nome, CPF: dig(c.cpf) })),
  };

  const rodo: Record<string, unknown> = { veicTracao };
  // RNTRC é o registro da ANTT do transportador. Obrigatório quando o emitente é PRESTADOR de
  // serviço (tpEmit=1); em carga própria (tpEmit=2) só vai se existir.
  const rntrc = dig(cab.rntrc);
  if (cab.tipo_emitente === 1) {
    // Rejeição 578: prestador de serviço exige o grupo do contratante. Sem contratante externo
    // cadastrado, o fallback é o próprio emitente — mesma escolha do original.
    rodo.infANTT = {
      ...(rntrc ? { RNTRC: rntrc } : {}),
      infContratante: [{ CNPJ: cnpj }],
    };
  } else if (rntrc) {
    rodo.infANTT = { RNTRC: rntrc };
  }

  // Documentos por município de descarga. O XML agrupa por município (infMunDescarga), e cada
  // grupo lista as chaves — não é uma lista plana.
  const porMunicipio = new Map<string, { ibge: string; nome: string; docs: MdfeDocumentoRow[] }>();
  for (const d of documentos) {
    const ibge = d.municipio_descarga_ibge || cab.municipio_carga_ibge || '9999999';
    const nome = d.municipio_descarga_nome || cab.municipio_carga_nome || 'NAO INFORMADO';
    if (!porMunicipio.has(ibge)) porMunicipio.set(ibge, { ibge, nome, docs: [] });
    porMunicipio.get(ibge)!.docs.push(d);
  }
  const infDoc = {
    infMunDescarga: [...porMunicipio.values()].map((m) => ({
      cMunDescarga: m.ibge,
      xMunDescarga: m.nome,
      ...(m.docs.some((d) => d.tipo === 'NFE')
        ? { infNFe: m.docs.filter((d) => d.tipo === 'NFE').map((d) => ({ chNFe: dig(d.chave) })) }
        : {}),
      ...(m.docs.some((d) => d.tipo === 'CTE')
        ? { infCTe: m.docs.filter((d) => d.tipo === 'CTE').map((d) => ({ chCTe: dig(d.chave) })) }
        : {}),
    })),
  };

  const tot = {
    qCTe: documentos.filter((d) => d.tipo === 'CTE').length || undefined,
    qNFe: documentos.filter((d) => d.tipo === 'NFE').length || undefined,
    vCarga: Number(cab.valor_carga || 0),
    cUnid: String(cab.unidade_peso ?? 1).padStart(2, '0'),   // 01=KG · 02=TON
    qCarga: Number(cab.peso_carga || 0),
  };

  // Responsável técnico — obrigatório no DTO da ACBr, mesmo padrão já usado na NF-e 7501.
  const infRespTec = {
    CNPJ: dig(process.env.RESP_TEC_CNPJ || '17504829000124'),
    xContato: (process.env.RESP_TEC_CONTATO || 'HAMILTON LUIZ R SILVA').slice(0, 60),
    email: (process.env.RESP_TEC_EMAIL || 'contato@softham.com.br').slice(0, 60),
    fone: dig(process.env.RESP_TEC_FONE || '67996078885').slice(0, 14),
  };

  // Rejeições 698/699: `tpEmit = 1` (prestador de serviço) + modal rodoviário exige o grupo de
  // SEGURO da carga, com averbação. Enquanto a tela não coleta apólice real, vai o mesmo
  // fallback do MeuDFe — e SÓ quando a regra exige, nunca em carga própria.
  const seg = cab.tipo_emitente === 1 ? [{
    infResp: { respSeg: 1, CNPJ: cnpj },
    infSeg: { xSeg: 'BRADESCO AUTO/RE SEGUROS', CNPJ: '92682038000100' },
    nApol: '0000000000',
    nAver: ['0000000000'],
  }] : undefined;

  // 🔴 O ENVELOPE. A primeira transmissão devolveu:
  //   [ACBr 400] InvalidJsonProperty: Property "ide" does not refer to a known property in type
  //   "Mdfe.DTO.TMdfePedidoEmissao"
  // O DTO REST da ACBr NÃO aceita o XML cru na raiz — ele quer `{ ambiente, infMDFe: { versao, … } }`.
  // Mesma classe do erro do RNTRC na NF-e (06/08): o corpo REST é parecido com o XML, não igual.
  // Formato confirmado contra o MeuDFe, que emite MDF-e autorizado em SEFAZ-MS desde 30/05/2026.
  return {
    ambiente,
    infMDFe: {
      versao: '3.00',
      ide,
      emit,
      infModal: { versaoModal: '3.00', rodo },
      infDoc,
      ...(seg ? { seg } : {}),
      tot,
      ...(cab.observacoes ? { infAdic: { infCpl: String(cab.observacoes).slice(0, 5000) } } : {}),
      infRespTec,
    },
  };
}
