import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * SELECT COM BUSCA — para listas que não cabem num `<select>`.
 *
 * Motivo (31/08/2026, pedido do dono com a Cosmos na tela): o cadastro dela tem **167
 * fornecedores** e **719 veículos**. Num `<select>` nativo isso vira rolagem infinita, e o
 * operador acaba escolhendo pelo que está perto do cursor em vez do que ele quer — que é
 * exatamente como se erra o CNPJ do fornecedor num memorando.
 *
 * O que faz: digita, filtra, escolhe. Teclado completo (↑ ↓ Enter Esc), porque quem cadastra
 * em série não larga o teclado para pegar o mouse.
 *
 * ── DECISÕES ────────────────────────────────────────────────────────────────────────────────
 * · A busca é SEM ACENTO e por PEDAÇO no meio da palavra. "ceramica" acha "CERÂMICA", e
 *   "1234" acha a placa "ABC1234" — quem procura placa lembra dos números, não do prefixo.
 * · Filtra também pelo `detalhe` (CNPJ, UF, situação de estoque): o operador costuma ter o
 *   documento na mão, não a razão social exata.
 * · O valor escolhido some do campo de digitação e vira TEXTO FIRME. Deixar o texto editável
 *   depois de escolher faz o usuário achar que alterou algo que não alterou.
 * · Sem dependência nova: é `<input>` + lista. `<datalist>` seria menos código, mas não
 *   permite mostrar detalhe por linha nem estilizar, e no Firefox filtra só por prefixo.
 */

export interface OpcaoBusca {
  valor: string;
  rotulo: string;
  detalhe?: string;   // 2ª linha: CNPJ, UF, situação — entra na busca também
}

/** Sem acento, sem caixa, sem pontuação: "CERÂMICA S/A" e "ceramica sa" batem. */
function normalizar(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')   // tira os diacriticos separados pelo NFD
    .toLowerCase().replace(/[^a-z0-9]+/g, '');
}

export function SelectBusca({
  opcoes, valor, aoEscolher, placeholder = 'digite para buscar…', obrigatorio, desabilitado, estilo,
}: {
  opcoes: OpcaoBusca[];
  valor: string;
  aoEscolher: (v: string) => void;
  placeholder?: string;
  obrigatorio?: boolean;
  desabilitado?: boolean;
  estilo?: React.CSSProperties;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [idx, setIdx] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);

  const escolhida = useMemo(() => opcoes.find((o) => o.valor === valor), [opcoes, valor]);

  const filtradas = useMemo(() => {
    const q = normalizar(busca);
    if (!q) return opcoes;
    return opcoes.filter((o) => normalizar(o.rotulo).includes(q) || normalizar(o.detalhe).includes(q));
  }, [opcoes, busca]);

  // Clique fora fecha e descarta a digitação — não deixa texto órfão sugerindo seleção.
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) { setAberto(false); setBusca(''); }
    };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);

  // Mantém o item destacado visível quando se navega pelo teclado numa lista de 719.
  useEffect(() => {
    const el = listaRef.current?.children[idx] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [idx]);

  function escolher(o: OpcaoBusca) { aoEscolher(o.valor); setAberto(false); setBusca(''); }

  function aoTeclar(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, filtradas.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') {
      // preventDefault SEMPRE que a lista está aberta: sem isto o Enter de "escolher" envia o
      // formulário junto e cria o registro com a seleção que o usuário ainda ia conferir.
      e.preventDefault();
      if (filtradas[idx]) escolher(filtradas[idx]);
    } else if (e.key === 'Escape') { if (aberto) e.preventDefault(); setAberto(false); setBusca(''); }
  }

  return (
    <div ref={caixa} style={{ position: 'relative' }}>
      <div
        // preventDefault pelo mesmo motivo do item da lista: dentro de um <label> o clique
        // nativo é redirecionado para o input, e o campo abria e fechava no mesmo gesto.
        onMouseDown={(e) => { if (!desabilitado) { e.preventDefault(); setAberto(true); setIdx(0); } }}
        style={{ ...estilo, cursor: desabilitado ? 'not-allowed' : 'text', opacity: desabilitado ? .6 : 1,
                 display: 'flex', alignItems: 'center', gap: 6 }}
      >
        {aberto ? (
          <input
            autoFocus value={busca} placeholder={placeholder}
            onChange={(e) => { setBusca(e.target.value); setIdx(0); }}
            onKeyDown={aoTeclar}
            style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent',
                     color: 'inherit', font: 'inherit' }}
          />
        ) : (
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                         opacity: escolhida ? 1 : .55 }}>
            {escolhida ? escolhida.rotulo : (placeholder || '—')}
          </span>
        )}
        {/* Limpar só aparece quando há o que limpar E o campo não é obrigatório. */}
        {escolhida && !obrigatorio && !desabilitado && (
          <button type="button"
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); aoEscolher(''); }}
            title="limpar"
            style={{ border: 'none', background: 'transparent', color: 'inherit', opacity: .5, cursor: 'pointer', padding: 0, fontSize: 15, lineHeight: 1 }}>×</button>
        )}
        <span style={{ opacity: .45, fontSize: 10 }}>▾</span>
      </div>

      {aberto && (
        <div ref={listaRef} role="listbox"
          style={{ position: 'absolute', zIndex: 50, top: 'calc(100% + 4px)', left: 0, right: 0,
                   maxHeight: 260, overflowY: 'auto', background: '#16202C',
                   border: '1px solid rgba(255,255,255,.16)', borderRadius: 8,
                   boxShadow: '0 12px 32px -8px rgba(0,0,0,.7)' }}>
          {filtradas.length === 0 && (
            <div style={{ padding: '10px 12px', fontSize: 12.5, color: 'rgba(255,255,255,.5)' }}>
              Nada encontrado para “{busca}”.
            </div>
          )}
          {filtradas.map((o, i) => (
            <div key={o.valor} role="option" aria-selected={i === idx}
              onMouseEnter={() => setIdx(i)}
              // ── POR QUE `onMouseDown` E NÃO `onClick` (02/09/2026) ──────────────────────
              // O campo costuma ficar dentro de um <label> (43 deles nesta tela). Um <label>
              // sem `htmlFor` redireciona o clique para o PRIMEIRO controle interno — que aqui
              // é o input de busca. Resultado: clicar num item da lista devolvia o foco ao
              // input e a escolha não "pegava"; a placa aparecia e não entrava.
              // `mousedown` acontece ANTES desse redirecionamento, e o preventDefault corta o
              // comportamento nativo do label. O componente passa a funcionar dentro ou fora
              // de <label> — quem o usa não deveria precisar saber disto.
              onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); escolher(o); }}
              style={{ padding: '7px 12px', cursor: 'pointer', fontSize: 13,
                       background: i === idx ? 'rgba(255,210,0,.14)' : 'transparent',
                       borderLeft: `2px solid ${o.valor === valor ? '#FFD200' : 'transparent'}` }}>
              <div style={{ color: '#E9EFF6', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.rotulo}</div>
              {o.detalhe && <div style={{ fontSize: 11, color: 'rgba(255,255,255,.45)' }}>{o.detalhe}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
