import { Request, Response, NextFunction } from 'express';
import { autorDe } from '../../../shared/utils/autor';

/**
 * Revisão dos proprietários (27/11/2026) — o que o backfill da tabela proprietarios_veiculo NÃO decidiu sozinho
 * (proprietarios_revisao: grafias de nome, tipo legado '0'/'TAC', cidade, país, IE, documento) + o que TRAVA o MDF-e
 * mesmo sem conflito (dono de terceiro sem tipo ou sem RNTRC). O operador escolhe; o sistema grava no DONO (vale para
 * todos os veículos dele) e marca quem resolveu e quando. Nada é escolhido pelo sistema.
 */

// campo da revisão → coluna do dono + validação. A coluna NUNCA vem do usuário: só destes mapas.
const CAMPOS: Record<string, { col: string; validar: (v: any) => { ok: true; valor: any } | { ok: false; msg: string } }> = {
  nome: { col: 'nome', validar: (v) => { const s = String(v ?? '').trim().replace(/\s+/g, ' '); return s ? { ok: true, valor: s.slice(0, 120) } : { ok: false, msg: 'Informe o nome.' }; } },
  tp_prop: { col: 'tp_prop', validar: (v) => (['0', '1', '2'].includes(String(v)) ? { ok: true, valor: Number(v) } : { ok: false, msg: 'Escolha o tipo: TAC agregado, TAC independente ou empresa/cooperativa.' }) },
  rntrc: { col: 'rntrc', validar: (v) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length === 8 ? { ok: true, valor: d } : { ok: false, msg: 'RNTRC tem exatamente 8 dígitos (consulte na ANTT).' }; } },
  cidade: { col: 'cidade', validar: (v) => { const s = String(v ?? '').trim(); return s ? { ok: true, valor: s.slice(0, 60) } : { ok: false, msg: 'Informe a cidade.' }; } },
  ie: { col: 'ie', validar: (v) => { const s = String(v ?? '').trim(); return s ? { ok: true, valor: s.slice(0, 14) } : { ok: false, msg: 'Informe a IE.' }; } },
  pais: { col: 'pais_id', validar: (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? { ok: true, valor: Number(v) } : { ok: false, msg: 'Escolha o país na lista.' }) },
  uf: { col: 'uf', validar: (v) => { const s = String(v ?? '').trim().toUpperCase(); return /^[A-Z]{2}$/.test(s) ? { ok: true, valor: s } : { ok: false, msg: 'UF com 2 letras.' }; } },
  endereco: { col: 'endereco', validar: (v) => { const s = String(v ?? '').trim(); return s ? { ok: true, valor: s.slice(0, 120) } : { ok: false, msg: 'Informe o endereço.' }; } },
  documento: { col: 'documento', validar: (v) => { const s = String(v ?? '').trim().toUpperCase().replace(/\s+/g, ''); return s && s.length <= 18 ? { ok: true, valor: s } : { ok: false, msg: 'Documento inválido (até 18 caracteres).' }; } },
};

/** GET /api/cadastros/proprietarios/revisao — donos com algo a decidir, o que trava o MDF-e primeiro. */
export async function listarRevisao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const cnpjEmit = String((await db.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0]?.cnpj || '').replace(/\D/g, '');
    const donos = (await db.query(`
      SELECT p.id, p.documento, p.doc_chave, p.nome, p.tp_prop, p.rntrc, p.ie, p.uf, p.cidade, p.pais_id, pa.nome_pt AS pais_nome,
             (p.doc_chave = $1) AS eh_emitente,
             (SELECT count(*)::int FROM veiculos v WHERE v.proprietario_id = p.id) AS qtd_veiculos,
             (SELECT array_agg(v.placa ORDER BY v.placa) FROM veiculos v WHERE v.proprietario_id = p.id) AS placas
        FROM proprietarios_veiculo p LEFT JOIN public.paises pa ON pa.id = p.pais_id
       WHERE p.ativo`, [cnpjEmit])).rows;
    const rev = (await db.query(`
      SELECT COALESCE(r.proprietario_id, p.id) AS proprietario_id, r.campo, r.valor, r.qtd_veiculos, r.motivo
        FROM proprietarios_revisao r
        LEFT JOIN proprietarios_veiculo p ON r.proprietario_id IS NULL AND p.doc_chave = r.doc_chave
       WHERE r.resolvido_em IS NULL AND COALESCE(r.proprietario_id, p.id) IS NOT NULL
       ORDER BY r.campo, r.qtd_veiculos DESC, r.valor`)).rows;
    // (linha sem dono — documento sem nome em nenhum veículo — passa a aparecer quando o dono for cadastrado)
    const porDono = new Map<string, any[]>();
    for (const r of rev) { const l = porDono.get(r.proprietario_id) || []; l.push(r); porDono.set(r.proprietario_id, l); }

    const lista = [];
    for (const d of donos) {
      const linhas = porDono.get(d.id) || [];
      const campos: Record<string, { opcoes: { valor: string; qtd: number }[]; motivo: string }> = {};
      for (const l of linhas) {
        campos[l.campo] = campos[l.campo] || { opcoes: [], motivo: l.motivo };
        campos[l.campo].opcoes.push({ valor: l.valor, qtd: l.qtd_veiculos });
      }
      // Trava o MDF-e: dono de TERCEIRO com veículo vinculado sem tipo ou sem RNTRC (o MDF-e exige no grupo <prop>).
      const terceiro = !d.eh_emitente && d.qtd_veiculos > 0;
      const trava = { tp_prop: terceiro && d.tp_prop == null, rntrc: terceiro && !d.rntrc };
      if (trava.tp_prop && !campos.tp_prop) campos.tp_prop = { opcoes: [], motivo: 'Tipo não informado — o MDF-e exige.' };
      if (trava.rntrc) campos.rntrc = { opcoes: [], motivo: 'RNTRC não informado — o MDF-e exige para veículo de terceiro.' };
      if (!Object.keys(campos).length) continue;
      lista.push({ ...d, campos, trava_mdfe: trava.tp_prop || trava.rntrc });
    }
    lista.sort((a, b) => Number(b.trava_mdfe) - Number(a.trava_mdfe) || b.qtd_veiculos - a.qtd_veiculos || String(a.nome).localeCompare(String(b.nome)));
    const semDono = (await db.query(`SELECT count(*)::int n FROM proprietarios_revisao r WHERE r.resolvido_em IS NULL AND r.proprietario_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM proprietarios_veiculo p WHERE p.doc_chave = r.doc_chave)`)).rows[0].n;
    res.json({ success: true, data: { donos: lista, resumo: {
      donos: lista.length, travam_mdfe: lista.filter((x) => x.trava_mdfe).length, sem_dono: semDono,
    } } });
  } catch (e) { next(e); }
}

/** POST /api/cadastros/proprietarios/:id/resolver { campo, valor } — grava no dono e marca a revisão daquele campo. */
export async function resolverRevisao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const campo = String((req.body as any)?.campo || '');
    const def = CAMPOS[campo];
    if (!def) { res.status(400).json({ success: false, message: 'Campo de revisão desconhecido.' }); return; }
    const v = def.validar((req.body as any)?.valor);
    if (!v.ok) { res.status(400).json({ success: false, message: v.msg }); return; }
    const quem = autorDe(req);
    const r = await db.transaction(async (c: any) => {
      const dono = (await c.query(`SELECT id, doc_chave FROM proprietarios_veiculo WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      if (!dono) return { erro: 404, msg: 'Proprietário não encontrado.' };
      // Documento: só troca de FORMATO (ex.: RUC com ou sem hífen) — o mesmo dono; outro número seria outro dono.
      if (campo === 'documento' && String(v.valor).replace(/[^0-9A-Z]/g, '') !== dono.doc_chave) {
        return { erro: 400, msg: 'Aqui só se escolhe o formato do mesmo documento. Documento diferente é outro proprietário.' };
      }
      if (campo === 'pais' && !(await c.query(`SELECT 1 FROM public.paises WHERE id = $1`, [v.valor])).rows.length) {
        return { erro: 400, msg: 'País não encontrado.' };
      }
      await c.query(`UPDATE proprietarios_veiculo SET ${def.col} = $1, atualizado_em = now() WHERE id = $2`, [v.valor, id]);
      const marcadas = (await c.query(
        `UPDATE proprietarios_revisao SET resolvido_em = now(), resolvido_por = $1, resolvido_por_nome = $2, valor_escolhido = $3,
                proprietario_id = $4
          WHERE (proprietario_id = $4 OR (proprietario_id IS NULL AND doc_chave = $6)) AND campo = $5 AND resolvido_em IS NULL`,
        [quem.id, quem.nome, String(v.valor), id, campo, dono.doc_chave])).rowCount;
      return { ok: true, marcadas };
    });
    if ((r as any).erro) { res.status((r as any).erro).json({ success: false, message: (r as any).msg }); return; }
    res.json({ success: true, message: 'Gravado no proprietário — vale para todos os veículos dele.', data: r });
  } catch (e) { next(e); }
}
