// Andamento do processo (11/12/2026) — as regras de LEITURA da tela de Processos: trilha de etapas, situação com motivo,
// prazo do fim específico e o resumo de cada memorando. Só apresenta o que o backend já calcula; nada aqui grava.
// Amostra aprovada: docs/amostras/processos-amostra.html. A ordem da trilha é a do dossiê do Painel.
import type { ReactNode } from 'react';

export type EtapaEstado = 'ok' | 'curso' | 'risco' | 'falta';
export const ETAPAS = ['NF-e', 'DU-E', 'MIC', 'CRT', 'Fatura', 'Chave'] as const;
const NOME_ETAPA: Record<string, string> = { 'NF-e': 'NF-e de exportação', 'DU-E': 'DU-E', MIC: 'MIC', CRT: 'CRT', Fatura: 'Fatura agregada', Chave: 'Chaveamento' };
const FALA: Record<EtapaEstado, string> = { ok: 'pronto', curso: 'em transmissão', risco: 'recusada', falta: 'pendente' };

/** Prazo do fim específico: hipótese de 90 dias (produto primário/semi), contada da nota de compra mais antiga. Manufaturado tem 180. */
export const PRAZO_DIAS = 90;
const PRAZO_ATENCAO = 15;

interface Entrada { nfe?: string | null; due?: boolean; mic?: boolean; crt?: boolean; fatura?: boolean; chave?: boolean }

/** Estado das seis etapas. `nfe` é o status da NF-e de exportação mais relevante (AUTORIZADA, PROCESSANDO, REJEITADA…). */
export function etapas(e: Entrada): EtapaEstado[] {
  // Histórico do legado: há DU-E mas nenhuma NF-e no sistema → a NF-e é inferida como emitida (mesma regra do checklist).
  const nfe: EtapaEstado = e.nfe === 'AUTORIZADA' ? 'ok' : e.nfe === 'PROCESSANDO' ? 'curso' : e.nfe === 'REJEITADA' ? 'risco' : (!e.nfe && e.due ? 'ok' : 'falta');
  const f = (b?: boolean): EtapaEstado => (b ? 'ok' : 'falta');
  return [nfe, f(e.due), f(e.mic), f(e.crt), f(e.fatura), f(e.chave)];
}

export const etapasDaLinha = (p: any) => etapas({
  nfe: p.nfe_ult_status ?? p.nfe_status, due: !!p.due_ref, mic: !!p.mic_numeros, crt: !!p.crt_numeros, fatura: !!p.fatura_marcada, chave: !!p.chaveado,
});

/** Exportado = DU-E registrada/informada: o mesmo critério do filtro de andamento e do resumo dos memorandos. */
export const exportadoDaLinha = (p: any) => !!p.due_ref;

export interface Situacao { tom: 'ok' | 'aviso' | 'risco' | 'neutra'; icone: 'ok' | 'x' | 'relogio' | 'alerta' | null; texto: string; motivo: string; proximo: string }

const PROXIMA: Record<string, string> = { 'DU-E': 'DU-E', MIC: 'MIC', CRT: 'CRT', Fatura: 'fatura agregada', Chave: 'chaveamento' };

/** Situação com o motivo, como o operador pensa: o que está travado e qual é o próximo passo. */
export function situacao(o: { exportado: boolean; itens: number; nfe?: string | null; motivo?: string | null; est: EtapaEstado[] }): Situacao {
  const falta = ETAPAS.findIndex((_, i) => o.est[i] !== 'ok');
  const prox = o.itens === 0 ? 'vincular os itens do estoque'
    : o.est[0] !== 'ok' ? (o.est[0] === 'risco' ? 'corrigir e reenviar a NF-e' : o.est[0] === 'curso' ? 'aguardar a resposta da SEFAZ' : 'emitir a NF-e de exportação')
    : falta < 0 ? '' : PROXIMA[ETAPAS[falta]];
  if (o.exportado) return { tom: 'ok', icone: 'ok', texto: 'Exportado', motivo: 'concluído', proximo: '' };
  const motivo = (o.motivo || '').replace(/\s+/g, ' ').trim();
  if (o.est[0] === 'risco') return { tom: 'risco', icone: 'x', texto: 'NF-e recusada', motivo: motivo || 'a SEFAZ recusou a nota', proximo: prox };
  if (o.est[0] === 'curso') return { tom: 'aviso', icone: 'relogio', texto: 'Transmitindo', motivo: 'aguardando a SEFAZ', proximo: prox };
  if (o.itens === 0) return { tom: 'neutra', icone: null, texto: 'Sem itens', motivo: 'próximo: vincular itens', proximo: prox };
  if (o.est[0] === 'falta') return { tom: 'aviso', icone: 'alerta', texto: 'Falta NF-e', motivo: 'próximo: emitir a NF-e', proximo: prox };
  return { tom: 'neutra', icone: null, texto: 'Em andamento', motivo: falta < 0 ? 'todas as etapas prontas' : `próximo: ${PROXIMA[ETAPAS[falta]]}`, proximo: prox };
}

export const situacaoDaLinha = (p: any) => situacao({
  exportado: exportadoDaLinha(p), itens: Number(p.itens) || 0, nfe: p.nfe_ult_status ?? p.nfe_status, motivo: p.nfe_ult_motivo, est: etapasDaLinha(p),
});

export interface PrazoInfo { tom: '' | 'aviso' | 'risco' | 'ok'; texto: string; sub: string; pct: number; ordem: number }

/** Dias que faltam para o prazo (hipótese de 90 d). `diasNota` = idade da nota de compra mais antiga vinculada. */
export function prazo(diasNota: any, exportado: boolean): PrazoInfo | null {
  if (exportado) return { tom: 'ok', texto: 'cumprido', sub: '', pct: 100, ordem: 99999 };
  if (diasNota == null) return null;
  const dec = Number(diasNota); const resta = PRAZO_DIAS - dec;
  const pct = Math.max(0, Math.min(100, (dec / PRAZO_DIAS) * 100));
  if (resta < 0) return { tom: 'risco', texto: `vencido há ${-resta} d`, sub: `${dec}/${PRAZO_DIAS}`, pct: 100, ordem: resta };
  if (resta <= PRAZO_ATENCAO) return { tom: 'aviso', texto: `vence em ${resta} d`, sub: `${dec}/${PRAZO_DIAS}`, pct, ordem: resta };
  return { tom: '', texto: `faltam ${resta} d`, sub: `${dec}/${PRAZO_DIAS}`, pct, ordem: resta };
}
export const DICA_PRAZO = 'Prazo do fim específico na hipótese de 90 dias (produto primário ou semi-elaborado), contado da nota de compra mais antiga. Produto manufaturado tem 180 dias.';

/** Resumo de um memorando para o menu lateral. Os números vêm de GET /processos/memorandos. */
export function resumoMemorando(m: any) {
  const total = Number(m.processos) || 0; const exp = Number(m.exportados) || 0;
  const rec = Number(m.recusadas) || 0; const trans = Number(m.transmitindo) || 0;
  const pz = m.dias_antiga_max == null ? null : prazo(m.dias_antiga_max, false);
  const avisos: { tom: 'risco' | 'aviso'; texto: string }[] = [];
  if (rec > 0) avisos.push({ tom: 'risco', texto: `${rec} NF-e recusada${rec > 1 ? 's' : ''}` });
  if (pz && pz.tom === 'risco') avisos.push({ tom: 'risco', texto: 'prazo vencido' });
  else if (pz && pz.tom === 'aviso') avisos.push({ tom: 'aviso', texto: `prazo ${pz.texto}` });
  return { total, exportados: exp, recusadas: rec, transmitindo: trans, avisos, atencao: avisos.length > 0 };
}

// ── apresentação ──
const tracos: Record<string, string> = {
  ok: '<path d="m5 12 5 5 9-10"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', alerta: '<path d="M12 4 2.5 20h19L12 4z"/><path d="M12 10v5M12 17.5v.5"/>',
};
export function Ic({ nome, size = 12 }: { nome: keyof typeof tracos; size?: number }): ReactNode {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: tracos[nome] }} />;
}

/** Trilha de seis etapas. O anel branco marca o próximo passo (some quando há NF-e recusada ou em transmissão, que já têm cor própria). */
export function Trilha({ est, grande, concluido }: { est: EtapaEstado[]; grande?: boolean; concluido?: boolean }) {
  const prox = concluido || est[0] === 'risco' || est[0] === 'curso' ? -1 : est.findIndex((x) => x !== 'ok');
  const fala = ETAPAS.map((s, i) => `${s} ${FALA[est[i]]}`).join(', ');
  return (
    <span className={`idt-trilha${grande ? ' idt-trilha--g' : ''}`} role="img" aria-label={`Andamento: ${fala}`}>
      {ETAPAS.map((s, i) => {
        const st = est[i]; const lig = i > 0 && est[i - 1] === 'ok' && st === 'ok';
        return (
          <span key={s} className={`idt-passo idt-passo--${st}${lig ? ' idt-passo--lig' : ''}${i === prox ? ' idt-passo--prox' : ''}`}
            title={`${NOME_ETAPA[s]}: ${FALA[st]}${i === prox ? ' (próximo passo)' : ''}`}>
            <b>{st === 'ok' ? <Ic nome="ok" size={grande ? 13 : 10} /> : st === 'risco' ? <Ic nome="x" size={grande ? 12 : 9} /> : grande && st === 'falta' ? i + 1 : null}</b>
            <span>{s}</span>
          </span>
        );
      })}
    </span>
  );
}
