/**
 * Builder do payload MDF-e 3.00 (modelo 58), modal RODOVIÁRIO.
 *
 * ORIGEM: portado de `MeuDFe/backend/src/lib/mdfe-payload.ts` (MDF-e autorizado em SEFAZ-MS desde 30/05/2026)
 * e da skill `mdfe-routines`. A entrada é o registro relacional (`mdfe` + filhas) e o `config_emitente`.
 *
 * 🔴 27/11/2026 — REGRA DO DONO: "não vamos fazer gambiarras, estamos lidando com documentos fiscais
 * importantes". Este builder NÃO INVENTA DADO. Antes ele mandava seguro fictício (Bradesco, apólice
 * 0000000000), o próprio emitente como contratante, tara de 1.000 kg, "Truck/Aberta", "NAO INFORMADO",
 * IE "ISENTO", o município de carga como descarga e nenhum reboque. Agora:
 *   · tudo o que vai no XML vem do cadastro ou do que o operador informou no manifesto;
 *   · o que faltar é barrado ANTES pelo `mdfe.validator.ts` (mensagem em português, dizendo onde preencher);
 *   · se mesmo assim faltar algo aqui, o builder LANÇA (`MdfePayloadError`) — nunca preenche sozinho.
 * A única dedução permitida é TRADUÇÃO determinística do cadastro para o código oficial (ex.: "CAMINHAO
 * TRATOR" → tpRod 03; cavalo mecânico → tpCar 00 "não aplicável"), sem palpite.
 *
 * REJEIÇÕES MAPEADAS: 407 (cMun × cUF), 578 (tpEmit=1 exige contratante), 638 (prestador só CT-e),
 * 698/699 (seguro completo p/ tpEmit=1), 740/745 (prop só p/ veículo de terceiro).
 */

const UF_CODE: Record<string, number> = {
  AC: 12, AL: 27, AP: 16, AM: 13, BA: 29, CE: 23, DF: 53, ES: 32, GO: 52,
  MA: 21, MT: 51, MS: 50, MG: 31, PA: 15, PB: 25, PR: 41, PE: 26, PI: 22,
  RJ: 33, RN: 24, RS: 43, RO: 11, RR: 14, SC: 42, SP: 35, SE: 28, TO: 17,
};

// Fuso por UF: o MDF-e é rejeitado por data fora da janela, e MS é -04:00.
const UF_OFFSET: Record<string, number> = { AC: -300, AM: -240, MS: -240, MT: -240, RO: -240, RR: -240 };
const ufOffset = (uf: string) => UF_OFFSET[uf] ?? -180;

/** Data-hora no fuso da UF do emitente, com 2 minutos de recuo (relógio adiantado = "emissão futura"). */
function dhLocal(uf: string, base?: Date): string {
  const offsetMin = ufOffset(uf);
  const offsetH = Math.floor(Math.abs(offsetMin) / 60);
  const tag = `-${String(offsetH).padStart(2, '0')}:00`;
  const ms = (base ? base.getTime() : Date.now()) + offsetMin * 60_000 - 120_000;
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}${tag}`;
}

/**
 * dhIniViagem a partir do DIA informado (coluna date; o pg entrega meia-noite UTC desse dia). Nunca anterior a dhEmi:
 * dia de hoje (ou passado) = agora; dia futuro = início desse dia no fuso da UF. (Bug 15/12/2026: tratar o dia como
 * instante jogava o horário para a véspera.)
 */
function dhIniViagem(uf: string, dia: Date): string {
  const hoje = dhLocal(uf).slice(0, 10);
  const alvo = dia.toISOString().slice(0, 10);
  if (alvo <= hoje) return dhLocal(uf);
  const tz = dhLocal(uf).slice(-6);
  return alvo + 'T00:00:00' + tz;
}

const dig = (v: unknown) => String(v ?? '').replace(/\D/g, '');
const placaLimpa = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const docGrupo = (doc: string) => (doc.length === 14 ? { CNPJ: doc } : { CPF: doc });

/**
 * CIOT como a SEFAZ quer: 12 dígitos (mesma trava do MeuDFe, pedido do dono 27/11/2026). A Instituição de
 * Pagamento entrega "520.049.774.343/6918" — máscara + barra + 4 dígitos de VERIFICAÇÃO, que não vão no
 * MDF-e. Corta na barra e tira a máscara. Caso real no MeuDFe (24/11/2026): com máscara, ACBr 400 "^[0-9]{12}$".
 */
export function normalizarCiot(v: unknown): string {
  return dig(String(v ?? '').split('/')[0]);
}

export class MdfePayloadError extends Error {}
/** "SC, pr" -> ["SC","PR"] (só o que foi gravado; não deduz nada). */
export const ufsPercurso = (v?: string | null): string[] => String(v ?? "").split(/[,;\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
const falta = (o: string): never => { throw new MdfePayloadError(`MDF-e sem ${o} — o validador deveria ter barrado. Nada foi transmitido.`); };

// ── Tradução do cadastro para os códigos oficiais (sem palpite) ──────────────────────────────

/** tpRod: 01 Truck · 02 Toco · 03 Cavalo mecânico · 04 VAN · 05 Utilitário · 06 Outros.
 *  Aceita o código (1..6) ou o texto do cadastro (a Aquidaban guarda "CAMINHAO TRATOR"). null = não reconhecido. */
export function codigoRodado(raw: unknown): string | null {
  const s = String(raw ?? '').trim().toUpperCase();
  if (!s) return null;
  if (/^0?[1-6]$/.test(s)) return s.padStart(2, '0');
  if (/CAVALO|TRATOR/.test(s)) return '03';
  if (/TRUCK/.test(s)) return '01';
  if (/TOCO/.test(s)) return '02';
  if (/\bVAN\b/.test(s)) return '04';
  if (/UTILIT/.test(s)) return '05';
  if (/^OUTROS?\b/.test(s)) return '06';   // cartão "Outros" do cadastro de veículo (27/11)
  return null;
}

/** tpCar: 00 Não aplicável · 01 Aberta · 02 Fechada/Baú · 03 Granelera · 04 Porta-contêiner · 05 Sider.
 *  Cavalo mecânico (tpRod 03) sem carroceria cadastrada = 00 — é o fato (cavalo não tem carroceria), não palpite. */
export function codigoCarroceria(raw: unknown, tpRod?: string | null): string | null {
  const s = String(raw ?? '').trim().toUpperCase();
  // "0" SOZINHO = ninguém escolheu (combo do Delphi grava a posição; 91 veículos da Cosmos estão assim — achado do DBA
  // 27/11). Antes virava 00 "não aplicável" e ia assim num REBOQUE. Agora é vazio: cavalo → 00 (fato), resto → pendência.
  if (!s || s === '0') return tpRod === '03' ? '00' : null;
  if (/^0?[0-5]$/.test(s)) return s.padStart(2, '0');
  if (/N[AÃ]O\s*(SE\s*)?APLIC/.test(s)) return '00';
  if (/ABERT/.test(s)) return '01';
  if (/FECHAD|BA[UÚ]/.test(s)) return '02';
  if (/GRANEL/.test(s)) return '03';
  if (/CONT[AEÊ]I?NER/.test(s)) return '04';
  if (/SIDER/.test(s)) return '05';
  return null;
}

/** `tpProp`: 0 TAC Agregado · 1 TAC Independente · 2 Outros (empresa ETC, cooperativa CTC…).
 *  Revisão 27/11: só traduz o que o cadastro AFIRMA. "TAC" sem dizer se é agregado ou independente, ou vazio,
 *  devolve null (o validador barra) — mandar 2 seria contradizer o cadastro. */
export function tpProp(tipo?: string | null): number | null {
  const t = String(tipo || '').toUpperCase();
  if (t.includes('AGREGAD')) return 0;
  if (t.includes('INDEPEND')) return 1;
  if (/\bETC\b|\bCTC\b|OUTRO|EMPRESA|COOPERATIV/.test(t)) return 2;
  return null;
}

// ── Tipos de entrada ─────────────────────────────────────────────────────────────────────────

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
/** Veículo (tração ou reboque) como está no cadastro. Tara/capacidade nas colunas com a UNIDADE no nome. */
export interface MdfeVeiculo {
  placa: string; uf?: string | null; renavam?: string | null;
  tara_kg?: number | null; capacidade_kg?: number | null;
  tipo_rodado?: string | number | null; tipo_carroceria?: string | number | null;
  proprietario_nome?: string | null; proprietario_doc?: string | null;
  proprietario_ie?: string | null; proprietario_rntrc?: string | null;
  proprietario_tipo?: string | null; proprietario_uf?: string | null;
}
export interface MdfeSeguro {
  /** 1 = emitente do MDF-e · 2 = contratante do serviço de transporte. */
  resp: 1 | 2; resp_doc?: string | null;
  seguradora_nome?: string | null; seguradora_cnpj?: string | null;
  apolice?: string | null; averbacoes?: string[] | null;
}
export interface MdfeCabecalho {
  serie: number; numero: number;
  tipo_emitente: 1 | 2;
  uf_inicio: string; uf_fim: string;
  /** UFs INTERMEDIÁRIAS do percurso, em ordem ("SC,PR"). Só o que o operador confirmou; vazio = UFs vizinhas. */
  ufs_percurso?: string | null;
  municipio_carga_ibge?: string | null; municipio_carga_nome?: string | null;
  /** Município de descarregamento do manifesto (docs sem o próprio herdam este). */
  municipio_descarga_ibge?: string | null; municipio_descarga_nome?: string | null;
  /** UF de cada município (coerência com UFIni/UFFim — revisão 27/11). */
  municipio_carga_uf?: string | null; municipio_descarga_uf?: string | null;
  produto_predominante?: string | null;
  /** prodPred: tpCarga oficial 01..12 (Res. ANTT 5.849/2019), NCM opcional, CEPs da lotação (1 documento). */
  tipo_carga?: string | null; ncm_predominante?: string | null; cep_carrega?: string | null; cep_descarrega?: string | null;
  /** `peso_carga` é SEMPRE em kg (soma dos documentos); `unidade_peso` só diz em que unidade declarar. */
  valor_carga: number; peso_carga: number; unidade_peso: 1 | 2;
  rntrc?: string | null;
  data_emissao?: Date | null; data_inicio_viagem?: Date | null;
  observacoes?: string | null;
  seguro?: MdfeSeguro | null;
  contratante?: { nome?: string | null; doc?: string | null } | null;
  ciot?: { numero?: string | null; doc?: string | null } | null;
  /** infANTT/infPag (NT 2025.001, rej. 302): pagamento do frete; obrigatório na carga lotação (1 documento). */
  pagamento?: MdfePagamento | null;
}

/** Pagamento do contrato de transporte. Frete vai como componente tpComp=04. Banco: UM de PIX, CNPJ da IPEF ou banco+agência. */
export interface MdfePagamento {
  doc?: string | null; nome?: string | null;
  valor_contrato?: number | string | null; valor_frete?: number | string | null;
  ind?: 0 | 1 | null;               // indPag: 0 à vista · 1 a prazo
  banco?: string | null; agencia?: string | null; cnpj_ipef?: string | null; pix?: string | null;
}

export interface MdfeInput {
  cab: MdfeCabecalho;
  emitente: MdfeEmitente;
  veiculo: MdfeVeiculo;
  reboques: MdfeVeiculo[];
  condutores: MdfeCondutorRow[];
  documentos: MdfeDocumentoRow[];
  ambiente: 'homologacao' | 'producao';
}

/** Município de descarga efetivo de cada documento: o do documento, senão o do manifesto. Nunca o de carga. */
export function descargaDo(d: MdfeDocumentoRow, cab: MdfeCabecalho): { ibge: string | null; nome: string | null } {
  return {
    ibge: d.municipio_descarga_ibge || cab.municipio_descarga_ibge || null,
    nome: d.municipio_descarga_nome || cab.municipio_descarga_nome || null,
  };
}

/** Grupo `prop` — só para veículo de TERCEIRO (documento ≠ CNPJ do emitente; regras 740/745). */
function grupoProp(v: MdfeVeiculo, cnpjEmit: string): Record<string, unknown> | null {
  const doc = dig(v.proprietario_doc);
  if (!doc || doc === cnpjEmit) return null;
  return {
    ...docGrupo(doc),
    RNTRC: dig(v.proprietario_rntrc) || falta(`RNTRC do proprietário do veículo ${v.placa}`),
    xNome: String(v.proprietario_nome || '').trim() || falta(`nome do proprietário do veículo ${v.placa}`),
    // Schema 3.00: IE e UF são um grupo — só vão JUNTOS (UF sem IE = "Element 'UF' is unexpected", 1ª emissão real, 07/12/2026).
    ...(v.proprietario_ie && v.proprietario_uf
      ? { IE: /isent/i.test(String(v.proprietario_ie)) ? 'ISENTO' : dig(v.proprietario_ie), UF: String(v.proprietario_uf).toUpperCase() } : {}),
    tpProp: tpProp(v.proprietario_tipo) ?? falta(`tipo do proprietário do veículo ${v.placa} (TAC agregado, TAC independente ou outros)`),
  };
}

const kgInteiro = (v: unknown, o: string) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : falta(o);
};

export function buildMdfePayload(input: MdfeInput): Record<string, unknown> {
  const { cab, emitente, veiculo, reboques, condutores, documentos, ambiente } = input;
  const uf = String(emitente.uf || '').toUpperCase() || falta('UF do emitente');
  const cnpj = dig(emitente.cnpj);
  const dhEmi = dhLocal(uf);
  const cMDF = String(Math.floor(10_000_000 + Math.random() * 89_999_999));   // aleatório de propósito (chave)

  const ide: Record<string, unknown> = {
    cUF: UF_CODE[uf] ?? falta(`código da UF ${uf}`),
    tpAmb: ambiente === 'producao' ? 1 : 2,
    tpEmit: cab.tipo_emitente,
    // tpTransp: só quando o veículo de tração tem proprietário ≠ emitente (grupo prop). CNPJ → 1 ETC (rejeição 744,
    // 1ª emissão real 07/12/2026); CPF → 2 TAC. ponytail: CTC (3, cooperativa) não existe no cadastro ainda.
    ...(dig(veiculo.proprietario_doc) && dig(veiculo.proprietario_doc) !== cnpj
      ? { tpTransp: dig(veiculo.proprietario_doc).length === 11 ? 2 : 1 } : {}),
    mod: 58,
    serie: cab.serie,
    nMDF: cab.numero,
    cMDF,
    modal: 1,
    dhEmi,
    tpEmis: 1,
    procEmi: '0',
    verProc: 'AduanExp 1.0',
    UFIni: cab.uf_inicio.toUpperCase(),
    UFFim: cab.uf_fim.toUpperCase(),
    // Revisão 27/11: previsão de início da viagem só se o operador informou — não se presume = emissão.
    ...(cab.data_inicio_viagem ? { dhIniViagem: dhIniViagem(uf, cab.data_inicio_viagem) } : {}),
    // infPercurso (rejeição 663): só as UFs que o operador gravou no manifesto — nada é deduzido aqui.
    ...(ufsPercurso(cab.ufs_percurso).length ? { infPercurso: ufsPercurso(cab.ufs_percurso).map((UFPer) => ({ UFPer })) } : {}),
    infMunCarrega: [{
      cMunCarrega: cab.municipio_carga_ibge || falta('município de carregamento'),
      xMunCarrega: cab.municipio_carga_nome || falta('nome do município de carregamento'),
    }],
  };

  const emit = {
    CNPJ: cnpj,
    IE: dig(emitente.inscricao_estadual) || falta('inscrição estadual do emitente'),
    xNome: emitente.razao_social,
    ...(emitente.nome_fantasia ? { xFant: emitente.nome_fantasia } : {}),
    enderEmit: {
      xLgr: emitente.endereco || falta('logradouro do emitente'),
      // "S/N" é a convenção oficial para endereço SEM número — não é dado inventado.
      nro: emitente.numero || 'S/N',
      xBairro: emitente.bairro || falta('bairro do emitente'),
      cMun: emitente.cidade_ibge || falta('código IBGE do município do emitente'),
      xMun: emitente.cidade_nome || falta('município do emitente'),
      ...(dig(emitente.cep) ? { CEP: dig(emitente.cep) } : {}),
      UF: uf,
      ...(emitente.telefone ? { fone: dig(emitente.telefone).slice(0, 14) } : {}),
    },
  };

  // ── Veículo de tração ──
  const tpRod = codigoRodado(veiculo.tipo_rodado) || falta(`tipo de rodado do veículo ${veiculo.placa}`);
  const propTracao = grupoProp(veiculo, cnpj);
  const veicTracao: Record<string, unknown> = {
    placa: placaLimpa(veiculo.placa),
    ...(veiculo.renavam ? { RENAVAM: dig(veiculo.renavam) } : {}),
    tara: kgInteiro(veiculo.tara_kg, `tara (kg) do veículo ${veiculo.placa}`),
    ...(veiculo.capacidade_kg ? { capKG: Math.round(Number(veiculo.capacidade_kg)) } : {}),
    ...(propTracao ? { prop: propTracao } : {}),
    condutor: condutores
      .filter((c) => String(c.nome || '').trim())
      .map((c) => ({ xNome: c.nome, CPF: dig(c.cpf) })),
    tpRod,
    tpCar: codigoCarroceria(veiculo.tipo_carroceria, tpRod) || falta(`tipo de carroceria do veículo ${veiculo.placa}`),
    ...(veiculo.uf ? { UF: String(veiculo.uf).toUpperCase() } : {}),
  };

  // ── Reboques (até 3) — a carreta é quem leva a carga; manifesto sem ela não descreve o veículo real ──
  const veicReboque = (reboques || []).map((r) => {
    const prop = grupoProp(r, cnpj);
    return {
      placa: placaLimpa(r.placa),
      ...(r.renavam ? { RENAVAM: dig(r.renavam) } : {}),
      tara: kgInteiro(r.tara_kg, `tara (kg) do reboque ${r.placa}`),
      capKG: kgInteiro(r.capacidade_kg, `capacidade (kg) do reboque ${r.placa}`),
      ...(prop ? { prop } : {}),
      tpCar: codigoCarroceria(r.tipo_carroceria) || falta(`tipo de carroceria do reboque ${r.placa}`),
      ...(r.uf ? { UF: String(r.uf).toUpperCase() } : {}),
    };
  });

  // ── infANTT: RNTRC, CIOT, contratante — só o que existe de verdade ──
  const rntrc = dig(cab.rntrc);
  const ciot = normalizarCiot(cab.ciot?.numero);
  const ciotDoc = dig(cab.ciot?.doc);
  const contrDoc = dig(cab.contratante?.doc);
  const infANTT: Record<string, unknown> = {
    ...(rntrc ? { RNTRC: rntrc } : {}),
    ...(ciot ? { infCIOT: [{ CIOT: ciot, ...docGrupo(ciotDoc || falta('CPF/CNPJ do responsável pelo CIOT')) }] } : {}),
    ...(contrDoc ? { infContratante: [{ ...(cab.contratante?.nome ? { xNome: String(cab.contratante.nome).slice(0, 60) } : {}), ...docGrupo(contrDoc) }] } : {}),
  };
  if (cab.tipo_emitente === 1 && !contrDoc) falta('contratante do serviço de transporte (rejeição 578)');

  // ── infPag (NT 2025.001, rejeição 302) e NCM (rejeição 301): obrigatórios na CARGA LOTAÇÃO = rodoviário, 1 só documento
  //    e emitente prestador (tpEmit 1) ou transportador próprio com tpTransp informado. Fora disso o pagamento é opcional. ──
  const lotacao = documentos.length === 1 && (cab.tipo_emitente === 1 || ide.tpTransp != null);
  const pg = cab.pagamento;
  const pgDoc = dig(pg?.doc);
  const money = (v: unknown) => Number(Number(v || 0).toFixed(2));
  if (pgDoc || lotacao) {
    const frete = money(pg?.valor_frete);
    const pix = String(pg?.pix || '').trim(); const ipef = dig(pg?.cnpj_ipef); const banco = dig(pg?.banco); const agencia = String(pg?.agencia || '').replace(/[^0-9A-Za-z-]/g, '');
    const infBanc = pix ? { PIX: pix } : ipef ? { CNPJIPEF: ipef } : (banco && agencia) ? { codBanco: banco, codAgencia: agencia } : undefined;
    infANTT.infPag = [{
      ...(pg?.nome ? { xNome: String(pg.nome).trim().slice(0, 60) } : {}),
      ...docGrupo(pgDoc || falta('CPF/CNPJ de quem paga o frete (infPag, rejeição 302)')),
      Comp: [{ tpComp: '04', vComp: frete > 0 ? frete : falta('valor do frete (infPag, rejeição 302)') }],
      vContrato: money(pg?.valor_contrato) > 0 ? money(pg?.valor_contrato) : falta('valor total do contrato (infPag, rejeição 302)'),
      indPag: pg?.ind === 1 ? 1 : pg?.ind === 0 ? 0 : falta('forma de pagamento: à vista ou a prazo (infPag, rejeição 302)'),
      ...(infBanc ? { infBanc } : {}),
    }];
  }

  const rodo: Record<string, unknown> = {
    ...(Object.keys(infANTT).length ? { infANTT } : {}),
    veicTracao,
    ...(veicReboque.length ? { veicReboque } : {}),
  };

  // ── Documentos por município de DESCARGA (nunca o de carga) ──
  const porMunicipio = new Map<string, { ibge: string; nome: string; docs: MdfeDocumentoRow[] }>();
  for (const d of documentos) {
    const m = descargaDo(d, cab);
    const ibge = m.ibge || falta(`município de descarga do documento ${dig(d.chave).slice(-8)}`);
    const nome = m.nome || falta(`nome do município de descarga do documento ${dig(d.chave).slice(-8)}`);
    if (!porMunicipio.has(ibge)) porMunicipio.set(ibge, { ibge, nome, docs: [] });
    porMunicipio.get(ibge)!.docs.push(d);
  }
  const infDoc = {
    infMunDescarga: [...porMunicipio.values()].map((m) => ({
      cMunDescarga: m.ibge,
      xMunDescarga: m.nome,
      ...(m.docs.some((d) => d.tipo === 'NFE') ? { infNFe: m.docs.filter((d) => d.tipo === 'NFE').map((d) => ({ chNFe: dig(d.chave) })) } : {}),
      ...(m.docs.some((d) => d.tipo === 'CTE') ? { infCTe: m.docs.filter((d) => d.tipo === 'CTE').map((d) => ({ chCTe: dig(d.chave) })) } : {}),
    })),
  };

  // ── Seguro da carga — REAL ou nenhum (obrigatório e completo p/ tpEmit=1: regras 698/699) ──
  const s = cab.seguro;
  const averb = (s?.averbacoes || []).map((a) => String(a || '').trim()).filter(Boolean);
  const seg = s ? [{
    infResp: { respSeg: s.resp, ...(s.resp === 2 ? docGrupo(dig(s.resp_doc) || falta('CPF/CNPJ do responsável pelo seguro')) : {}) },
    ...(s.seguradora_nome || s.seguradora_cnpj ? {
      infSeg: {
        // Sem cortar: nome acima de 30 caracteres é barrado no validador (o operador abrevia, não o sistema).
        xSeg: String(s.seguradora_nome || '').trim() || falta('nome da seguradora'),
        CNPJ: dig(s.seguradora_cnpj) || falta('CNPJ da seguradora'),
      },
    } : {}),
    ...(s.apolice ? { nApol: String(s.apolice).trim() } : {}),
    ...(averb.length ? { nAver: averb } : {}),
  }] : undefined;
  if (cab.tipo_emitente === 1 && !seg) falta('seguro da carga (rejeição 698)');

  // Peso chega em kg; se o operador escolheu declarar em TON, converte (antes declarava o número em kg como t).
  const pesoKg = Number(cab.peso_carga || 0);
  const tot = {
    qCTe: documentos.filter((d) => d.tipo === 'CTE').length || undefined,
    qNFe: documentos.filter((d) => d.tipo === 'NFE').length || undefined,
    vCarga: Number(cab.valor_carga || 0),
    cUnid: String(cab.unidade_peso ?? 1).padStart(2, '0'),   // 01=KG · 02=TON
    qCarga: Number(cab.unidade_peso) === 2 ? Number((pesoKg / 1000).toFixed(4)) : pesoKg,
  };

  // Produto predominante (prodPred) — revisão 27/11: era exigido na tela e DESCARTADO. tpCarga é escolha do
  // operador (nada fixo); NCM só se informado; infLotacao só com 1 documento (carga lotação), com os CEPs reais.
  const cepC = dig(cab.cep_carrega); const cepD = dig(cab.cep_descarrega);
  const prodPred = {
    tpCarga: String(cab.tipo_carga || '').padStart(2, '0').replace(/^00$/, '') || falta('tipo de carga (prodPred)'),
    xProd: String(cab.produto_predominante || '').trim() || falta('produto predominante'),
    ...(dig(cab.ncm_predominante) ? { NCM: dig(cab.ncm_predominante) } : lotacao ? falta('NCM do produto predominante (carga lotação, rejeição 301)') as never : {}),
    ...(documentos.length === 1 ? {
      infLotacao: {
        infLocalCarrega: { CEP: cepC || falta('CEP do local de carregamento (MDF-e com 1 documento)') },
        infLocalDescarrega: { CEP: cepD || falta('CEP do local de descarregamento (MDF-e com 1 documento)') },
      },
    } : {}),
  };

  // Responsável técnico (NT 2018.005) — a SoftHam, que desenvolve o sistema.
  const infRespTec = {
    CNPJ: dig(process.env.RESP_TEC_CNPJ || '17504829000124'),
    xContato: (process.env.RESP_TEC_CONTATO || 'HAMILTON LUIZ R SILVA').slice(0, 60),
    email: (process.env.RESP_TEC_EMAIL || 'contato@softham.com.br').slice(0, 60),
    fone: dig(process.env.RESP_TEC_FONE || '67996078885').slice(0, 14),
  };

  // O DTO REST da ACBr quer `{ ambiente, infMDFe: { versao, … } }` (não o XML cru na raiz).
  return {
    ambiente,
    infMDFe: {
      versao: '3.00',
      ide,
      emit,
      infModal: { versaoModal: '3.00', rodo },
      infDoc,
      ...(seg ? { seg } : {}),
      prodPred,
      tot,
      ...(cab.observacoes ? { infAdic: { infCpl: String(cab.observacoes).slice(0, 5000) } } : {}),
      infRespTec,
    },
  };
}
