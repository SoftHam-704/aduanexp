import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Routes, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/shared/stores/useAuthStore';
import { useAbasStore, MAX_ABAS, PAINEL, type Aba } from '@/shared/stores/useAbasStore';
import { GROUPS } from '../BarraLateral';
import { AbaAtivaContext } from './abaAtiva';
import { useNaoSalvo } from './useNaoSalvo';
import { useAtalhos } from '../atalhos/useAtalhos';
import { AjudaAtalhos } from '../atalhos/AjudaAtalhos';
import './abas.css';

/** Qual TELA é este endereço. Os cinco relatórios são uma tela só. */
const telaDe = (caminho: string) => {
  const p = caminho.replace(/\/+$/, '') || '/';
  return p === '/relatorios' || p.startsWith('/relatorios/') ? '/relatorios' : p;
};

const tituloDe = (tela: string): string | null => {
  if (tela === '/') return PAINEL.titulo;
  if (tela === '/relatorios') return 'Relatórios';
  if (tela === '/financeiro') return 'Financeiro';
  for (const g of GROUPS) { const it = g.items.find((i) => i.to === tela); if (it) return it.label; }
  return null;   // endereço fora do menu: não vira aba
};

/** Barra de abas + as telas abertas. Cada tela continua MONTADA, só escondida: filtro, rolagem e
 *  formulário pela metade ficam como o operador deixou. `children` = as <Route> do sistema. */
export function AreaDeAbas({ children }: { children: ReactNode }) {
  const local = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const dono = user ? `${user.schema}:${user.id}` : '';
  const { dono: donoSalvo, abas: salvas, reiniciar, abrir, fechar, mover } = useAbasStore();
  const abas = donoSalvo === dono ? salvas : [PAINEL];

  const tela = telaDe(local.pathname);
  const titulo = tituloDe(tela);
  const url = local.pathname + local.search;

  const anterior = useRef<string | null>(null);
  const [visitadas, setVisitadas] = useState<string[]>([]);      // só monta a tela quando ela é aberta (F5 não dispara 8 telas)
  const [versao, setVersao] = useState<Record<string, number>>({});
  const [aviso, setAviso] = useState('');
  const [arrastando, setArrastando] = useState<string | null>(null);
  const { anotar, temNaoSalvo, esquecer } = useNaoSalvo(tela);

  useLayoutEffect(() => {
    if (useAbasStore.getState().dono !== dono) { reiniciar(dono); abas.forEach((a) => esquecer(a.id)); }
    if (!titulo) return;
    const lista = useAbasStore.getState().abas;
    const aberta = lista.find((a) => a.id === tela);
    if (!aberta && lista.length >= MAX_ABAS) {
      // Nunca fechar sozinho a aba de ninguém (pode ter trabalho não salvo): recusa e avisa.
      setAviso(`Limite de ${MAX_ABAS} abas. Feche uma para abrir "${titulo}".`);
      navigate(lista.find((a) => a.id === anterior.current)?.url ?? '/', { replace: true });
      return;
    }
    const chegando = anterior.current !== tela;
    anterior.current = tela;
    if (chegando && aberta && visitadas.includes(tela) && aberta.url !== url) {
      // Voltou pelo menu (endereço "limpo"): devolve a aba como estava.
      if (!local.search && aberta.url.split('?')[0] === local.pathname) { navigate(aberta.url, { replace: true }); return; }
      // Chegou com parâmetros novos (ex.: atalho do Painel para o Mapa): a tela recomeça com eles.
      if (local.search) setVersao((v) => ({ ...v, [tela]: (v[tela] ?? 0) + 1 }));
    }
    abrir({ id: tela, url, titulo });
    setVisitadas((v) => (v.includes(tela) ? v : [...v, tela]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, dono]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(''), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  function fecharAba(a: Aba) {
    if (temNaoSalvo(a.id) && !window.confirm(`Há um formulário aberto em "${a.titulo}" com dados digitados.

Se fechar a aba, o que não foi salvo se perde. Fechar mesmo assim?`)) return;
    esquecer(a.id);
    const i = abas.findIndex((x) => x.id === a.id);
    fechar(a.id);
    setVisitadas((v) => v.filter((x) => x !== a.id));
    if (a.id === tela) { anterior.current = null; navigate((abas[i + 1] ?? abas[i - 1] ?? PAINEL).url); }
  }

  const [ajuda, setAjuda] = useState(false);
  useAtalhos({
    irPara: (to) => { setAjuda(false); navigate(to); },
    irParaAba: (i) => { if (abas[i]) { setAjuda(false); navigate(abas[i].url); } },
    fecharAba: () => { const a = abas.find((x) => x.id === tela); if (a && a.id !== PAINEL.id) fecharAba(a); },   // Ctrl+W é do navegador
    ajuda: () => setAjuda((v) => !v),
    digitado: (raiz) => temNaoSalvo(tela, raiz),
  });

  return (
    <>
      <div className="id-raiz" style={{ display: 'contents' }}>
        <div className="abas" role="tablist" aria-label="Telas abertas">
          {abas.map((a, i) => (
            <div key={a.id} className={`aba${a.id === tela ? ' aba--ativa' : ''}${a.id === arrastando ? ' aba--arrastando' : ''}`}
              draggable={a.id !== PAINEL.id}
              onDragStart={(e) => { setArrastando(a.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', a.id); }}
              onDragOver={(e) => { if (arrastando) { e.preventDefault(); mover(arrastando, a.id); } }}
              onDrop={(e) => e.preventDefault()}
              onDragEnd={() => setArrastando(null)}>
              <button type="button" role="tab" aria-selected={a.id === tela} className="aba__nome" title={`${a.titulo} (Alt+${i + 1})`} onClick={() => navigate(a.url)}>{a.titulo}</button>
              {a.id !== PAINEL.id && <button type="button" className="aba__x" aria-label={`Fechar ${a.titulo}`} title="Fechar (Alt+W)" onClick={() => fecharAba(a)}>×</button>}
            </div>
          ))}
          {aviso && <div className="abas__aviso" role="alert">{aviso}</div>}
        </div>
      </div>
      {ajuda && <AjudaAtalhos aoFechar={() => setAjuda(false)} />}
      <div className="telas">
        {abas.filter((a) => a.id === tela || visitadas.includes(a.id)).map((a) => {
          const ativa = a.id === tela;
          return (
            // `visibility` (e não `display:none`) preserva a rolagem de cada tela escondida.
            <div key={`${a.id}#${versao[a.id] ?? 0}`} className={`tela${ativa ? '' : ' tela--oculta'}`}
              onInputCapture={(e) => anotar(a.id, e)} onChangeCapture={(e) => anotar(a.id, e)}>
              <AbaAtivaContext.Provider value={ativa}>
                {visitadas.includes(a.id) && <Routes location={ativa ? url : a.url}>{children}</Routes>}
              </AbaAtivaContext.Provider>
            </div>
          );
        })}
        {!titulo && <div className="tela"><Routes>{children}</Routes></div>}
      </div>
    </>
  );
}
