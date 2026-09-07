import { Request, Response, NextFunction } from 'express';

// ════════════════════════════════════════════════════════════════════════════════════════════
// RELATÓRIOS DE EXPORTAÇÃO — os cinco do legado Delphi (tbsExport), remapeados.
//
// Origem de cada um (uPrincipal.dfm/.pas do legado):
//   1. Notas Entrada          ← PROC_RELNFCOMPRAS   (relCompras.fr3)   · período
//   2. Notas Exportadas       ← proc_relnotassaida  (relVendas.fr3)    · período
//   3. Produtos Exportados    ← proc_relprodexp     (relProdExp.fr3)   · período · COM LUCRO
//   4. Histórico do produto   ← proc_relmovitem                        · POR PRODUTO
//   5. Transportes executados ← SQL direto sobre mic+trucks+funcionarios · período
//
// ⚠️ Duas diferenças conscientes em relação ao legado (números NÃO vão bater com relatórios
// antigos, e isso é melhoria, não regressão):
//   · FRETE: o legado lia `trucks.tru_valfrete` — valor FIXO no cadastro do caminhão. Aqui vem
//     de `mic.frete`, que é o frete daquela viagem. O do legado mentia quando a viagem fugia
//     da tabela.
//   · MOTORISTA: o legado vinha de `funcionarios`; aqui de `mic_motoristas`, que distingue
//     titular de en-lastre. Usamos o TITULAR (quem leva a carga).
//
// Todos devolvem `{ titulo, periodo, colunas, linhas, totais }` — a tela monta a folha e o PDF
// sai pelo mesmo motor vetorial do DANFE. Formato único = uma folha só para manter.
// ════════════════════════════════════════════════════════════════════════════════════════════

/** Período do filtro, com validação. Sem data → últimos 30 dias (evita varrer a base inteira). */
function periodo(req: Request): { de: string; ate: string } {
  const hoje = new Date();
  const trinta = new Date(hoje.getTime() - 30 * 864e5);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const ok = (s: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const de = ok(req.query.de) ? String(req.query.de) : iso(trinta);
  const ate = ok(req.query.ate) ? String(req.query.ate) : iso(hoje);
  return de <= ate ? { de, ate } : { de: ate, ate: de };
}

const num = (v: any) => Number(v || 0);

/** GET /api/relatorios/notas-entrada?de&ate — o que a indústria nos vendeu no período. */
export async function notasEntrada(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { de, ate } = periodo(req);
    const rows = (await req.db!.query(`
      SELECT ne.numero, ne.serie, to_char(ne.data_emissao,'DD/MM/YYYY') AS data,
             ne.data_emissao AS data_iso, ne.chave,
             COALESCE(f.nome, ne.emitente_nome) AS fornecedor,
             ne.emitente_cnpj AS cnpj,
             ne.valor_produtos, ne.valor_total
        FROM notas_entrada ne
        LEFT JOIN fornecedores f ON f.id = ne.fornecedor_id
       WHERE ne.ativo AND ne.data_emissao BETWEEN $1 AND $2
       ORDER BY ne.data_emissao, ne.numero`, [de, ate])).rows;
    res.json({ success: true, data: {
      titulo: 'Notas de Entrada', periodo: { de, ate }, linhas: rows,
      totais: {
        notas: rows.length,
        valor_produtos: rows.reduce((a: number, r: any) => a + num(r.valor_produtos), 0),
        valor_total: rows.reduce((a: number, r: any) => a + num(r.valor_total), 0),
      },
    } });
  } catch (e) { next(e); }
}

/** GET /api/relatorios/notas-exportadas?de&ate — NF-es de exportação AUTORIZADAS.
 *  Só autorizada entra: rascunho e rejeitada não são exportação, são intenção. */
export async function notasExportadas(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { de, ate } = periodo(req);
    const rows = (await req.db!.query(`
      SELECT ns.numero AS nfe_numero, ns.chave_acesso,
             p.numero AS processo, to_char(p.data,'DD/MM/YYYY') AS data, p.data AS data_iso,
             p.total_nota, c.razao_social AS cliente, c.documento AS cliente_doc,
             -- Notas de ENTRADA que originaram esta exportação (o ped_nfeentr do legado, que
             -- só cabia UMA; aqui o processo pode consumir várias e todas aparecem).
             (SELECT string_agg(DISTINCT ne.numero::text, ', ' ORDER BY ne.numero::text)
                FROM consumo_entrada ce
                JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = p.id
                JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
                JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
               WHERE ce.origem = 'EXPORT') AS notas_origem,
             (SELECT COALESCE(SUM(ip.peso_liquido),0) FROM itens_processo ip WHERE ip.processo_id = p.id) AS peso_liquido
        FROM nfes_saida ns
        JOIN processos p ON p.id = ns.processo_id
        JOIN clientes c ON c.id = p.cliente_id
       WHERE ns.tipo = 'EXPORTACAO' AND ns.status = 'AUTORIZADA'
         AND p.data BETWEEN $1 AND $2
       ORDER BY p.data, ns.numero`, [de, ate])).rows;
    res.json({ success: true, data: {
      titulo: 'Notas Exportadas', periodo: { de, ate }, linhas: rows,
      totais: {
        notas: rows.length,
        valor: rows.reduce((a: number, r: any) => a + num(r.total_nota), 0),
        peso: rows.reduce((a: number, r: any) => a + num(r.peso_liquido), 0),
      },
    } });
  } catch (e) { next(e); }
}

/** GET /api/relatorios/produtos-exportados?de&ate — item a item, COM LUCRO.
 *
 *  O lucro é fiel porque o AduanExp guarda os DOIS lados por item da nota de entrada:
 *  `valor_unitario` (o que a indústria cobrou) e `valor_venda_unitario` (com a margem aplicada
 *  na importação do XML). O `consumo_entrada` amarra os dois pela quantidade EXATA consumida —
 *  então exportação parcial calcula certo, sem rateio inventado. */
export async function produtosExportados(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { de, ate } = periodo(req);
    const rows = (await req.db!.query(`
      SELECT ns.numero AS nfe_numero, to_char(p.data,'DD/MM/YYYY') AS data, p.data AS data_iso,
             c.razao_social AS cliente,
             ip.codigo_fabrica, ip.descricao, ip.ncm, ip.unidade,
             ce.quantidade,
             nei.valor_unitario                              AS custo_unitario,
             ip.valor_unitario                               AS venda_unitario,
             (ce.quantidade * COALESCE(nei.valor_unitario,0)) AS custo_total,
             (ce.quantidade * COALESCE(ip.valor_unitario,0))  AS venda_total,
             (ce.quantidade * (COALESCE(ip.valor_unitario,0) - COALESCE(nei.valor_unitario,0))) AS lucro,
             ne.numero AS nota_origem
        FROM consumo_entrada ce
        JOIN itens_processo ip ON ip.id = ce.item_processo_id
        JOIN processos p ON p.id = ip.processo_id
        JOIN clientes c ON c.id = p.cliente_id
        JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
        JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
        -- LATERAL: um processo pode ter mais de uma NF-e ao longo da vida (reemissão). Sem isto
        -- o JOIN multiplicaria a linha do item por nota. Pega a autorizada mais recente.
        LEFT JOIN LATERAL (
          SELECT x.numero FROM nfes_saida x
           WHERE x.processo_id = p.id AND x.tipo='EXPORTACAO' AND x.status='AUTORIZADA'
           ORDER BY x.criado_em DESC LIMIT 1) ns ON true
       WHERE ce.origem = 'EXPORT' AND p.data BETWEEN $1 AND $2
       ORDER BY p.data, ns.numero, ip.sequencia`, [de, ate])).rows;
    const soma = (k: string) => rows.reduce((a: number, r: any) => a + num(r[k]), 0);
    const custo = soma('custo_total'); const venda = soma('venda_total');
    res.json({ success: true, data: {
      titulo: 'Produtos Exportados', periodo: { de, ate }, linhas: rows,
      totais: {
        itens: rows.length, quantidade: soma('quantidade'),
        custo_total: custo, venda_total: venda, lucro: soma('lucro'),
        margem_pct: custo > 0 ? ((venda - custo) / custo) * 100 : 0,
      },
    } });
  } catch (e) { next(e); }
}

/** GET /api/relatorios/historico-produto?termo=&de&ate — extrato de um produto.
 *  Único que NÃO filtra por período como eixo: o eixo é o PRODUTO (o `:xProd` do legado).
 *  Mostra a vida dele: entrou por qual nota, saiu por qual processo/venda. */
export async function historicoProduto(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const termo = String(req.query.termo || '').trim();
    if (termo.length < 2) {
      res.status(400).json({ success: false, message: 'Informe ao menos 2 caracteres do código ou da descrição do produto.' });
      return;
    }
    const like = `%${termo.toLowerCase()}%`;

    // ENTRADAS: o que a indústria vendeu para nós.
    const entradas = (await req.db!.query(`
      SELECT 'ENTRADA' AS tipo, ne.numero AS documento,
             to_char(ne.data_emissao,'DD/MM/YYYY') AS data, ne.data_emissao AS data_iso,
             nei.codigo_fornecedor AS codigo, nei.descricao, nei.unidade,
             nei.quantidade AS movimento,
             COALESCE(f.nome, ne.emitente_nome) AS contraparte
        FROM notas_entrada_itens nei
        JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id AND ne.ativo
        LEFT JOIN fornecedores f ON f.id = ne.fornecedor_id
       WHERE lower(nei.codigo_fornecedor) LIKE $1 OR lower(nei.descricao) LIKE $1`, [like])).rows;

    // SAÍDAS: exportação e mercado interno, os dois destinos que consomem saldo.
    const saidas = (await req.db!.query(`
      SELECT CASE WHEN ce.origem='EXPORT' THEN 'EXPORTAÇÃO' ELSE 'VENDA LOCAL' END AS tipo,
             COALESCE(p.numero::text, vl.numero_nfe::text, '—') AS documento,
             to_char(COALESCE(p.data, vl.data),'DD/MM/YYYY') AS data,
             COALESCE(p.data, vl.data) AS data_iso,
             nei.codigo_fornecedor AS codigo, nei.descricao, nei.unidade,
             -ce.quantidade AS movimento,
             COALESCE(c.razao_social, 'Mercado interno') AS contraparte
        FROM consumo_entrada ce
        JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
        LEFT JOIN itens_processo ip ON ip.id = ce.item_processo_id
        LEFT JOIN processos p ON p.id = ip.processo_id
        LEFT JOIN clientes c ON c.id = p.cliente_id
        LEFT JOIN vendas_locais_itens vli ON vli.id = ce.item_venda_local_id
        LEFT JOIN vendas_locais vl ON vl.id = vli.venda_id
       WHERE lower(nei.codigo_fornecedor) LIKE $1 OR lower(nei.descricao) LIKE $1`, [like])).rows;

    const linhas = [...entradas, ...saidas].sort((a: any, b: any) =>
      String(a.data_iso || '').localeCompare(String(b.data_iso || '')));

    // Saldo corrido: é o que transforma a lista num EXTRATO — dá para ver o estoque em
    // qualquer ponto do tempo, que é a pergunta que o relatório existe para responder.
    let acc = 0;
    for (const l of linhas) { acc += num(l.movimento); (l as any).saldo = Number(acc.toFixed(4)); }

    res.json({ success: true, data: {
      titulo: 'Histórico do Produto', termo, linhas,
      totais: {
        movimentos: linhas.length,
        entradas: entradas.reduce((a: number, r: any) => a + num(r.movimento), 0),
        saidas: Math.abs(saidas.reduce((a: number, r: any) => a + num(r.movimento), 0)),
        saldo: acc,
      },
    } });
  } catch (e) { next(e); }
}

/** GET /api/relatorios/transportes?de&ate — MICs executados no período. */
export async function transportes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { de, ate } = periodo(req);
    const rows = (await req.db!.query(`
      SELECT m.numero, to_char(m.data,'DD/MM/YYYY') AS data, m.data AS data_iso,
             t.nome AS transportadora, m.valor, m.frete,
             m.peso_bruto, m.qtd_volumes, m.crt_numero,
             cav.placa  AS placa_cavalo,
             COALESCE(reb.placa, semi.placa) AS placa_reboque,
             mo.nome AS motorista,
             (SELECT count(*) FROM mic_nfes_saida mn WHERE mn.mic_id = m.id)::int AS notas
        FROM mic m
        LEFT JOIN transportadoras t ON t.id = m.transportadora_id
        LEFT JOIN mic_veiculos cav  ON cav.mic_id = m.id AND cav.papel = 'cavalo'
        LEFT JOIN mic_veiculos reb  ON reb.mic_id = m.id AND reb.papel = 'reboque'
        LEFT JOIN mic_veiculos semi ON semi.mic_id = m.id AND semi.papel = 'semi'
        LEFT JOIN mic_motoristas mo ON mo.mic_id = m.id AND mo.papel = 'titular'
       WHERE m.ativo AND m.data BETWEEN $1 AND $2
       ORDER BY m.data, m.numero`, [de, ate])).rows;
    res.json({ success: true, data: {
      titulo: 'Transportes Executados', periodo: { de, ate }, linhas: rows,
      totais: {
        viagens: rows.length,
        valor: rows.reduce((a: number, r: any) => a + num(r.valor), 0),
        frete: rows.reduce((a: number, r: any) => a + num(r.frete), 0),
        peso: rows.reduce((a: number, r: any) => a + num(r.peso_bruto), 0),
      },
    } });
  } catch (e) { next(e); }
}
