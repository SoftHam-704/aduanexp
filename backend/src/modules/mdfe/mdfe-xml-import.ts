/**
 * Importação de XMLs de MDF-e → cadastros (veículos, reboques, proprietários, motoristas) — 27/11/2026, benchmark
 * SimplesCTe (eles cadastram automaticamente a partir dos XMLs importados). Caso de uso: a empresa que emitia o MDF-e
 * em outro sistema exporta os XMLs de lá e o AduanExp aprende a frota DE VERDADE (tara, capacidade, RNTRC, tpProp
 * como foram transmitidos e AUTORIZADOS pela SEFAZ), sem digitação.
 *
 * Este arquivo é PURO (sem banco): lê o XML e planeja. Regras de honestidade:
 *  - só MDF-e AUTORIZADO (protMDFe cStat 100) e da PRÓPRIA empresa (emit/CNPJ = emitente) — rejeitado ou de outra
 *    empresa não ensina nada confiável;
 *  - NUNCA sobrescreve o que o cadastro já tem: só preenche campo vazio; valor diferente vira DIVERGÊNCIA no relatório;
 *  - entre vários XMLs do mesmo veículo vale o MAIS RECENTE (dhEmi).
 */
import { tag, block, blocks } from '../compras/nfe-xml';

export interface PropXml { doc: string; nome: string; ie: string; uf: string; rntrc: string; tpProp: string }
export interface VeicXml {
  placa: string; uf: string; renavam: string; tara: number | null; capKG: number | null;
  tpRod: string; tpCar: string; prop: PropXml | null; papel: 'tracao' | 'reboque';
}
export interface MdfeXml {
  chave: string; serie: string; numero: string; dhEmi: string; emitCnpj: string;
  tracao: VeicXml | null; reboques: VeicXml[]; condutores: { nome: string; cpf: string }[];
}
export type LeituraXml = { ok: true; mdfe: MdfeXml } | { ok: false; motivo: string };

const dig = (v: string) => String(v || '').replace(/\D/g, '');
export const normPlaca = (v: string) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const numOuNull = (v: string) => (v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

function lerProp(scope: string): PropXml | null {
  const p = block(scope, 'prop');
  if (!p) return null;
  return {
    doc: dig(tag(p, 'CNPJ') || tag(p, 'CPF')), nome: tag(p, 'xNome'), ie: tag(p, 'IE'),
    uf: tag(p, 'UF'), rntrc: dig(tag(p, 'RNTRC')), tpProp: tag(p, 'tpProp'),
  };
}
function lerVeic(scope: string, papel: 'tracao' | 'reboque'): VeicXml {
  // <prop> e <condutor> ficam DENTRO do veículo — tirá-los antes de ler placa/UF evita pegar a UF do proprietário.
  const semFilhos = scope.replace(/<prop(?:\s[^>]*)?>[\s\S]*?<\/prop>/gi, '').replace(/<condutor(?:\s[^>]*)?>[\s\S]*?<\/condutor>/gi, '');
  return {
    placa: normPlaca(tag(semFilhos, 'placa')), uf: tag(semFilhos, 'UF'), renavam: dig(tag(semFilhos, 'RENAVAM')),
    tara: numOuNull(tag(semFilhos, 'tara')), capKG: numOuNull(tag(semFilhos, 'capKG')),
    tpRod: tag(semFilhos, 'tpRod'), tpCar: tag(semFilhos, 'tpCar'), prop: lerProp(scope), papel,
  };
}

/** Lê um XML de MDF-e (procMDFe ou MDFe). `cnpjEmitente` = CNPJ da empresa do tenant (só dígitos). */
export function lerMdfeXml(xml: string, cnpjEmitente: string): LeituraXml {
  const s = String(xml || '');
  const inf = block(s, 'infMDFe');
  if (!inf) return { ok: false, motivo: 'Não é um XML de MDF-e (sem <infMDFe>).' };
  const idAttr = s.match(/<infMDFe[^>]*\bId="MDFe(\d{44})"/i);
  const chave = idAttr ? idAttr[1] : '';
  const ide = block(inf, 'ide');
  if (tag(ide, 'mod') && tag(ide, 'mod') !== '58') return { ok: false, motivo: `Modelo ${tag(ide, 'mod')} — não é MDF-e (58).` };
  const cStat = tag(block(s, 'protMDFe'), 'cStat');
  if (cStat !== '100') return { ok: false, motivo: cStat ? `MDF-e não autorizado (cStat ${cStat}).` : 'Sem protocolo de autorização (<protMDFe>) — só MDF-e autorizado ensina dado confiável.' };
  const emitCnpj = dig(tag(block(inf, 'emit'), 'CNPJ') || tag(block(inf, 'emit'), 'CPF'));
  if (cnpjEmitente && emitCnpj !== dig(cnpjEmitente)) return { ok: false, motivo: `Emitido por outra empresa (CNPJ ${emitCnpj}) — só importamos MDF-e da própria empresa.` };
  const rodo = block(inf, 'rodo');
  const vt = block(rodo, 'veicTracao');
  const tracao = vt ? lerVeic(vt, 'tracao') : null;
  const reboques = blocks(rodo, 'veicReboque').map((r) => lerVeic(r, 'reboque')).filter((r) => r.placa);
  const condutores = blocks(vt, 'condutor').map((c) => ({ nome: tag(c, 'xNome'), cpf: dig(tag(c, 'CPF')) })).filter((c) => c.cpf.length === 11);
  return {
    ok: true,
    mdfe: { chave, serie: tag(ide, 'serie'), numero: tag(ide, 'nMDF'), dhEmi: tag(ide, 'dhEmi'), emitCnpj, tracao: tracao?.placa ? tracao : null, reboques, condutores },
  };
}

// ── Códigos SEFAZ → valores dos CARTÕES do cadastro (os mesmos que codigoRodado/codigoCarroceria traduzem de volta) ──
const RODADO: Record<string, string> = { '01': 'Truck', '02': 'Toco', '03': 'Cavalo mecânico', '04': 'VAN', '05': 'Utilitário', '06': 'Outros' };
const CARROCERIA: Record<string, string> = { '00': 'Não aplicável', '01': 'Aberta', '02': 'Fechada/Baú', '03': 'Granelera', '04': 'Porta-contêiner', '05': 'Sider' };
export const rodadoDoCodigo = (c: string) => RODADO[String(c || '').padStart(2, '0')] || null;
export const carroceriaDoCodigo = (c: string) => CARROCERIA[String(c || '').padStart(2, '0')] || null;
/** tpProp → tipo do proprietário. 2 = "outros" (empresa OU cooperativa — o MDF-e não distingue): grava "Outros",
 *  que o MDF-e traduz de volta para 2, em vez de chutar ETC ou CTC. */
export const tipoPropDoCodigo = (c: string) => ({ '0': 'TAC-Agregado', '1': 'TAC-Independente', '2': 'Outros' } as Record<string, string>)[String(c)] || null;

/** Tipo do veículo NOVO: a tração pela forma (tpRod 03 = cavalo; demais = caminhão com carroceria própria); o reboque
 *  pelo que o puxa — cavalo mecânico puxa SEMI-reboque (apoia na quinta roda); caminhão puxa REBOQUE (tem eixo dianteiro). */
export function tipoVeiculo(v: VeicXml, tpRodTracao: string): string {
  if (v.papel === 'tracao') return String(v.tpRod).padStart(2, '0') === '03' ? 'Cavalo' : 'Truck';
  return String(tpRodTracao).padStart(2, '0') === '03' ? 'Semi-reboque' : 'Reboque';
}

/** Campos do cadastro de veículo que um XML sabe preencher (nome da coluna → valor). */
export function camposDoVeiculo(v: VeicXml, tpRodTracao: string): Record<string, any> {
  const c: Record<string, any> = {
    tipo: tipoVeiculo(v, tpRodTracao), uf: v.uf || null, renavam: v.renavam || null,
    tara_kg: v.tara && v.tara > 0 ? v.tara : null, capacidade_kg: v.capKG && v.capKG > 0 ? v.capKG : null,
    tipo_rodado: v.papel === 'tracao' ? rodadoDoCodigo(v.tpRod) : null,
    tipo_carroceria: carroceriaDoCodigo(v.tpCar),
    proprio: v.prop ? false : true,   // sem <prop> = veículo do próprio emitente (regra 740/745 do MDF-e)
  };
  if (v.prop) {
    Object.assign(c, {
      proprietario_cpf_cnpj: v.prop.doc || null, proprietario_nome: v.prop.nome || null, proprietario_ie: v.prop.ie || null,
      proprietario_uf: v.prop.uf || null, proprietario_rntrc: v.prop.rntrc || null, proprietario_tipo: tipoPropDoCodigo(v.prop.tpProp),
    });
  }
  return c;
}

/** Faixas que o BANCO impõe (CHECK em veiculos — achado do DBA 27/11): valor fora delas derrubaria a transação inteira
 *  da importação. Sai dos campos e vira AVISO no relatório (o dado é do XML, mas o cadastro não o aceita). */
export function separarForaDaFaixa(campos: Record<string, any>): string[] {
  const avisos: string[] = [];
  if (campos.tara_kg != null && !(campos.tara_kg >= 500 && campos.tara_kg <= 60000)) {
    avisos.push(`tara ${campos.tara_kg} kg fora da faixa aceita (500 a 60.000 kg) — não gravada`); delete campos.tara_kg;
  }
  if (campos.capacidade_kg != null && !(campos.capacidade_kg >= 500)) {
    avisos.push(`capacidade ${campos.capacidade_kg} kg abaixo de 500 kg — não gravada`); delete campos.capacidade_kg;
  }
  return avisos;
}

/** Campos de combo que o legado Delphi gravava como "0" quando ninguém escolhia (Cosmos: 91 carrocerias, 83 rodados,
 *  210 tipos de proprietário) — "0" ali NÃO é escolha, conta como vazio e pode ser preenchido pelo XML. */
const ZERO_E_VAZIO = new Set(['tipo_carroceria', 'tipo_rodado', 'proprietario_tipo']);

/** Compara o que o XML sabe com o cadastro: o que PREENCHER (vazio no cadastro) e o que DIVERGE (não mexe).
 *  `docEmitente`: XML sem <prop> diz "veículo do emitente"; se o cadastro aponta OUTRO dono, é divergência. */
export function compararCampos(xml: Record<string, any>, cadastro: Record<string, any> | null, docEmitente = '') {
  const preencher: Record<string, any> = {}; const divergencias: { campo: string; cadastro: any; xml: any }[] = [];
  const vazio = (v: any, k = '') => v == null || String(v).trim() === '' || (ZERO_E_VAZIO.has(k) && String(v).trim() === '0');
  const donoCad = dig(String(cadastro?.proprietario_cpf_cnpj ?? ''));
  if (cadastro && xml.proprio === true && donoCad && donoCad !== dig(docEmitente)) {
    divergencias.push({ campo: 'proprietario_cpf_cnpj', cadastro: cadastro.proprietario_cpf_cnpj, xml: '(veículo do próprio emitente — sem <prop>)' });
  }
  const igual = (a: any, b: any) => {
    const na = Number(a), nb = Number(b);
    if (String(a).trim() !== '' && String(b).trim() !== '' && Number.isFinite(na) && Number.isFinite(nb)) return Math.abs(na - nb) < 0.001;
    return dig(String(a)) && dig(String(a)) === dig(String(b)) ? true : String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
  };
  for (const [k, v] of Object.entries(xml)) {
    if (vazio(v) || k === 'tipo' && cadastro) continue;           // tipo de veículo existente nunca muda pelo XML
    if (k === 'proprio' && cadastro) continue;                    // idem "próprio" (decisão de cadastro)
    if (!cadastro || vazio(cadastro[k], k)) preencher[k] = v;
    else if (!igual(cadastro[k], v)) divergencias.push({ campo: k, cadastro: cadastro[k], xml: v });
  }
  return { preencher, divergencias };
}
