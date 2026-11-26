/**
 * "Situação do MIC no Portal" (plano DU-E, item 3.4 — 26/11/2026).
 *
 * O MIC/DTA que o AduanExp emite é registrado no Portal Único (módulo CCT) pelo transportador. A consulta
 * `GET /cct/api/ext/documento-transporte/mic?documentos={numero},{DD-MM-AAAA}` devolve a situação dele lá
 * (ex.: "Manifestado", "Concluído"), o transportador, o condutor e as placas. Testado em produção em
 * 26/11/2026 com o perfil IMPEXP da Colorado (HTTP 200) — ver docs/due/CCT_PESQUISA_2026-11-26.md.
 *
 * Aqui: consulta SOB DEMANDA (nada é gravado) e compara o que o Portal tem com o nosso MIC — placa do
 * cavalo, placas de reboque/semirreboque, documento do condutor titular e CNPJ do transportador.
 * Divergência não é erro do sistema: é sinal para alguém conferir (o MIC é do transportador no Portal).
 *
 * Credencial: a mesma chave de acesso de PRODUÇÃO da DU-E (MIC não tem ambiente de teste — é sempre real).
 */
import { Request, Response, NextFunction } from 'express';
import { TenantDB } from '../../config/database';
import { carregarChave } from '../due/due-credencial';
import { chamar, SiscomexError, SiscomexCtx } from '../due/siscomex.client';

export type ChamarPortalMic = (path: string, ctx: SiscomexCtx) => Promise<{ status: number; json: any }>;
const chamarReal: ChamarPortalMic = (path, ctx) => chamar('GET', path, undefined, ctx);

const placa = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const docu = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const cnpj = (v: unknown) => String(v ?? '').replace(/\D/g, '');

export interface NossoMic {
  numero: string;
  data: string | null;               // YYYY-MM-DD
  cavalo: string | null;
  substituto?: string | null;        // caminhão substituto (a viagem pode ter saído com ele)
  reboques: string[];                // reboque + semi
  /** Documentos conhecidos do condutor titular: o do MIC + CPF e RG/cédula do cadastro (revisão 26/11, achado 5).
   *  O Portal costuma trazer a cédula (motorista paraguaio), e o MIC guarda o CPF — comparar só um dava falso alarme. */
  condutorDocumentos: string[];
  transportadorCnpj: string | null;
}
export interface Divergencia { campo: string; aqui: string; portal: string }

/** Compara o nosso MIC com o documento de transporte devolvido pelo Portal. Função pura (testável). */
export function compararMic(nosso: NossoMic, doc: any): Divergencia[] {
  const d: Divergencia[] = [];
  const v = doc?.veiculoRodoviario || {};
  const pCavalo = placa(v?.veiculo?.placa);
  const cavalosAqui = [nosso.cavalo, nosso.substituto].map(placa).filter(Boolean);
  if (cavalosAqui.length && pCavalo && !cavalosAqui.includes(pCavalo)) d.push({ campo: 'Placa do cavalo', aqui: cavalosAqui.join(' ou '), portal: pCavalo });
  const rPortal = (Array.isArray(v?.reboques) ? v.reboques : []).map((r: any) => placa(r?.placa)).filter(Boolean).sort();
  const rAqui = nosso.reboques.map(placa).filter(Boolean).sort();
  if ((rAqui.length || rPortal.length) && rAqui.join(',') !== rPortal.join(',')) d.push({ campo: 'Reboque / semirreboque', aqui: rAqui.join(', ') || '—', portal: rPortal.join(', ') || '—' });
  const dPortal = docu(v?.veiculo?.documentoCondutor);
  const docsAqui = [...new Set(nosso.condutorDocumentos.map(docu).filter(Boolean))];
  if (docsAqui.length && dPortal && !docsAqui.includes(dPortal)) d.push({ campo: 'Documento do condutor', aqui: docsAqui.join(' / '), portal: dPortal });
  const tPortal = cnpj(doc?.cpfCnpjTransportador);
  if (nosso.transportadorCnpj && tPortal && cnpj(nosso.transportadorCnpj) !== tPortal) d.push({ campo: 'CNPJ do transportador', aqui: cnpj(nosso.transportadorCnpj), portal: tPortal });
  return d;
}

/** O que NÃO deu para comparar porque falta aqui (ou no Portal) — a tela diz isso em vez de "tudo confere". */
export function naoComparados(nosso: NossoMic, doc: any): string[] {
  const v = doc?.veiculoRodoviario || {};
  const n: string[] = [];
  if (![nosso.cavalo, nosso.substituto].some((x) => placa(x)) || !placa(v?.veiculo?.placa)) n.push('placa do cavalo');
  if (!nosso.condutorDocumentos.some((x) => docu(x)) || !docu(v?.veiculo?.documentoCondutor)) n.push('documento do condutor');
  if (!cnpj(nosso.transportadorCnpj) || !cnpj(doc?.cpfCnpjTransportador)) n.push('CNPJ do transportador');
  return n;
}

/** Caminho da consulta: `documentos` = "NUMERO,DD-MM-AAAA" (formato da spec cct-ext.json; data do exemplo oficial). */
export function caminhoConsultaMic(numero: string, dataIso: string): string {
  const [a, mes, dia] = dataIso.slice(0, 10).split('-');
  return `/cct/api/ext/documento-transporte/mic?documentos=${encodeURIComponent(`${numero.toUpperCase()},${dia}-${mes}-${a}`)}`;
}

export type ResultadoMicPortal =
  | { encontrado: false; mensagens: string[] }
  | { encontrado: true; situacao: string; rut: string | null; dataEmissao: string | null; transportadorCnpj: string | null;
      condutor: string | null; cavalo: string | null; reboques: string[]; divergencias: Divergencia[]; nao_comparados: string[]; mensagens: string[] };

async function carregarNosso(db: TenantDB, id: string): Promise<NossoMic | null> {
  const m = (await db.query(`
    SELECT m.numero, to_char(m.data, 'YYYY-MM-DD') AS data, tr.cnpj AS tr_cnpj
      FROM mic m LEFT JOIN transportadoras tr ON tr.id = m.transportadora_id WHERE m.id = $1`, [id])).rows[0];
  if (!m) return null;
  const vs = (await db.query(`SELECT papel, placa FROM mic_veiculos WHERE mic_id = $1`, [id])).rows;
  const ms = (await db.query(`
    SELECT mm.papel, mm.documento, mo.cpf AS cad_cpf, mo.rg_cedula AS cad_rg
      FROM mic_motoristas mm LEFT JOIN motoristas mo ON mo.id = mm.motorista_id WHERE mm.mic_id = $1`, [id])).rows;
  const tit = ms.find((x: any) => x.papel === 'titular');
  return {
    numero: String(m.numero || '').trim(),
    data: m.data || null,
    cavalo: vs.find((v: any) => v.papel === 'cavalo')?.placa || null,
    substituto: vs.find((v: any) => v.papel === 'substituto')?.placa || null,
    reboques: vs.filter((v: any) => v.papel === 'reboque' || v.papel === 'semi').map((v: any) => v.placa).filter(Boolean),
    condutorDocumentos: tit ? [tit.documento, tit.cad_cpf, tit.cad_rg].filter(Boolean) : [],
    transportadorCnpj: m.tr_cnpj || null,
  };
}

/** Consulta o MIC no Portal e compara. Não grava nada. */
export async function consultarMicNoPortal(db: TenantDB, id: string, chamarPortal: ChamarPortalMic = chamarReal): Promise<ResultadoMicPortal> {
  const nosso = await carregarNosso(db, id);
  if (!nosso) throw Object.assign(new Error('MIC não encontrado.'), { status: 404 });
  if (!/^BR\d{9}$/.test(nosso.numero)) throw Object.assign(new Error(`Número de MIC "${nosso.numero}" fora do formato do Portal (BR + 9 dígitos) — não dá para consultar.`), { status: 422 });
  if (!nosso.data) throw Object.assign(new Error('MIC sem data de emissão — o Portal exige número e data para a consulta.'), { status: 422 });
  const chave = await carregarChave(db, 'producao');
  if (!chave) throw Object.assign(new Error('Sem chave de acesso de PRODUÇÃO do Portal Único (Configurações → DU-E). A consulta do MIC usa a mesma credencial.'), { status: 422 });
  const emit = (await db.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0];
  const cfg = (await db.query(`SELECT role_type FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
  const ctx: SiscomexCtx = { cnpj: cnpj(emit?.cnpj), ambiente: 'producao', chave, roleType: cfg?.role_type || 'IMPEXP' };

  const r = await chamarPortal(caminhoConsultaMic(nosso.numero, nosso.data), ctx);
  return interpretarRespostaMic(nosso, r.json);
}

/** Lê a resposta da consulta (forma real, 26/11/2026) e compara com o nosso MIC. Função pura (testável). */
export function interpretarRespostaMic(nosso: NossoMic, resposta: any): ResultadoMicPortal {
  const json = resposta || {};
  const mensagens = (Array.isArray(json?.mensagens) ? json.mensagens : []).map((m: any) => [m?.codigo, m?.mensagem].filter(Boolean).join(' — ')).filter(Boolean);
  const doc = (Array.isArray(json?.documentosTransporte) ? json.documentosTransporte : []).find((x: any) => String(x?.numeroDocumentoTransporte || '').toUpperCase() === nosso.numero.toUpperCase());
  if (!doc) return { encontrado: false, mensagens };
  const v = doc.veiculoRodoviario || {};
  return {
    encontrado: true,
    situacao: String(doc.situacaoAtual || '—'),
    rut: doc.numeroRUT || null,
    dataEmissao: doc.dataEmissao || null,
    transportadorCnpj: cnpj(doc.cpfCnpjTransportador) || null,
    condutor: v?.veiculo?.nomeCondutor || null,
    cavalo: placa(v?.veiculo?.placa) || null,
    reboques: (Array.isArray(v?.reboques) ? v.reboques : []).map((x: any) => placa(x?.placa)).filter(Boolean),
    divergencias: compararMic(nosso, doc),
    nao_comparados: naoComparados(nosso, doc),
    mensagens,
  };
}

/** GET /api/mic/:id/portal */
export async function getMicPortal(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ success: true, data: await consultarMicNoPortal(req.db!, req.params.id) });
  } catch (e: any) {
    if (e instanceof SiscomexError) { res.status(502).json({ success: false, message: `Portal Único: ${e.message}` }); return; }
    if (e?.status) { res.status(e.status).json({ success: false, message: e.message }); return; }
    next(e);
  }
}
