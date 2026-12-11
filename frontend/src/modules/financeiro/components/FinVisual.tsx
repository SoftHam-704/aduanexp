import type { CSSProperties, ReactNode } from 'react';
import { FotoHero } from '@/shared/components/FotoHero';
import '@/shared/styles/identidade.css';

// 01/12/2026 — peças comuns das telas do Financeiro na IDENTIDADE da DU-E/Processos (`.id-raiz`,
// shared/styles/identidade.css). O dono aprovou o Painel nesse padrão e pediu o mesmo para todas as
// rotinas do financeiro. A tela continua dona da sua planta (lista, filtros, janelas); daqui saem só a
// pele do topo e dos números, e os tokens para as constantes G de cada tela.
//
// Regras da identidade (DS/REFERENCIA-IDENTIDADE-BI-REPONE.md): cor = sinal (teal ok · âmbar atenção ·
// vermelho risco); mostarda fora das telas; superfícies por significado — papel = atenção/risco,
// marca = positivo (nunca risco), meio-tom = uma por tela; nunca duas iguais vizinhas.

/** Tokens para as constantes G das telas (resolvem dentro de `.id-raiz`). */
export const ID = {
  card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)',
  input: 'var(--id-campo)', inputBorda: 'var(--id-campo-borda)', panelSolid: 'var(--id-cartao)',
  ok: 'var(--id-ok)', aviso: 'var(--id-aviso)', risco: 'var(--id-risco)',
  marca: 'var(--id-teal-marca)', petroleo: 'var(--id-petroleo)', tinta: 'var(--id-tinta)',
};

/** Fundo translúcido de um sinal (substitui o `${hex}22` — var() não aceita sufixo de alfa). */
export const tintaDe = (cor: string, pct = 16) => `color-mix(in srgb, ${cor} ${pct}%, transparent)`;

/** Botões em pílula para as janelas que montam estilo à mão (mesmo desenho de .id-btn). */
export const pilAcao: CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, height: 36, padding: '0 16px', borderRadius: 999, border: '1px solid #fff', background: '#fff', color: 'var(--id-tinta)', fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' };
export const pilSec: CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, height: 36, padding: '0 16px', borderRadius: 999, border: '1px solid var(--id-contorno)', background: 'transparent', color: 'var(--id-texto)', fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' };

/** Topo da tela: foto da rotina em tom abismo + sobretítulo + título Satoshi + ações à direita.
 *  `children` entra numa faixa abaixo (filtros em pílula, como na DU-E). */
export function FinHero({ img, sobretitulo, titulo, sub, desc, acoes, children }: {
  img: string; sobretitulo: string; titulo: string; sub?: string; desc?: ReactNode; acoes?: ReactNode; children?: ReactNode;
}) {
  return (
    <div className="id-hero idh-topo" style={{ padding: '22px 32px 16px' }}>
      <FotoHero img={img} tom="abismo" />
      <div className="idh-linha" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20 }}>
        <div style={{ minWidth: 0 }}>
          <div className="id-sobretitulo">{sobretitulo}</div>
          <h1 className="id-titulo-hero">{titulo}{sub && <> <span>{sub}</span></>}</h1>
          {desc && <div style={{ fontSize: 13, color: 'var(--id-texto-2)' }}>{desc}</div>}
        </div>
        {acoes && <div style={{ display: 'flex', gap: 10, flex: 'none', alignItems: 'center' }}>{acoes}</div>}
      </div>
      {children && <div style={{ margin: '14px 0 0' }}>{children}</div>}
    </div>
  );
}

export interface FinKpi {
  r: string; v: string; a?: string;
  /** cor do ponto (sinal) */
  cor?: string;
  /** superfície por significado ('' = escura) */
  sup?: '' | 'id-sup-papel' | 'id-sup-marca' | 'id-sup-meiotom';
}

/** Faixa de números no molde da DU-E (id-kpi). */
export function FinKpis({ kpis }: { kpis: FinKpi[] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, flex: 'none' }}>
      {kpis.map((k, i) => (
        <div key={k.r} className={`id-cartao id-kpi id-sobe ${k.sup || ''}`} style={{ animationDelay: `${i * 40}ms` }}>
          <div className="id-kpi__r">{k.cor && <span className="id-ponto" style={{ color: k.cor, width: 8, height: 8 }} />}{k.r}</div>
          <div className="id-kpi__v" title={k.v}>{k.v}</div>
          {k.a && <div className="id-kpi__a" title={k.a}>{k.a}</div>}
        </div>
      ))}
    </div>
  );
}
