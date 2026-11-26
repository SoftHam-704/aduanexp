/**
 * Foto de fundo do cabeçalho das telas (padrão RepOne v2, 26/11/2026): foto escura da rotina + degradê por cima
 * para o texto ler bem. Vai como 1º filho de um cabeçalho `position: relative; overflow: hidden`.
 * Fotos geradas no contexto de cada rotina (nano banana) em /public/cadastros-hero/ — 1920×476 webp.
 *
 * tom 'navy'  → telas do tema navy (cadastros, MIC, CRT)
 * tom 'abismo' → telas da identidade petróleo (.id-raiz: Processos, DU-E)
 */
export function FotoHero({ img, tom = 'navy', forte }: { img: string; tom?: 'navy' | 'abismo'; /** cabeçalho baixo com texto/KPIs à direita */ forte?: boolean }) {
  const c = tom === 'abismo' ? '4,17,19' : '6,36,60';
  // escurece de baixo para cima (onde fica o texto) e da esquerda para a direita (título à esquerda, foto à direita)
  const veu = `linear-gradient(to top, rgba(${c},.94) 0%, rgba(${c},.62) 50%, rgba(${c},.3) 100%), `
    + `linear-gradient(90deg, rgba(${c},.82) 0%, rgba(${c},.45) 45%, rgba(${c},0) 75%)`
    + (forte ? `, linear-gradient(rgba(${c},.45), rgba(${c},.45))` : '');
  return (
    <>
      <img src={`/cadastros-hero/${img}`} alt="" aria-hidden
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center', pointerEvents: 'none' }} />
      <div aria-hidden style={{ position: 'absolute', inset: 0, background: veu, pointerEvents: 'none' }} />
    </>
  );
}
