import '@/shared/styles/identidade.css';

// Fundo do topo (hero) da identidade nova do AduanExp — fios sedosos, grade de pontos e marca "+",
// todos ESTÁTICOS. Usa as classes de shared/styles/identidade.css; só funciona dentro de `.id-raiz`
// e de um elemento `.id-hero`.

/** Fios sedosos (coordenadas num quadro de 1366×220, esticado à largura). */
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

/** Fios + grade de pontos + marca "+" (canto superior direito). */
export const FundoHero = () => (
  <>
    <Fios />
    <div className="id-pontos" />
    <span className="id-mais" style={{ right: 46, top: 18 }} />
  </>
);
