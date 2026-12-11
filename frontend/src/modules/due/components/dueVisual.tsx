import '@/shared/styles/identidade.css';

// ════════════════════════════════════════════════════════════════════════════════════════════
// Peças visuais da identidade da DU-E (25/11/2026) — usadas pela lista (DuePage) e pelo assistente
// (DueWizard). As classes moram em ../id-raiz.css, sob `.id-raiz`.
// ════════════════════════════════════════════════════════════════════════════════════════════

export type Tom = 'ok' | 'aviso' | 'risco' | 'neutra';
export type Situacao = { label: string; tom: Tom; etapa: number; grupo: 'rascunho' | 'andamento' | 'averbada' | 'problema' | 'encerrada' };

/** Etapas do caminho até a averbação (índice = `etapa` da situação). */
export const ETAPAS_CAMINHO = ['Registrada', 'Carga apresentada', 'Desembaraço', 'Embarque', 'Averbada'] as const;

/**
 * Situação → rótulo de gente + sinal + etapa. Situações do Portal (enum DUE.situacao do DUEX) e estados
 * internos do AduanExp. Regra de cor do BI: teal = ok (averbada), âmbar = atenção (anda, mas ainda não
 * fechou), vermelho = risco (recusa/erro/interrupção), neutro = rascunho/encerrada.
 */
const SITUACOES: Record<string, Situacao> = {
  // internos do AduanExp
  RASCUNHO: { label: 'Rascunho', tom: 'neutra', etapa: 0, grupo: 'rascunho' },
  REGISTRANDO: { label: 'Enviando ao Portal', tom: 'aviso', etapa: 0, grupo: 'andamento' },
  EM_DUVIDA: { label: 'Situação indeterminada', tom: 'aviso', etapa: 0, grupo: 'problema' },
  REJEITADA: { label: 'Recusada pelo Portal', tom: 'risco', etapa: 0, grupo: 'problema' },
  ERRO: { label: 'Erro', tom: 'risco', etapa: 0, grupo: 'problema' },
  REGISTRADA_LOCAL_PENDENTE: { label: 'Registrada · sincronizar', tom: 'aviso', etapa: 1, grupo: 'andamento' },
  // Portal Único (DUEX)
  EM_ELABORACAO: { label: 'Em elaboração no Portal', tom: 'neutra', etapa: 0, grupo: 'rascunho' },
  REGISTRADA: { label: 'Registrada', tom: 'aviso', etapa: 1, grupo: 'andamento' },
  ACD_EM_PROCESSAMENTO: { label: 'Carga em apresentação', tom: 'aviso', etapa: 1, grupo: 'andamento' },
  CARGA_APRESENTADA_PARA_DESPACHO: { label: 'Carga apresentada', tom: 'aviso', etapa: 2, grupo: 'andamento' },
  SELECIONADA_PARA_FISCALIZACAO: { label: 'Selecionada para fiscalização', tom: 'aviso', etapa: 2, grupo: 'andamento' },
  EM_ANALISE_FISCAL: { label: 'Em análise fiscal', tom: 'aviso', etapa: 2, grupo: 'andamento' },
  CONCLUSAO_DA_CONFERENCIA_ADUANA: { label: 'Conferência concluída', tom: 'aviso', etapa: 2, grupo: 'andamento' },
  EMBARQUE_ANTECIPADO_PENDENTE_DE_AUTORIZACAO: { label: 'Embarque antecipado pendente', tom: 'aviso', etapa: 2, grupo: 'andamento' },
  EMBARQUE_ANTECIPADO_AUTORIZADO: { label: 'Embarque antecipado autorizado', tom: 'aviso', etapa: 2, grupo: 'andamento' },
  EMBARQUE_ANTECIPADO_COM_PENDENCIA_LPCO: { label: 'Embarque antecipado · LPCO', tom: 'aviso', etapa: 2, grupo: 'andamento' },
  LIBERADA_SEM_CONFERENCIA_ADUANEIRA: { label: 'Liberada sem conferência', tom: 'aviso', etapa: 3, grupo: 'andamento' },
  DESEMBARACADA_COM_PENDENCIA_LPCO: { label: 'Desembaraçada · LPCO', tom: 'aviso', etapa: 3, grupo: 'andamento' },
  DESEMBARACADA: { label: 'Desembaraçada', tom: 'aviso', etapa: 3, grupo: 'andamento' },
  AVERBADA_SEM_DIVERGENCIA: { label: 'Averbada', tom: 'ok', etapa: 5, grupo: 'averbada' },
  CANCELADA_PELO_EXPORTADOR: { label: 'Cancelada pelo exportador', tom: 'neutra', etapa: 0, grupo: 'encerrada' },
  CANCELADA_POR_EXPIRACAO_DE_PRAZO: { label: 'Cancelada por prazo', tom: 'neutra', etapa: 0, grupo: 'encerrada' },
  CANCELADA_PELA_ADUANA: { label: 'Cancelada pela aduana', tom: 'neutra', etapa: 0, grupo: 'encerrada' },
  CANCELADA_PELA_ADUANA_A_PEDIDO_DO_EXPORTADOR: { label: 'Cancelada a pedido', tom: 'neutra', etapa: 0, grupo: 'encerrada' },
  INTERROMPIDA: { label: 'Interrompida', tom: 'risco', etapa: 0, grupo: 'problema' },
};

export function situacao(status: string | null | undefined): Situacao {
  const s = String(status || '').trim().toUpperCase();
  if (SITUACOES[s]) return SITUACOES[s];
  if (s.startsWith('AVERBADA')) return { label: 'Averbada com divergência', tom: 'aviso', etapa: 5, grupo: 'averbada' };
  if (s.startsWith('CANCELADA')) return { label: 'Cancelada', tom: 'neutra', etapa: 0, grupo: 'encerrada' };
  // Situação nova do Portal que ainda não conhecemos: mostra o nome dela, sem inventar sinal.
  const nome = s ? s.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) : '—';
  return { label: nome, tom: 'neutra', etapa: 0, grupo: 'andamento' };
}

/**
 * Prazo para APRESENTAR A CARGA (IN RFB 1702/2017, art. 69, I): a DU-E é cancelada automaticamente se, 15 dias depois
 * do registro, a apresentação da carga para despacho não tiver sido registrada. É só AVISO (nunca trava o operador).
 * Conta só DU-E de PRODUÇÃO ainda sem carga apresentada; a contagem é em dias corridos de calendário, a partir do dia
 * do registro (confirmar com o despachante se ele conta diferente).
 */
export const PRAZO_CARGA_DIAS = 15;
const SEM_CARGA_APRESENTADA = ['REGISTRADA', 'REGISTRADA_LOCAL_PENDENTE'];
export interface PrazoCarga { restam: number; tom: 'ok' | 'aviso' | 'risco'; texto: string }
export function prazoCarga(d: { status?: string | null; ambiente?: string | null; data_registro_iso?: string | null }, hoje = new Date()): PrazoCarga | null {
  if (d.ambiente !== 'producao' || !d.data_registro_iso) return null;
  if (!SEM_CARGA_APRESENTADA.includes(String(d.status || '').trim().toUpperCase())) return null;
  const dia = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  const restam = PRAZO_CARGA_DIAS - Math.round((dia(hoje) - dia(new Date(d.data_registro_iso))) / 86400000);
  const tom = restam <= 2 ? 'risco' : restam <= 5 ? 'aviso' : 'ok';
  const texto = restam < 0 ? `venceu há ${-restam} dia${restam === -1 ? '' : 's'}` : restam === 0 ? 'vence hoje' : `faltam ${restam} dia${restam === 1 ? '' : 's'}`;
  return { restam, tom, texto };
}

/** Selo de situação: ponto + texto (a cor nunca é o único código). */
export function SeloSituacao({ status, teste, semSufixo }: { status: string; teste?: boolean; semSufixo?: boolean }) {
  const s = situacao(status);
  // Em VALIDAÇÃO o selo fica neutro: nada ali vale perante a Receita, não pode parecer "andando".
  const tom: Tom = teste ? 'neutra' : s.tom;
  return (
    <span className={`id-situ id-situ--${tom}`} title={status}>
      {tom !== 'neutra' && <span className="id-ponto" />}
      {s.label}{teste && !semSufixo ? ' · teste' : ''}
    </span>
  );
}

/** Fundo do hero: agora compartilhado (Processos usa o mesmo). */
export { Fios, FundoHero } from '@/shared/components/IdentidadeFundo';

/** Ambiente: PRODUÇÃO em branco (vale), VALIDAÇÃO apagado (teste). */
export const Ambiente = ({ amb, compacto }: { amb: string | null | undefined; compacto?: boolean }) => {
  const prod = amb === 'producao';
  const txt = prod ? 'PRODUÇÃO' : 'VALIDAÇÃO';
  return (
    <span className={`id-amb ${prod ? 'id-amb--prod' : 'id-amb--val'}`} style={compacto ? { letterSpacing: 0 } : undefined}>
      {compacto ? txt[0] + txt.slice(1).toLowerCase() : txt}
    </span>
  );
};
