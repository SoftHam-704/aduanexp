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

/** Fios sedosos do hero (estáticos). Coordenadas num quadro de 1366×220, esticado à largura. */
export function Fios() {
  return (
    <svg className="id-fios" viewBox="0 0 1366 220" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="id-fio" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#b4c8c8" stopOpacity="0" />
          <stop offset=".45" stopColor="#d9e7e7" stopOpacity=".55" />
          <stop offset="1" stopColor="#5b969c" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#id-fio)" strokeWidth="1.1">
        <path d="M-20 170 C 260 60, 520 210, 820 110 S 1250 30, 1390 90" />
        <path d="M-20 176 C 270 70, 530 214, 830 118 S 1250 40, 1390 98" strokeOpacity=".8" />
        <path d="M-20 182 C 280 82, 540 218, 840 126 S 1250 52, 1390 108" strokeOpacity=".6" />
        <path d="M-20 188 C 290 96, 552 222, 852 134 S 1250 64, 1390 118" strokeOpacity=".45" />
        <path d="M-20 194 C 300 110, 566 226, 866 142 S 1250 76, 1390 128" strokeOpacity=".3" />
        <path d="M-20 140 C 300 40, 600 160, 900 60 S 1250 0, 1390 40" strokeOpacity=".35" />
        <path d="M-20 146 C 310 50, 610 168, 910 70 S 1250 10, 1390 50" strokeOpacity=".25" />
      </g>
    </svg>
  );
}

/** Fundo do hero: fios + grade de pontos + marca "+". */
export const FundoHero = () => (
  <>
    <Fios />
    <div className="id-pontos" />
    <span className="id-mais" style={{ right: 46, top: 18 }} />
  </>
);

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
