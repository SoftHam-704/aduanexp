import { Request, Response, NextFunction } from 'express';
import * as acbr from '../../services/acbr.service';
import type { Ambiente } from '../../services/acbr.service';
import { encryptSecret } from '../../shared/utils/crypto';

// config_emitente — colunas editáveis pelo formulário (cert/logo NÃO: vão à ACBr).
const EMITENTE_COLS = [
  'razao_social', 'nome_fantasia', 'cnpj', 'inscricao_estadual', 'crt',
  'email', 'telefone', 'telefone2', 'endereco', 'numero', 'complemento',
  'bairro', 'cidade_id', 'municipio_ibge', 'uf', 'cep',
  'ambiente', 'rntrc', 'cod_aant', 'alfandega_origem', 'alfandega_destino', 'ativo',
  'limite_peso_liquido_kg',
  // Margem comercial sugerida na importação da nota de compra (03/09/2026). Mora aqui, e não
  // em config_nfe, porque não é campo de documento fiscal — é política de preço da empresa.
  'margem_padrao_percentual',
];
// config_nfe — padrões fiscais da NF-e de exportação.
const NFE_COLS = [
  'cfop_export_padrao', 'cst_icms_padrao', 'csosn_padrao',
  'cst_pis_padrao', 'cst_cofins_padrao', 'cst_ipi_padrao',
  'origem_padrao', 'informacoes_complementares',
  'ibscbs_cst', 'ibscbs_cclasstrib',   // reforma tributária (NT 2025.002)
];
const norm = (v: any) => (v === '' ? null : v);
const ambDe = (a: any): Ambiente => (Number(a) === 1 ? 'producao' : 'homologacao');

/** cnpj (limpo) + ambiente do emitente — base p/ as chamadas ACBr. */
async function emitenteAcbr(req: Request): Promise<{ cnpj: string; ambiente: Ambiente }> {
  const r = await req.db!.query(`SELECT cnpj, ambiente FROM config_emitente WHERE singleton = true LIMIT 1`);
  const row = r.rows[0] || {};
  const cnpj = String(row.cnpj || (req.user as any)?.cnpj || '').replace(/\D/g, '');
  return { cnpj, ambiente: ambDe(row.ambiente) };
}

/** GET /api/config/emitente → { emitente, nfe, documentos, numeracao } */
export async function getEmitente(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const emp = await db.query(`SELECT * FROM config_emitente WHERE singleton = true LIMIT 1`);
    const nfe = await db.query(`SELECT * FROM config_nfe WHERE singleton = true LIMIT 1`);
    const docs = await db.query(
      `SELECT d.tipo_documento_codigo, d.habilitado, t.sigla, t.nome, t.modelo
         FROM documentos_emitente d
         JOIN public.tipos_documento_fiscal t ON t.codigo = d.tipo_documento_codigo
        WHERE t.ativo = true
        ORDER BY CASE d.tipo_documento_codigo
                   WHEN 'NFE_EXPORT' THEN 1 WHEN 'MIC' THEN 2 WHEN 'CRT' THEN 3
                   WHEN 'FATURA_AGREGADA' THEN 4 WHEN 'DUE' THEN 5
                   -- Módulo DFe (07/08/2026): CT-e e MDF-e vêm por último e nesta ordem,
                   -- porque a tela os agrupa como um bloco à parte (são contratados juntos).
                   WHEN 'CTE' THEN 6 WHEN 'MDFE' THEN 7 ELSE 9 END`);
    const num = await db.query(
      `SELECT n.tipo_documento_codigo, n.serie, n.proximo_numero, t.sigla, t.nome
         FROM numeracao_fiscal n
         JOIN public.tipos_documento_fiscal t ON t.codigo = n.tipo_documento_codigo
        ORDER BY n.tipo_documento_codigo, n.serie`);
    // certificado local (Fase B da DU-E, docs/DUE_BLUEPRINT.md §5): NUNCA devolver
    // pfx/senha_cifrada — só a existência e a validade.
    const cert = await db.query(
      `SELECT (pfx IS NOT NULL) AS tem_certificado, validade_ate
         FROM config_certificado WHERE singleton = true LIMIT 1`);
    res.json({
      success: true,
      data: {
        emitente: emp.rows[0] || null,
        nfe: nfe.rows[0] || null,
        documentos: docs.rows,
        numeracao: num.rows,
        certificado: cert.rows[0] || { tem_certificado: false, validade_ate: null },
      },
    });
  } catch (e) { next(e); }
}

/** PUT /api/config/emitente — singleton + nfe + flags + numeração (transação) */
export async function saveEmitente(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const { emitente = {}, nfe = {}, documentos = [], numeracao = [] } = req.body as {
      emitente: Record<string, any>; nfe: Record<string, any>;
      documentos: { tipo_documento_codigo: string; habilitado: boolean }[];
      numeracao: { tipo_documento_codigo: string; serie: number; proximo_numero: number }[];
    };
    if (!String(emitente.razao_social || '').trim()) {
      res.status(400).json({ success: false, message: 'Razão social é obrigatória.' });
      return;
    }
    await db.transaction(async (c) => {
      const ec = EMITENTE_COLS.filter((k) => emitente[k] !== undefined);
      if (ec.length) {
        const set = ec.map((k, i) => `${k} = $${i + 1}`).join(', ');
        await c.query(`UPDATE config_emitente SET ${set}, atualizado_em = now() WHERE singleton = true`, ec.map((k) => norm(emitente[k])));
      }
      const nc = NFE_COLS.filter((k) => nfe[k] !== undefined);
      if (nc.length) {
        const set = nc.map((k, i) => `${k} = $${i + 1}`).join(', ');
        await c.query(`UPDATE config_nfe SET ${set}, atualizado_em = now() WHERE singleton = true`, nc.map((k) => norm(nfe[k])));
      }
      for (const d of documentos) {
        await c.query(`UPDATE documentos_emitente SET habilitado = $1, atualizado_em = now() WHERE tipo_documento_codigo = $2`, [!!d.habilitado, d.tipo_documento_codigo]);
      }
      for (const n of numeracao) {
        await c.query(`UPDATE numeracao_fiscal SET serie = $1, proximo_numero = $2, atualizado_em = now() WHERE tipo_documento_codigo = $3`,
          [Number(n.serie) || 0, Number(n.proximo_numero) || 1, n.tipo_documento_codigo]);
      }
    });
    await getEmitente(req, res, next);
  } catch (e) { next(e); }
}

/**
 * PUT /api/config/certificado — envia .pfx + senha à ACBr (fluxo NF-e, inalterado) e,
 * ADEMAIS, grava o PFX localmente (Fase B da DU-E — docs/DUE_BLUEPRINT.md §5): a DU-E é
 * integração DIRETA com o Siscomex e precisa do PFX do nosso lado p/ o mTLS. A senha nunca
 * é persistida em texto puro (AES-256-GCM via shared/utils/crypto.ts) nem devolvida em API.
 */
export async function enviarCertificado(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { pfxBase64, senha } = req.body as { pfxBase64?: string; senha?: string };
    if (!pfxBase64) { res.status(400).json({ success: false, message: 'Arquivo do certificado (.pfx) é obrigatório.' }); return; }
    if (!senha) { res.status(400).json({ success: false, message: 'Senha do certificado é obrigatória.' }); return; }
    const { cnpj, ambiente } = await emitenteAcbr(req);
    if (cnpj.length !== 14) { res.status(400).json({ success: false, message: 'Informe e salve o CNPJ do emitente antes de enviar o certificado.' }); return; }
    const base64 = pfxBase64.includes(',') ? pfxBase64.split(',').pop()! : pfxBase64; // aceita data URL

    // 1) ACBr primeiro — se rejeitar o PFX/senha, não gravamos nada local.
    await acbr.uploadCertificado(ambiente, cnpj, base64, senha);
    try { await acbr.configurarNfeEmpresa(ambiente, cnpj); } catch { /* provavelmente já configurada */ }

    // 2) Persistência local (config_emitente.certificado_enviado_em + config_certificado singleton),
    //    na mesma transação. validade_ate fica NULL nesta fase — extrair do PKCS#12 exigiria lib
    //    nova (ex.: node-forge), fora do escopo da Fase B; follow-up quando essa lib for aprovada.
    const pfxBuffer = Buffer.from(base64, 'base64');
    const senhaCifrada = encryptSecret(senha);
    await req.db!.transaction(async (c) => {
      await c.query(`UPDATE config_emitente SET certificado_enviado_em = now() WHERE singleton = true`);
      const upd = await c.query(
        `UPDATE config_certificado
            SET cnpj = $1, pfx = $2, senha_cifrada = $3, enviado_acbr_em = now(), atualizado_em = now()
          WHERE singleton = true`,
        [cnpj, pfxBuffer, senhaCifrada]);
      if (upd.rowCount === 0) {
        // singleton ainda não existe nesta linha do tempo (índice único parcial em singleton=true) —
        // insere só se ainda não existir, nunca cria 2ª linha.
        await c.query(
          `INSERT INTO config_certificado (cnpj, pfx, senha_cifrada, enviado_acbr_em)
                SELECT $1, $2, $3, now()
                 WHERE NOT EXISTS (SELECT 1 FROM config_certificado WHERE singleton = true)`,
          [cnpj, pfxBuffer, senhaCifrada]);
      }
    });

    res.json({ success: true, message: 'Certificado enviado à ACBr com sucesso.' });
  } catch (e: any) {
    if (e?.name === 'AcbrError') { res.status(400).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

/** POST /api/config/logotipo — envia o logo DIRETO à ACBr (embarcado no DANFE) */
export async function enviarLogotipo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { dataUrl } = req.body as { dataUrl?: string };
    if (!dataUrl) { res.status(400).json({ success: false, message: 'Selecione uma imagem.' }); return; }
    const { cnpj, ambiente } = await emitenteAcbr(req);
    if (cnpj.length !== 14) { res.status(400).json({ success: false, message: 'Informe e salve o CNPJ do emitente antes de enviar o logotipo.' }); return; }
    await acbr.uploadLogotipo(ambiente, cnpj, dataUrl);
    // Guarda também AQUI: o DANFE próprio desenha o cabeçalho por conta e precisa do arquivo.
    // Antes o logo só ia para a ACBr e se perdia, restando apenas a data do envio.
    await req.db!.query(`UPDATE config_emitente SET logotipo = $1, logotipo_enviado_em = now() WHERE singleton = true`, [dataUrl]);
    res.json({ success: true, message: 'Logotipo enviado à ACBr.' });
  } catch (e: any) {
    if (e?.name === 'AcbrError') { res.status(400).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

/** GET /api/config/acbr/diagnostico — pergunta à ACBr o que está cadastrado para o CNPJ */
export async function diagnosticoAcbr(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { cnpj, ambiente } = await emitenteAcbr(req);
    if (cnpj.length !== 14) { res.status(400).json({ success: false, message: 'Informe e salve o CNPJ do emitente primeiro.' }); return; }
    const empresa = await acbr.consultarEmpresa(ambiente, cnpj);
    res.json({ success: true, data: { ambiente, cnpj, empresa } });
  } catch (e: any) {
    if (e?.name === 'AcbrError') { res.status(400).json({ success: false, message: e.message }); return; }
    next(e);
  }
}
