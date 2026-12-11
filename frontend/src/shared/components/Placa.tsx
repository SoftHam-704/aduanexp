import './Placa.css';

// Placa de veículo (11/12/2026, D-10 e D-11) — componente ÚNICO do AduanExp. O cadastro não tem país: ele sai do
// FORMATO da placa, e só quando o formato permite. Fora dos quatro formatos: caixa neutra, texto como está, sem país.
// Faixa azul com o nome do país, sem bandeira; placa antiga em cinza.
const FORMATOS: { re: RegExp; pais: 'BRASIL' | 'PARAGUAY'; antiga: boolean }[] = [
  { re: /^[A-Z]{3}\d[A-Z]\d{2}$/, pais: 'BRASIL', antiga: false },   // ABC1D23
  { re: /^[A-Z]{4}\d{3}$/, pais: 'PARAGUAY', antiga: false },        // ABCD123
  { re: /^[A-Z]{3}\d{4}$/, pais: 'BRASIL', antiga: true },           // ABC-1234
  { re: /^[A-Z]{3}\d{3}$/, pais: 'PARAGUAY', antiga: true },         // ABC 123
];

export function classificarPlaca(placa: string) {
  const valor = placa.replace(/[\s-]/g, '').toUpperCase();
  const f = FORMATOS.find((x) => x.re.test(valor));
  return f ? { valor, pais: f.pais, antiga: f.antiga } : null;
}

export function Placa({ placa, uf, tamanho = 'm' }: { placa?: string | null; uf?: string | null; tamanho?: 'p' | 'm' | 'g' }) {
  const texto = (placa || '').trim();
  if (!texto) return null;
  const c = classificarPlaca(texto);
  if (!c) return <span className={`ae-placa ae-placa--${tamanho} ae-placa--neutra`} title={`Placa ${texto}`}><span className="ae-placa__cod">{texto}</span></span>;
  // A UF do cadastro só acompanha placa brasileira (dica ao passar o mouse).
  const dica = `Placa ${c.valor} · ${c.pais}${c.antiga ? ' (modelo antigo)' : ''}${c.pais === 'BRASIL' && uf?.trim() ? ` · ${uf.trim()}` : ''}`;
  return (
    <span className={`ae-placa ae-placa--${tamanho}${c.antiga ? ' ae-placa--antiga' : ''}`} role="img" aria-label={dica} title={dica}>
      <span className="ae-placa__faixa">{c.pais}</span>
      <span className="ae-placa__cod">{c.valor}</span>
    </span>
  );
}
