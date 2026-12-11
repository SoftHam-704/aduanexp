import { useIris } from './useIris';

// ════════════════════════════════════════════════════════════════════════════════════════════
// O acesso à IRIS no cabeçalho — o rosto dela, não um botão com o nome dela.
//
// Troca pedida pelo dono em 22/08/2026. Faz sentido além do gosto: no cabeçalho todo o resto é
// função ("Instalar", tema, recarga, sair). Ela não é função, é presença — e presença se
// reconhece por rosto, do mesmo jeito que ninguém lê o nome no crachá de quem já conhece.
//
// O anel verde-água e o brilho são os mesmos do modal: quem clica no rosto pequeno reencontra
// o mesmo rosto grande, e a transição não parece troca de assunto.
//
// ── O HINT DO ATALHO (pedido do dono, mesma data) ───────────────────────────────────────────
// A dica fica VISÍVEL, não só no `title`. Tooltip do navegador exige passar o mouse e esperar
// — quem já sabe que existe não precisa dela, e quem não sabe nunca vai parar em cima para
// descobrir. Atalho que ninguém descobre é atalho que não existe.
// Discreto de propósito: some no ruído do cabeçalho até você procurar, e acende no hover.
//
// ⚠️ O ponto de status é ÂMBAR enquanto o motor não liga — igual ao do modal. Verde diria
// "online" e ela não está. O cabeçalho não pode prometer o que o painel desmente.
// ════════════════════════════════════════════════════════════════════════════════════════════

/** Mac usa ⌘; o resto do mundo usa Ctrl. O `useAtalhoIris` aceita os dois (ctrlKey||metaKey),
 *  então a dica precisa mostrar o que ESTA máquina usa — dica errada é pior que dica nenhuma. */
const ehMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');
const TECLA = ehMac ? '⌘K' : 'Ctrl K';

export function IrisButton() {
  const abrir = useIris((s) => s.abrir);
  return (
    <>
      <style>{CSS_BOTAO}</style>
      <button
        type="button"
        className="iris-btn"
        onClick={abrir}
        title={`IRIS · ${ehMac ? '⌘' : 'Ctrl'}+K`}
        aria-label={`Abrir a IRIS. Atalho ${ehMac ? 'Command' : 'Control'} K`}
      >
        <span className="iris-btn-face">
          <span className="iris-btn-halo" aria-hidden="true" />
          <img src="/iris-avatar.png" alt="" className="iris-btn-img" draggable={false} />
          <span className="iris-btn-status" aria-hidden="true" />
        </span>
        <kbd className="iris-btn-kbd" aria-hidden="true">{TECLA}</kbd>
      </button>
    </>
  );
}

const CSS_BOTAO = `
.iris-btn {
  display: flex; align-items: center; gap: 7px; flex: none;
  padding: 3px 9px 3px 3px; border-radius: 999px; cursor: pointer;
  border: 1px solid rgba(127, 212, 193, .28);
  background: rgba(127, 212, 193, .07);
  transition: transform 160ms cubic-bezier(.22,1,.36,1), background 160ms ease, border-color 160ms ease;
}
.iris-btn:hover {
  transform: translateY(-1px);
  border-color: rgba(127, 212, 193, .6);
  background: rgba(127, 212, 193, .13);
}
.iris-btn:active { transform: none }
.iris-btn:focus-visible { outline: 2px solid #7fd4c1; outline-offset: 3px }

.iris-btn-face {
  position: relative; width: 34px; height: 34px; flex: none;
  display: grid; place-items: center; border-radius: 50%;
  border: 1.5px solid rgba(127, 212, 193, .55);
  background: #0c1214;
  box-shadow: 0 0 12px -4px rgba(127, 212, 193, .5);
  transition: border-color 160ms ease, box-shadow 160ms ease;
}
.iris-btn:hover .iris-btn-face {
  border-color: rgba(127, 212, 193, .95);
  box-shadow: 0 0 20px -3px rgba(127, 212, 193, .75);
}

.iris-btn-img {
  width: 100%; height: 100%; border-radius: 50%;
  object-fit: cover; display: block; position: relative; z-index: 1;
}

/* A mesma respiração de 9s do modal — devagar o bastante para ser presença, não animação. */
.iris-btn-halo {
  position: absolute; inset: -5px; border-radius: 50%;
  background: radial-gradient(circle, rgba(127,212,193,.32), transparent 68%);
  animation: iris-btn-respira 9s ease-in-out infinite;
  pointer-events: none;
}
@keyframes iris-btn-respira {
  0%, 100% { transform: scale(1);    opacity: .6 }
  50%      { transform: scale(1.14); opacity: 1  }
}

.iris-btn-status {
  position: absolute; bottom: -1px; right: -1px; z-index: 2;
  width: 10px; height: 10px; border-radius: 50%;
  background: #e0b184;                 /* âmbar: motor desconectado */
  border: 2px solid var(--id-abismo, #041113); /* recorta contra o cabeçalho */
  box-shadow: 0 0 6px rgba(224,177,132,.9);
}

/* A dica. Discreta parada, legível no hover — ensina sem gritar. */
.iris-btn-kbd {
  font-family: 'JetBrains Mono Variable', ui-monospace, monospace;
  font-size: 12px; letter-spacing: .04em; white-space: nowrap;
  color: rgba(215, 225, 236, .55);
  padding: 2px 6px; border-radius: 6px;
  border: 1px solid rgba(168, 208, 246, .16);
  background: rgba(148, 190, 233, .07);
  transition: color 160ms ease, border-color 160ms ease;
}
.iris-btn:hover .iris-btn-kbd {
  color: #7fd4c1;
  border-color: rgba(127, 212, 193, .45);
}

@media (prefers-reduced-motion: reduce) {
  .iris-btn-halo { animation: none }
  .iris-btn, .iris-btn-face, .iris-btn-kbd { transition: none }
}
/* Telas estreitas: o rosto basta, a dica sai — atalho de teclado não serve em toque mesmo. */
@media (max-width: 880px) {
  .iris-btn-kbd { display: none }
  .iris-btn { padding: 3px }
}
`;
