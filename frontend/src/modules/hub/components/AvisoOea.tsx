import { useEffect, useRef, useState } from 'react';
import '@/shared/styles/identidade.css';
import { useAbaAtiva } from '@/shared/components/layout/abas/abaAtiva';

// ════════════════════════════════════════════════════════════════════════════════════════════
// AVISO DA CERTIFICAÇÃO OEA — painel inicial (26/11/2026, pedido do dono).
//
// Para quem NÃO sabe que o OEA existe tomar conhecimento. É um aviso INFORMATIVO e GENÉRICO: vale para
// qualquer empresa do sistema e não afirma nada sobre a situação de uma empresa específica (o andamento
// de cada requerimento é dado do tenant e não mora aqui).
//
// Só entra aqui o que tem fonte: páginas oficiais do OEA da Receita Federal (gov.br/receitafederal,
// atualizadas em 18/03/2026), a IN RFB 2.318/2026 e a Portaria COANA 187. Nada de promessa de benefício.
//
// O aviso mora no TRILHO da direita do painel (PainelAvisos); este arquivo guarda o estado de "dispensado"
// e o modal com o detalhe. Dispensável: some por 14 dias (por navegador) e volta depois, porque o objetivo
// é ser visto por quem ainda não viu.
// ════════════════════════════════════════════════════════════════════════════════════════════

const CHAVE = 'aduanexp.hub.oea.dispensado';
const DIAS_OCULTO = 14;

function dispensadoAinda(): boolean {
  try {
    const t = Number(localStorage.getItem(CHAVE) || 0);
    return t > 0 && Date.now() - t < DIAS_OCULTO * 86400000;
  } catch { return false; }
}

/** Estado do aviso: visível/dispensado e abertura do modal. */
export function useAvisoOea() {
  const [oculto, setOculto] = useState<boolean>(() => dispensadoAinda());
  const [aberto, setAberto] = useState(false);
  const dispensar = () => {
    try { localStorage.setItem(CHAVE, String(Date.now())); } catch { /* sem armazenamento: some só nesta sessão */ }
    setOculto(true);
  };
  return { oculto, aberto, abrir: () => setAberto(true), fechar: () => setAberto(false), dispensar };
}

export function OeaModal({ aberto, aoFechar, aoDispensar }: { aberto: boolean; aoFechar: () => void; aoDispensar: () => void }) {
  const fecharRef = useRef<HTMLButtonElement>(null);

  // Esc fecha; o foco vai para o botão do modal ao abrir.
  const abaAtiva = useAbaAtiva();
  useEffect(() => {
    if (!aberto || !abaAtiva) return;
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', aoTeclar);
    fecharRef.current?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aberto, aoFechar, abaAtiva]);

  if (!aberto) return null;
  return (
    <div className="id-raiz" onClick={aoFechar}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(4,17,19,.72)', backdropFilter: 'blur(3px)', display: 'grid', placeItems: 'center', padding: 20, overflow: 'auto' }}>
      <div role="dialog" aria-modal="true" aria-labelledby="oea-titulo" onClick={(e) => e.stopPropagation()}
        className="id-cartao" style={{ width: 'min(720px, 100%)', maxHeight: '92vh', overflowY: 'auto', padding: '22px 26px', background: 'var(--id-cartao)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div className="id-sobretitulo">Certificação</div>
            <h2 id="oea-titulo" style={{ margin: '4px 0 0', font: '700 22px/1.2 var(--id-f-titulo)', color: 'var(--id-forte)' }}>OEA — Operador Econômico Autorizado</h2>
          </div>
          <button type="button" className="id-icone" onClick={aoFechar} aria-label="Fechar" style={{ color: 'var(--id-texto-2)', fontSize: 20, lineHeight: 1 }}>✕</button>
        </div>

        <Bloco t="O que é">
          Programa da Receita Federal que certifica operadores de comércio exterior com histórico de conformidade. A certificação é
          concedida à empresa, e a formalização do pedido é <b>exclusiva do Responsável Legal</b> (com e-CPF) no Portal Único.
        </Bloco>
        <Bloco t="Para quem é a modalidade mais enxuta">
          A <b>OEA-Conformidade Essencial</b> (IN RFB nº 2.318/2026) é exclusiva de <b>comercial exportadora</b>. Dispensa o questionário
          extenso e a apresentação de evidências, e não exige visita.
        </Bloco>
        <Bloco t="O que a empresa precisa ter em dia">
          <ul style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.6 }}>
            <li><b>Certidão Negativa de Débitos (CND)</b> federal — qualquer pendência na Receita impede a emissão.</li>
            <li>Adesão ao <b>Domicílio Tributário Eletrônico (DTE)</b>.</li>
            <li><b>Escrituração contábil digital (ECD)</b>, balanço e DRE.</li>
            <li>Histórico fiscal dos <b>últimos 5 anos</b> em ordem.</li>
            <li><b>e-CPF do Responsável Legal válido</b> durante todo o processo.</li>
            <li>Um <b>ponto de contato</b> da empresa — precisa ser empregado, não prestador de serviço.</li>
          </ul>
        </Bloco>
        <Bloco t="Prazos">
          <ul style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.6 }}>
            <li><b>Antes do pedido:</b> regularize pendências com antecedência. Depois de pagar um débito, a CND pode levar alguns dias úteis para ser emitida.</li>
            <li><b>Depois de concedido:</b> <b>autoavaliação todos os anos</b> e <b>revalidação a cada 4 anos</b>.</li>
            <li><b>Sempre:</b> manter a regularidade exigida e o gerenciamento de riscos aduaneiros.</li>
          </ul>
        </Bloco>

        <div className="id-cartao" style={{ marginTop: 16, padding: '12px 14px', borderColor: 'var(--id-teal-vivo)' }}>
          <b style={{ color: 'var(--id-forte)' }}>Quer saber se a sua empresa se enquadra?</b>
          <div style={{ fontSize: 13, color: 'var(--id-texto-2)', marginTop: 3, lineHeight: 1.5 }}>
            Fale com a SoftHam: ela conduz do diagnóstico à decisão e prepara a documentação. As datas e o andamento da sua empresa são tratados no diagnóstico.
          </div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--id-texto-3)', marginTop: 12, lineHeight: 1.5 }}>
          Informação geral, baseada nas páginas do OEA da Receita Federal (atualizadas em 18/03/2026) e na IN RFB 2.318/2026. Não substitui o diagnóstico da sua empresa.
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button type="button" className="id-btn id-btn--fantasma id-btn--compacto" onClick={() => { aoDispensar(); aoFechar(); }}>Não mostrar por 14 dias</button>
          <button ref={fecharRef} type="button" className="id-btn id-btn--acao id-btn--compacto" onClick={aoFechar}>Entendi</button>
        </div>
      </div>
    </div>
  );
}

function Bloco({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ font: '700 14px var(--id-f-titulo)', color: 'var(--id-forte)' }}>{t}</div>
      <div style={{ fontSize: 13.5, color: 'var(--id-texto-2)', marginTop: 4, lineHeight: 1.55 }}>{children}</div>
    </div>
  );
}
