import { useEffect, useRef } from 'react';
import '@/shared/styles/identidade.css';

// ════════════════════════════════════════════════════════════════════════════════════════════
// IRIS — a superfície visual, trazida para dentro do AduanExp.
//
// ── POR QUE NATIVA, E NÃO O PACOTE ──────────────────────────────────────────────────────────
// O SDK (`@softham/iris-ui`, em E:\Sistemas_ia\Iris-plataform-sdk) foi dado como FRACASSADO
// pelo dono em 22/08/2026, depois de um mês de tentativas. Pendurar uma dependência morta —
// que ainda arrastaria `framer-motion` — para desenhar uma casca não se paga.
// O que veio de lá é o que interessa e não se reinventa: a IDENTIDADE (paleta, avatar, o modal
// centralizado com ar de autoridade) e os COMPORTAMENTOS de acessibilidade que o recado da
// frota mandou não reimplementar torto — véu, Esc, clique-fora, aria-modal, rolagem travada e
// devolução de foco. Estão todos aqui, em CSS puro.
//
// ── A REGRA DO DONO (18/08/2026, textual) ───────────────────────────────────────────────────
//   "A IRIS não deve ser uma aba do próprio sistema (embora faça parte). Ela deve abrir sempre
//    como um modal exclusivo — dando ar de que é autoridade —, sempre centralizado ao form
//    principal da aplicação."
//
// ── O MOTOR ESTÁ DESLIGADO, E A TELA DIZ ISSO ───────────────────────────────────────────────
// Missão desta entrega: só a cara. O motor liga em outra oportunidade.
// Por isso o campo de intenção vem DESABILITADO e há um aviso explícito. Uma IRIS bonita que
// aceita pergunta e não responde seria o botão morto de novo — só que com véu e animação, o que
// piora a decepção em vez de reduzi-la. Enquanto não responde, ela avisa que não responde.
// ════════════════════════════════════════════════════════════════════════════════════════════

/** Paleta da IRIS. 11/12/2026: fundos, vidro, textos e letra passaram para a identidade do AduanExp (os tokens
 *  `--id-*` chegam pela classe `id-raiz` no painel); o verde-água dela e o âmbar de "desconectada" ficam. */
const IRIS = {
  abyss: 'var(--id-abismo)',
  deep: 'var(--id-cartao)',
  lumina: '#7fd4c1',          // verde-água — a cor viva dela
  aureole: '#8fb8e8',         // azul do halo
  ember: 'var(--id-aviso)',
  inkHi: '#ffffff',
  inkLo: 'var(--id-texto)',
  inkGhost: 'var(--id-texto-2)',
  glass: 'rgba(91, 150, 156, 0.1)',
  glassStrong: 'rgba(91, 150, 156, 0.18)',
  glassEdge: 'var(--id-borda)',
  display: 'var(--id-f-titulo)',
  body: 'var(--id-f-texto)',
};

export function IrisModal({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const painel = useRef<HTMLDivElement>(null);
  const focoAnterior = useRef<Element | null>(null);

  useEffect(() => {
    if (!aberto) return;

    // Devolver o foco a quem abriu é acessibilidade básica — e é o tipo de coisa que cada
    // produto implementaria diferente, ou não implementaria.
    focoAnterior.current = document.activeElement;
    painel.current?.focus();

    // Trava a rolagem do hospedeiro: rolar o sistema atrás de um modal "exclusivo" desmancha
    // exatamente a autoridade que ele existe para dar.
    const overflowAntes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const aoTeclar = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      document.body.style.overflow = overflowAntes;
      (focoAnterior.current as HTMLElement | null)?.focus?.();
    };
  }, [aberto, aoFechar]);

  if (!aberto) return null;

  return (
    <>
      <style>{CSS_IRIS}</style>
      {/* z-index altíssimo de propósito: precisa cobrir menus, modais de documento e o
          cabeçalho do hospedeiro. */}
      <div
        className="iris-veu"
        onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}
      >
        <div
          ref={painel}
          className="id-raiz iris-painel"
          role="dialog"
          aria-modal="true"
          aria-label="IRIS"
          tabIndex={-1}
        >
          <button type="button" className="iris-fechar" onClick={aoFechar} aria-label="Fechar a IRIS">✕</button>

          <div className="iris-corpo">
            {/* ── A personagem: identidade, não mensagem ── */}
            <div className="iris-avatar-wrap">
              <div className="iris-halo" />
              <div className="iris-frame">
                <img src="/iris-avatar.png" alt="IRIS" className="iris-img" draggable={false} />
                <span className="iris-status" title="Motor desconectado" />
              </div>
            </div>

            <h2 className="iris-nome">IRIS</h2>
            <p className="iris-sub">Inteligência de Rotinas, Insights e Suporte · AduanExp</p>

            {/* ── O campo de intenção — desabilitado enquanto o motor não liga ── */}
            <div className="iris-campo">
              <input
                className="iris-input"
                placeholder="A IRIS ainda não está conectada…"
                disabled
                aria-describedby="iris-aviso"
              />
              <button type="button" className="iris-enviar" disabled aria-hidden="true">↵</button>
            </div>

            <div id="iris-aviso" className="iris-aviso">
              <strong>Motor desconectado.</strong> Esta é a superfície da IRIS — a cara dela já vive
              aqui, com o mesmo desenho de toda a frota SoftHam. O que responde ainda não foi ligado.
            </div>

            <div className="iris-rodape">
              <span className="iris-tecla"><kbd>Ctrl</kbd> + <kbd>K</kbd></span>
              <span>abre e fecha a IRIS de qualquer tela</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

const CSS_IRIS = `
.iris-veu {
  position: fixed; inset: 0; z-index: 2147483000;
  display: grid; place-items: center;
  padding: clamp(12px, 3vh, 48px);
  /* O escurecimento é o que dá autoridade: o sistema continua visível atrás, e desfocado —
     presente, porém em segundo plano. */
  background: rgba(1, 8, 9, 0.72);
  backdrop-filter: blur(10px) saturate(0.9);
  -webkit-backdrop-filter: blur(10px) saturate(0.9);
  animation: iris-entra 180ms ease-out;
}
@keyframes iris-entra { from { opacity: 0 } to { opacity: 1 } }

.id-raiz.iris-painel {
  position: relative;
  width: min(560px, 100%); max-height: min(760px, 100%);
  overflow: auto;
  border: 1px solid ${IRIS.glassEdge};
  border-radius: 28px;
  background:
    radial-gradient(120% 80% at 50% -10%, rgba(1,125,151,.24), transparent 60%),
    linear-gradient(180deg, ${IRIS.deep}, ${IRIS.abyss});
  box-shadow: 0 0 0 1px rgba(0,0,0,.5), 0 40px 120px -30px rgba(0,0,0,.9);
  color: ${IRIS.inkLo};
  font-family: ${IRIS.body};
  animation: iris-sobe 420ms cubic-bezier(.22,1,.36,1);
}
@keyframes iris-sobe { from { opacity:0; transform: translateY(14px) scale(.985) } to { opacity:1; transform:none } }
.iris-painel:focus { outline: none }

.iris-fechar {
  position: absolute; top: 14px; right: 16px; z-index: 10;
  width: 34px; height: 34px; display: grid; place-items: center;
  border: 1px solid ${IRIS.glassEdge}; border-radius: 999px;
  background: ${IRIS.glass}; color: ${IRIS.inkGhost};
  font-size: 15px; line-height: 1; cursor: pointer;
}
.iris-fechar:hover { color: ${IRIS.inkHi}; background: ${IRIS.glassStrong} }
.iris-fechar:focus-visible { outline: 2px solid ${IRIS.inkGhost}; outline-offset: 2px }

.iris-corpo { padding: 42px 34px 28px; display: flex; flex-direction: column; align-items: center; text-align: center }

.iris-avatar-wrap { position: relative; display: grid; place-items: center; margin-bottom: 14px }
.iris-halo {
  position: absolute; width: 148px; height: 148px; border-radius: 50%;
  background: radial-gradient(circle, rgba(127,212,193,.28), transparent 68%);
  filter: blur(6px);
  animation: iris-respira 9s ease-in-out infinite;
}
@keyframes iris-respira { 0%,100% { transform: scale(1); opacity:.75 } 50% { transform: scale(1.09); opacity:1 } }
.iris-frame {
  position: relative; width: 104px; height: 104px; border-radius: 50%;
  overflow: hidden; border: 2px solid rgba(127,212,193,.65);
  box-shadow: 0 0 26px -6px rgba(127,212,193,.55);
}
.iris-img { width: 100%; height: 100%; object-fit: cover; display: block }
/* Âmbar, não verde: verde diria ONLINE, e ela não está. A cor não pode prometer o que a
   mensagem desmente. */
.iris-status {
  position: absolute; bottom: 5px; right: 5px; width: 13px; height: 13px; border-radius: 50%;
  background: ${IRIS.ember}; border: 2px solid ${IRIS.abyss}; box-shadow: 0 0 8px ${IRIS.ember};
}

.iris-nome {
  margin: 4px 0 2px; font-family: ${IRIS.display}; font-weight: 700;
  font-size: 30px; letter-spacing: .16em; color: ${IRIS.inkHi};
  background: linear-gradient(180deg, #fff, ${IRIS.aureole});
  -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
}
.iris-sub { margin: 0 0 22px; font-size: 12px; letter-spacing: .04em; color: ${IRIS.inkGhost}; opacity: .85 }

.iris-campo {
  width: 100%; display: flex; align-items: center; gap: 8px;
  border: 1px solid ${IRIS.glassEdge}; border-radius: 999px;
  background: ${IRIS.glass}; padding: 6px 6px 6px 18px; opacity: .6;
}
.iris-input {
  flex: 1; min-width: 0; background: none; border: none; outline: none;
  color: ${IRIS.inkLo}; font-family: ${IRIS.body}; font-size: 13.5px; padding: 9px 0;
}
.iris-input::placeholder { color: ${IRIS.inkGhost}; opacity: .7 }
.iris-input:disabled { cursor: not-allowed }
.iris-enviar {
  width: 34px; height: 34px; flex: none; border-radius: 999px; border: 1px solid ${IRIS.glassEdge};
  background: ${IRIS.glassStrong}; color: ${IRIS.inkGhost}; cursor: not-allowed; font-size: 14px;
}

.iris-aviso {
  margin-top: 16px; padding: 12px 16px; border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--id-aviso) 30%, transparent); background: color-mix(in srgb, var(--id-aviso) 8%, transparent);
  color: ${IRIS.inkLo}; font-size: 12.5px; line-height: 1.6; text-align: left;
}
.iris-aviso strong { color: ${IRIS.ember} }

.iris-rodape {
  margin-top: 20px; display: flex; align-items: center; gap: 8px;
  font-size: 12px; color: ${IRIS.inkGhost}; opacity: .7;
}
.iris-tecla { display: inline-flex; gap: 4px; align-items: center }
.iris-rodape kbd {
  font-family: ${IRIS.body}; font-size: 12px; padding: 2px 6px; border-radius: 6px;
  border: 1px solid ${IRIS.glassEdge}; background: ${IRIS.glass}; color: ${IRIS.inkLo};
}

@media (prefers-reduced-motion: reduce) {
  .iris-veu, .id-raiz.iris-painel { animation: none }
  .iris-halo { animation: none }
}
`;
