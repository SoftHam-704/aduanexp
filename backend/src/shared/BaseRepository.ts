import type { TenantDB } from '../config/database';

export interface RepoOpts {
  pk?: string;
  searchCols?: string[];
  orderBy?: string;
  limit?: number;
  /** Fonte de LEITURA (list/getById) diferente da tabela de gravação — ex.: a view `veiculos_com_dono`
   *  (27/11/2026), que resolve o proprietário pelo cadastro próprio. Gravação continua em `table`. */
  readFrom?: string;
}

/**
 * CRUD genérico em SQL cru (pg) sobre o schema do tenant (req.db).
 * `table` e `cols` vêm da config do módulo (nunca do usuário) → seguro;
 * valores sempre parametrizados. Cada cadastro estende via uma instância.
 */
export class BaseRepository {
  constructor(
    protected table: string,
    protected cols: string[],
    protected opts: RepoOpts = {},
  ) {}

  protected get pk() { return this.opts.pk || 'id'; }
  protected get leitura() { return this.opts.readFrom || this.table; }

  async list(db: TenantDB, search?: string): Promise<any[]> {
    const params: any[] = [];
    let where = '';
    if (search && this.opts.searchCols?.length) {
      const ors = this.opts.searchCols.map((c) => { params.push('%' + search + '%'); return `${c} ILIKE $${params.length}`; });
      where = ' WHERE ' + ors.join(' OR ');
    }
    const order = this.opts.orderBy ? ` ORDER BY ${this.opts.orderBy}` : '';
    // ── O TETO QUE MENTIA (02/09/2026) ────────────────────────────────────────────────────
    // Era `LIMIT 500` fixo e SILENCIOSO. A Cosmos tem 736 veículos: a tela recebia 500,
    // ordenados por placa, e os 236 do fim da lista simplesmente não existiam — 104 cavalos
    // fora da seleção do processo. O operador digitava "MHK" e lia "nada encontrado", uma
    // afirmação falsa que ele não tinha como contestar.
    //
    // Duas mudanças:
    //   1. teto de 5.000, e configurável por módulo (`opts.limit`);
    //   2. quando o corte ACONTECE, o log grita. Lista truncada em silêncio é pior que erro:
    //      o erro trava e alguém investiga; o silêncio devolve resposta errada com confiança.
    const teto = this.opts.limit || 5000;
    const r = await db.query(`SELECT * FROM ${this.leitura}${where}${order} LIMIT ${teto + 1}`, params);
    if (r.rows.length > teto) {
      console.warn(`⚠️ [BaseRepository] ${this.table}: mais de ${teto} registros — a lista foi CORTADA. `
        + `Aumente opts.limit deste módulo ou implemente paginação antes que o operador escolha `
        + `num cadastro incompleto.`);
      return r.rows.slice(0, teto);
    }
    return r.rows;
  }

  async getById(db: TenantDB, id: string): Promise<any | null> {
    const r = await db.query(`SELECT * FROM ${this.leitura} WHERE ${this.pk} = $1`, [id]);
    return r.rows[0] || null;
  }

  async create(db: TenantDB, data: Record<string, any>): Promise<any> {
    const cols = this.cols.filter((c) => data[c] !== undefined);
    const vals = cols.map((c) => this.norm(data[c]));
    const ph = cols.map((_, i) => `$${i + 1}`).join(',');
    const r = await db.query(`INSERT INTO ${this.table} (${cols.join(',')}) VALUES (${ph}) RETURNING *`, vals);
    return r.rows[0];
  }

  async update(db: TenantDB, id: string, data: Record<string, any>): Promise<any | null> {
    const cols = this.cols.filter((c) => data[c] !== undefined);
    if (!cols.length) return this.getById(db, id);
    const set = cols.map((c, i) => `${c} = $${i + 1}`).join(',');
    const vals = cols.map((c) => this.norm(data[c]));
    vals.push(id);
    const r = await db.query(`UPDATE ${this.table} SET ${set} WHERE ${this.pk} = $${vals.length} RETURNING *`, vals);
    return r.rows[0] || null;
  }

  async remove(db: TenantDB, id: string): Promise<void> {
    await db.query(`DELETE FROM ${this.table} WHERE ${this.pk} = $1`, [id]);
  }

  /** '' → null (evita gravar string vazia em FK/numeric/date). */
  protected norm(v: any) { return v === '' ? null : v; }
}
