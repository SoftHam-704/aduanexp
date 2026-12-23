import { Request, Response, NextFunction } from 'express';
import type { ZipArchive as ZipArchiveType } from 'archiver';
import { PassThrough } from 'stream';
import { enviar, erroAmigavel, type EmailConfig } from './email.service';
import { getNfeXml, getMdfeXml, type Ambiente } from '../../services/acbr.service';
import { processoDaNota, temDevolucao } from '../fiscal/entrada-devolucao';

/** Ao fornecedor só vai a prova de exportação que continua valendo. */
const SO_EXPORTACAO_VALIDA = `ns.tipo = 'EXPORTACAO' AND ns.status = 'AUTORIZADA'`;
/** O contador escritura tudo o que a SEFAZ autorizou: inclusive a nota devolvida e a entrada que a devolveu. */
const DOCUMENTOS_DO_CONTADOR = `((ns.tipo = 'EXPORTACAO' AND ns.status IN ('AUTORIZADA','DEVOLVIDA')) OR (ns.tipo = 'ENTRADA_DEV' AND ns.status = 'AUTORIZADA'))`;

// 27/11/2026 (benchmark SimplesCTe — "Meu contador"): o envio passa a levar também os MDF-e autorizados/encerrados do
// período. Tenant ainda sem db/envios_contador_mdfes_2026-11-27.sql: segue só com NF-e (o envio não para).
async function temMdfeNoEnvio(db: any): Promise<boolean> {
  return (await db.query(`SELECT to_regclass(format('%I.envios_contador_mdfes', current_schema())) IS NOT NULL AS ok`)).rows[0]?.ok === true;
}

// 30/11/2026: o mesmo envio serve a um FORNECEDOR que precisa dos XMLs das NF-es de exportação que levaram a
// mercadoria dele (prova de fim específico). Tenant sem db/envios_contador_destino_2026-11-30.sql: segue como
// antes (só contador) e o envio a fornecedor é RECUSADO — sem a coluna o rastro de "o que foi pra quem" se perderia.
async function temDestinoNoEnvio(db: any): Promise<boolean> {
  return (await db.query(`SELECT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'envios_contador' AND column_name = 'destino_tipo') AS ok`)).rows[0]?.ok === true;
}

/** Condição SQL: a nota de saída `ns` levou mercadoria comprada do fornecedor `$n` (consumo da nota de entrada). */
const levouMercadoriaDoFornecedor = (n: number) => `EXISTS (
  SELECT 1 FROM itens_processo ip
    JOIN consumo_entrada ce ON ce.item_processo_id = ip.id AND ce.origem = 'EXPORT'
    JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
    JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
   WHERE ip.processo_id = ns.processo_id AND ne.fornecedor_id = $${n}::uuid)`;

/**
 * Envio de XML das NF-es de EXPORTAÇÃO ao contador, por período — port da rotina do sistema
 * legado Delphi (uXmlContab.pas, "Envio de XML para o Contador"): o operador escolhia um
 * intervalo de datas, o sistema juntava os XMLs autorizados nele e mandava por e-mail.
 *
 * Diferenças deliberadas em relação ao legado (10/09/2026, decisão do dono):
 *  - Só NF-e de EXPORTAÇÃO por enquanto (mercado interno/devolução ficam de fora — baixo volume
 *    de uso real hoje; ver `vendas_locais`). O legado mandava os 3 tipos juntos.
 *  - Um .zip ÚNICO com todos os XMLs (o legado também suportava isso, junto do modo "anexo por
 *    nota" que aqui não existe — zip é mais limpo pro contador importar de uma vez).
 *  - RASTRO: cada envio grava uma linha em `envios_contador` + uma por nota em
 *    `envios_contador_nfes` — o legado não guardava nada, então não dava pra saber depois o que
 *    já tinha sido mandado (risco real de duplicar ou esquecer nota). Aqui a lista de "pendentes"
 *    é sempre uma query, nunca controle manual do operador.
 */

/** GET /api/email/contador/pendentes?data_de=&data_ate= — NF-es de exportação autorizadas no
 *  período que AINDA não entraram em nenhum envio ao contador (qualquer envio, não só bem-sucedido
 *  — reenviar algo que já foi tentado é decisão do operador, avisada mas não escondida). */
export async function listarPendentes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const dataDe = String(req.query.data_de || '').trim();
    const dataAte = String(req.query.data_ate || '').trim();
    if (!dataDe || !dataAte) { res.status(400).json({ success: false, message: 'Informe o período (data de/até).' }); return; }
    // Filtro por fornecedor (opcional): só as notas que levaram mercadoria dele. Com ele, "já enviada" passa
    // a significar "já enviada A ESSE FORNECEDOR" (um envio ao contador não conta) e MDF-e não entra.
    const fornecedorId = String(req.query.fornecedor_id || '').trim();
    const comFornecedor = !!fornecedorId;
    if (comFornecedor && !(await temDestinoNoEnvio(db))) {
      res.status(409).json({ success: false, message: 'Envio a fornecedor indisponível: falta aplicar a migration envios_contador_destino neste tenant.' }); return;
    }
    // criado_em, não atualizado_em: o caminho real de emissão (processos.controller.ts) nunca
    // grava atualizado_em nessa transição — ficaria sempre NULL e o filtro voltaria tudo vazio.
    const params: any[] = [dataDe, dataAte];
    if (comFornecedor) params.push(fornecedorId);
    const jaEnviada = comFornecedor
      ? `EXISTS (SELECT 1 FROM envios_contador_nfes ecn JOIN envios_contador ec ON ec.id = ecn.envio_id
                  WHERE ecn.nfe_saida_id = ns.id AND ec.status = 'ENVIADO'
                    AND ec.destino_tipo = 'FORNECEDOR' AND ec.fornecedor_id = $3::uuid)`
      : `EXISTS (SELECT 1 FROM envios_contador_nfes ecn WHERE ecn.nfe_saida_id = ns.id)`;
    const r = await db.query(`
      SELECT ns.id, ns.numero, ns.chave_acesso, ns.criado_em::date AS data,
             p.numero AS processo_numero, c.razao_social AS cliente_nome,
             ${jaEnviada} AS ja_enviada
             ${comFornecedor ? `, (SELECT count(DISTINCT ne2.fornecedor_id)
                  FROM itens_processo ip2
                  JOIN consumo_entrada ce2 ON ce2.item_processo_id = ip2.id AND ce2.origem = 'EXPORT'
                  JOIN notas_entrada_itens nei2 ON nei2.id = ce2.nota_entrada_item_id
                  JOIN notas_entrada ne2 ON ne2.id = nei2.nota_entrada_id
                 WHERE ip2.processo_id = ns.processo_id)::int AS n_fornecedores` : ''}
        FROM nfes_saida ns
        JOIN processos p ON p.id = ${processoDaNota('ns', await temDevolucao(db))}
        LEFT JOIN clientes c ON c.id = p.cliente_id
       WHERE ${comFornecedor ? SO_EXPORTACAO_VALIDA : DOCUMENTOS_DO_CONTADOR}
         AND ns.criado_em::date BETWEEN $1 AND $2
         ${comFornecedor ? `AND ${levouMercadoriaDoFornecedor(3)}` : ''}
       ORDER BY ns.criado_em`, params);
    let mdfes: any[] = [];
    if (!comFornecedor && await temMdfeNoEnvio(db)) {
      mdfes = (await db.query(`
        SELECT m.id, m.serie, m.numero, m.chave, m.status, m.data_emissao::date AS data,
               m.uf_inicio, m.uf_fim, v.placa,
               EXISTS (SELECT 1 FROM envios_contador_mdfes ecm WHERE ecm.mdfe_id = m.id) AS ja_enviada
          FROM mdfe m LEFT JOIN veiculos v ON v.id = m.veiculo_id
         WHERE m.ativo AND m.status IN ('AUTORIZADO','ENCERRADO') AND m.data_emissao::date BETWEEN $1 AND $2
         ORDER BY m.data_emissao, m.numero`, [dataDe, dataAte])).rows;
    }
    res.json({ success: true, data: r.rows, mdfes });
  } catch (e) { next(e); }
}

/** GET /api/email/contador/ultimo-destinatario — sugestão de e-mail (último envio bem-sucedido),
 *  pra não obrigar o operador a digitar toda vez. */
export async function ultimoDestinatario(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Só envios ao CONTADOR: o e-mail de um fornecedor nunca pode virar a sugestão do contador.
    const soContador = (await temDestinoNoEnvio(req.db!)) ? `AND destino_tipo = 'CONTADOR'` : '';
    const r = await req.db!.query(`
      SELECT destinatario, cc FROM envios_contador
       WHERE status = 'ENVIADO' ${soContador} ORDER BY criado_em DESC LIMIT 1`);
    res.json({ success: true, data: r.rows[0] || null });
  } catch (e) { next(e); }
}

/** GET /api/email/contador/fornecedores — fornecedores cuja mercadoria já foi exportada (para o filtro da tela).
 *  `habilitado` = o tenant já tem a migration do destino; sem ela a tela esconde o filtro. */
export async function listarFornecedores(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const habilitado = await temDestinoNoEnvio(db);
    const r = await db.query(`
      SELECT DISTINCT f.id, f.nome, f.cnpj, f.email
        FROM fornecedores f
        JOIN notas_entrada ne ON ne.fornecedor_id = f.id
        JOIN notas_entrada_itens nei ON nei.nota_entrada_id = ne.id
        JOIN consumo_entrada ce ON ce.nota_entrada_item_id = nei.id AND ce.origem = 'EXPORT'
       ORDER BY f.nome, f.cnpj`);
    res.json({ success: true, habilitado, data: r.rows });
  } catch (e) { next(e); }
}

/** GET /api/email/contador/historico — outbox dos envios (contador e fornecedor), mais recentes primeiro. */
export async function listarHistorico(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const comDestino = await temDestinoNoEnvio(db);
    const r = await db.query(`
      SELECT ec.id, ec.data_de, ec.data_ate, ec.qtd_notas, ec.nome_arquivo, ec.destinatario, ec.cc, ec.status, ec.erro,
             ${comDestino ? `ec.destino_tipo, f.nome AS fornecedor_nome, f.cnpj AS fornecedor_cnpj,` : `'CONTADOR'::text AS destino_tipo, NULL::text AS fornecedor_nome, NULL::text AS fornecedor_cnpj,`}
             to_char(ec.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') AS enviado_em, ec.criado_em
        FROM envios_contador ec
        ${comDestino ? `LEFT JOIN fornecedores f ON f.id = ec.fornecedor_id` : ''}
       ORDER BY ec.criado_em DESC LIMIT 100`);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}

/** POST /api/email/contador — monta o .zip com os XMLs do período e envia ao contador.
 *  body: { data_de, data_ate, nfe_ids: string[], to, cc?, mensagem? }
 *  `nfe_ids` vem do que o operador CONFIRMOU na tela (a lista de pendentes é sugestão — ele pode
 *  desmarcar alguma antes de enviar). */
export async function enviarContador(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const { data_de, data_ate, to, cc, mensagem } = req.body as Record<string, any>;
    const nfe_ids: any[] = Array.isArray((req.body as any).nfe_ids) ? (req.body as any).nfe_ids : [];
    // Envio a FORNECEDOR: só NF-e de exportação que levaram mercadoria dele — MDF-e nunca vai.
    const paraFornecedor = String((req.body as any).destino || '') === 'FORNECEDOR';
    const fornecedorId = paraFornecedor ? String((req.body as any).fornecedor_id || '').trim() : '';
    const mdfe_ids: any[] = !paraFornecedor && Array.isArray((req.body as any).mdfe_ids) ? (req.body as any).mdfe_ids : [];
    const to_ = String(to || '').trim();
    if (!/.+@.+\..+/.test(to_)) { res.status(400).json({ success: false, message: 'Informe um e-mail de destinatário válido.' }); return; }
    if (!nfe_ids.length && !mdfe_ids.length) { res.status(400).json({ success: false, message: 'Selecione ao menos um documento (NF-e ou MDF-e).' }); return; }
    const comMdfe = mdfe_ids.length > 0 && await temMdfeNoEnvio(db);
    if (!data_de || !data_ate) { res.status(400).json({ success: false, message: 'Informe o período (data de/até).' }); return; }
    const comDestino = await temDestinoNoEnvio(db);
    let fornecedorNome = '';
    if (paraFornecedor) {
      if (!comDestino) { res.status(409).json({ success: false, message: 'Envio a fornecedor indisponível: falta aplicar a migration envios_contador_destino neste tenant.' }); return; }
      if (!fornecedorId) { res.status(400).json({ success: false, message: 'Escolha o fornecedor.' }); return; }
      const f = (await db.query(`SELECT nome FROM fornecedores WHERE id = $1::uuid`, [fornecedorId])).rows[0];
      if (!f) { res.status(404).json({ success: false, message: 'Fornecedor não encontrado.' }); return; }
      fornecedorNome = f.nome;
    }

    const cfg = (await db.query(`SELECT * FROM config_email WHERE singleton = true LIMIT 1`)).rows[0] as EmailConfig | undefined;
    if (!cfg?.smtp_host || !cfg?.smtp_remetente) { res.status(400).json({ success: false, message: 'Configure o e-mail (SMTP) em Configurações antes de enviar.' }); return; }

    // Para fornecedor, o servidor REAPLICA o filtro (não confia na lista da tela): uma nota que não levou
    // mercadoria dele fica de fora mesmo que o id venha no pedido — o XML tem cliente e valores.
    let notas = (await db.query(`
      SELECT ns.id, ns.tipo, ns.numero, ns.chave_acesso, ns.acbr_id, ns.acbr_environment
        FROM nfes_saida ns
       WHERE ns.id = ANY($1::uuid[]) AND ${paraFornecedor ? SO_EXPORTACAO_VALIDA : DOCUMENTOS_DO_CONTADOR}
         ${paraFornecedor ? `AND ${levouMercadoriaDoFornecedor(2)}` : ''}
       ORDER BY ns.numero`, paraFornecedor ? [nfe_ids, fornecedorId] : [nfe_ids])).rows;
    if (paraFornecedor && notas.length < nfe_ids.length) {
      res.status(422).json({ success: false, message: `${nfe_ids.length - notas.length} nota(s) selecionada(s) não levaram mercadoria de ${fornecedorNome} ou não estão autorizadas. Recarregue a lista e tente de novo.` }); return;
    }
    // MDF-e: XML local (preservado como emitido) vale mais que ir à ACBr — mesma regra da tela do MDF-e.
    const manifestos = comMdfe ? (await db.query(`
      SELECT id, serie, numero, chave, ambiente, resposta, xml FROM mdfe
       WHERE id = ANY($1::uuid[]) AND status IN ('AUTORIZADO','ENCERRADO') ORDER BY numero`, [mdfe_ids])).rows : [];
    // Entrada autorizada por duplicidade (204) não tem XML aqui: fica de fora, sem ser marcada como enviada.
    const semXml = notas.filter((n: any) => n.tipo === 'ENTRADA_DEV' && !n.acbr_id);
    notas = notas.filter((n: any) => !semXml.includes(n));
    const avisoSemXml = semXml.map((n: any) => `A NF-e de entrada ${n.numero} NÃO foi anexada (sem XML no sistema): baixe no portal da SEFAZ com a chave ${n.chave_acesso}.`).join(' ');
    if (!notas.length && !manifestos.length) { res.status(404).json({ success: false, message: avisoSemXml || 'Nenhum dos documentos selecionados está autorizado.' }); return; }

    // Monta o .zip em memória (buffer) — volume esperado (dezenas de XMLs/mês) não justifica
    // streaming direto pro SMTP; nodemailer aceita Buffer como anexo, é o caminho mais simples.
    //
    // import() DINÂMICO "de verdade", não `await import('archiver')` direto: a partir da v8, o
    // pacote publica só ESM ("type": "module"). O problema não é o require ESTÁTICO (que o TS já
    // evita aqui) — é que sob "module":"commonjs" o PRÓPRIO TypeScript reescreve `await
    // import(...)` em `Promise.resolve().then(() => require(...))`, ou seja, ainda vira um
    // `require()` de um pacote ESM-only e quebra com ERR_REQUIRE_ESM em runtime (10/09→06/10/2026,
    // só aparece contra o Node real do servidor, não no `tsc`). A correção é escapar da
    // transformação do TS: `new Function('m', 'return import(m)')` gera um import() que o
    // compilador não enxerga para reescrever, chegando intacto ao Node — aí sim interopera com
    // ESM a partir de CJS.
    const dynamicImport: (m: string) => Promise<any> = new Function('m', 'return import(m)') as any;
    const { ZipArchive } = await dynamicImport('archiver') as unknown as { ZipArchive: typeof ZipArchiveType };
    const zipBuffer = await new Promise<Buffer>((resolve, reject) => {
      const archive = new ZipArchive({ zlib: { level: 9 } });
      const chunks: Buffer[] = [];
      const pass = new PassThrough();
      pass.on('data', (c) => chunks.push(c));
      pass.on('end', () => resolve(Buffer.concat(chunks)));
      archive.on('error', reject);
      archive.pipe(pass);
      (async () => {
        for (const n of notas) {
          if (!n.acbr_id) continue; // nota sem registro ACBr (não deveria acontecer se AUTORIZADA, mas não trava o zip por uma)
          try {
            const xml = await getNfeXml((n.acbr_environment || 'homologacao') as Ambiente, n.acbr_id);
            archive.append(Buffer.from(xml, 'utf-8'), { name: `NFe-${n.numero}-${n.chave_acesso || n.id}.xml` });
          } catch { /* uma nota sem XML disponível não derruba o envio das demais */ }
        }
        for (const m of manifestos) {
          try {
            let xml: string | null = m.xml ? String(m.xml) : null;
            if (!xml && m.resposta?.id) xml = await getMdfeXml((m.ambiente === 'producao' ? 'producao' : 'homologacao') as Ambiente, String(m.resposta.id));
            if (xml) archive.append(Buffer.from(xml, 'utf-8'), { name: `MDFe-${m.serie}-${m.numero}-${m.chave || m.id}.xml` });
          } catch { /* idem: um manifesto sem XML não derruba o envio */ }
        }
        await archive.finalize();
      })().catch(reject);
    });

    const nomeArquivo = paraFornecedor ? `XML-Exportacao-${data_de}_a_${data_ate}.zip` : `XML-Contador-${data_de}_a_${data_ate}.zip`;
    const partes = [notas.length ? `${notas.length} NF-e(s) de exportação` : '', manifestos.length ? `${manifestos.length} MDF-e(s)` : ''].filter(Boolean).join(' e ');
    const assunto = manifestos.length
      ? `XML das NF-es de Exportação e MDF-es — período de ${data_de} a ${data_ate}`
      : `XML das NF-es de Exportação — período de ${data_de} a ${data_ate}`;
    const texto = String(mensagem || '').trim()
      || (paraFornecedor
        ? `Segue em anexo o .zip com o XML de ${partes} autorizada(s) no período de ${data_de} a ${data_ate}, que levaram mercadoria de ${fornecedorNome}.`
        : `Segue em anexo o .zip com o XML de ${partes} autorizado(s) no período de ${data_de} a ${data_ate}.`);
    const corpo = avisoSemXml ? `${texto}\n\n${avisoSemXml}` : texto;
    const destinoTipo = paraFornecedor ? 'FORNECEDOR' : 'CONTADOR';
    const destinoCols = comDestino ? ', destino_tipo, fornecedor_id' : '';
    const destinoVals = (n: number) => (comDestino ? `, $${n}, $${n + 1}` : '');
    const destinoArgs = comDestino ? [destinoTipo, paraFornecedor ? fornecedorId : null] : [];

    // O JWT traz `userId`, não `id` — com `.id` o envio nunca gravava quem mandou (cosmos: 10 envios, 0 com usuário; achado do DBA 27/11).
    const usuarioId = (req as any).user?.userId || null;
    try {
      const info: any = await enviar(cfg, {
        to: to_, cc: cc || undefined, subject: assunto, text: corpo,
        attachments: [{ filename: nomeArquivo, content: zipBuffer, contentType: 'application/zip' }],
      });
      const envio = await db.transaction(async (c) => {
        const ins = await c.query(`
          INSERT INTO envios_contador (data_de, data_ate, qtd_notas, nome_arquivo, destinatario, cc, assunto, corpo, message_id, status, enviado_por${destinoCols})
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'ENVIADO',$10${destinoVals(11)}) RETURNING id`,
          [data_de, data_ate, notas.length, nomeArquivo, to_, cc || null, assunto, corpo, info?.messageId || null, usuarioId, ...destinoArgs]);
        const envioId = ins.rows[0].id;
        for (const n of notas) {
          await c.query(`INSERT INTO envios_contador_nfes (envio_id, nfe_saida_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [envioId, n.id]);
        }
        if (manifestos.length) {
          await c.query(`UPDATE envios_contador SET qtd_mdfes = $1 WHERE id = $2`, [manifestos.length, envioId]);
          for (const m of manifestos) {
            await c.query(`INSERT INTO envios_contador_mdfes (envio_id, mdfe_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [envioId, m.id]);
          }
        }
        return envioId;
      });
      res.json({ success: true, message: `${partes} enviado(s) ${paraFornecedor ? `a ${fornecedorNome}` : 'ao contador'} (${to_}).${avisoSemXml ? ` ${avisoSemXml}` : ''}`, data: { envio_id: envio } });
    } catch (sendErr: any) {
      await db.query(`
        INSERT INTO envios_contador (data_de, data_ate, qtd_notas, nome_arquivo, destinatario, cc, assunto, corpo, status, erro, enviado_por${destinoCols})
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'ERRO',$9,$10${destinoVals(11)})`,
        [data_de, data_ate, notas.length, nomeArquivo, to_, cc || null, assunto, corpo, erroAmigavel(sendErr), usuarioId, ...destinoArgs]).catch(() => {});
      throw sendErr;
    }
  } catch (e: any) {
    res.status(500).json({ success: false, message: erroAmigavel(e) });
  }
}
