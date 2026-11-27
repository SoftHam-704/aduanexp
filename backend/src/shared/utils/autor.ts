import type { Request } from 'express';

/** Quem fez (27/11/2026): id + nome NO MOMENTO do ato. O cadastro de usuários faz DELETE físico, então o nome
 *  gravado junto sobrevive à exclusão. O JWT traz `userId` e `nome` (NÃO `id` — o envio ao contador errou isso). */
export type Autor = { id: string | null; nome: string | null };
export function autorDe(req: Request): Autor {
  const u: any = (req as any).user || {};
  return { id: u.userId || null, nome: String(u.nome || u.username || '').trim().slice(0, 121) || null };
}
