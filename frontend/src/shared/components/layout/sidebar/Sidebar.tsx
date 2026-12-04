import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "./sidebar.css";

/**
 * SIDEBAR PERMANENTE — versão portátil (React 18/19, zero dependências, sem Tailwind).
 *
 * Origem: o menu lateral do RepOne V2 (recados/sidebar-portavel), portado para o AduanExp em 26/11/2026.
 * Adaptações do AduanExp: (1) item/seção ATIVOS destacados pela rota; (2) seção "direta" (Hub, sem acordeão);
 * (3) marca no topo e ferramentas (tema, recarga, instalar) no rodapé, por slots; (4) o acordeão abre sozinho na
 * seção da tela atual; (5) a barra começa no topo da janela e termina acima da barra de status; (6) piso de 12px;
 * (7) o selo do assistente é configurável ("em preparo" — a IRIS ainda não responde). O que o modelo faz:
 *  · TRILHO de 64 px (padrão) que se expande empurrando o conteúdo ao passar o mouse; ou FIXO em 260 px (desmarcando "Auto-ocultar");
 *  · acordeão por seção: a altura vem do conteúdo (grid-template-rows 0fr → 1fr), sem número mágico por seção;
 *  · busca sem acento e sem caixa, que abre as seções que casam;
 *  · pontinho antes de cada subitem, seta que gira, item "em breve" apagado que não clica;
 *  · rodapé com auto-ocultar, empresa, usuário e sair; cartão opcional do assistente;
 *  · a largura atual da barra vai para a variável CSS `--sb-w` no <html>: o conteúdo usa `margin-left: var(--sb-w)`.
 */

export type SidebarItem = {
  id: string;
  label: string;
  /** Atalho de teclado, mostrado à direita do item. */
  atalho?: string;
  /** Item da tela atual (destaque). */
  ativo?: boolean;
  /** Uma linha que diz o que o item FAZ; a busca também a lê. */
  desc?: string;
  onSelect?: () => void;
  /** Item ainda não construído: aparece apagado, com "em breve", e não clica. */
  emBreve?: boolean;
};

export type SidebarSection = {
  id: string;
  label: string;
  icon: ReactNode;
  /** Cor do ícone da seção: "accent" (padrão), "neutral", "warn" ou "danger". */
  tone?: "accent" | "neutral" | "warn" | "danger";
  items: SidebarItem[];
  /** Seção sem subitens: o clique navega direto (ex.: Hub). */
  direto?: () => void;
  /** A tela atual pertence a esta seção. */
  ativa?: boolean;
};

export type SidebarUser = { name: string; role?: string; company?: string };

export type SidebarAssistant = {
  name: string;
  subtitle?: string;
  shortcut?: string;
  avatarUrl?: string;
  /** Selo ao lado do nome. Padrão "ativo"; use "em preparo" quando o motor ainda não responde. */
  status?: string;
  onOpen: () => void;
};

export type SidebarProps = {
  sections: SidebarSection[];
  user: SidebarUser;
  onLogout?: () => void;
  assistant?: SidebarAssistant;
  /** Chave do localStorage para lembrar "Auto-ocultar". */
  storageKey?: string;
  searchPlaceholder?: string;
  /** "dark" (padrão) ou "light". */
  theme?: "dark" | "light";
  /** Marca no topo (emblema + nome). Recebe se a barra está expandida. */
  renderMarca?: (expandida: boolean) => ReactNode;
  /** Ferramentas no rodapé (tema, recarga, instalar). Recebe se a barra está expandida. */
  renderFerramentas?: (expandida: boolean) => ReactNode;
};

const RAIL_W = 64;
const FULL_W = 260;

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function lerAutoOcultar(chave: string): boolean {
  try {
    return localStorage.getItem(chave) !== "false"; // padrão: ligado (trilho)
  } catch {
    return true;
  }
}

/* Ícones embutidos (os mesmos traços do lucide), para não depender de biblioteca. */
const Svg = ({ children, size = 16 }: { children: ReactNode; size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);
const IconeBusca = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
  </Svg>
);
const IconeSeta = () => (
  <Svg size={16}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);
const IconeSair = () => (
  <Svg size={14}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="m16 17 5-5-5-5" />
    <path d="M21 12H9" />
  </Svg>
);

/** `inert` pela propriedade do DOM: funciona igual no React 18 e no 19 (o atributo JSX diverge entre os dois). */
function Lista({ aberta, children }: { aberta: boolean; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (ref.current) (ref.current as HTMLUListElement & { inert: boolean }).inert = !aberta;
  }, [aberta]);
  return (
    <ul ref={ref} className="sb-list">
      {children}
    </ul>
  );
}

export function Sidebar({
  sections,
  user,
  onLogout,
  assistant,
  storageKey = "app.sidebar.auto-ocultar",
  searchPlaceholder = "Buscar…",
  theme = "dark",
  renderMarca,
  renderFerramentas,
}: SidebarProps) {
  const [autoOcultar, setAutoOcultar] = useState(() => lerAutoOcultar(storageKey));
  const [hover, setHover] = useState(false);
  const [secao, setSecao] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const expandida = !autoOcultar || hover;
  const largura = expandida ? FULL_W : RAIL_W;

  /* A largura ATUAL vira variável CSS do documento: a barra aberta EMPURRA o conteúdo, não cobre os
     formulários (pedido do dono, 04/12/2026 — como no RepOne). Sai de cena junto com a barra. */
  useEffect(() => {
    document.documentElement.style.setProperty("--sb-w", `${largura}px`);
    return () => {
      document.documentElement.style.removeProperty("--sb-w");
    };
  }, [largura]);

  const alternarAutoOcultar = (v: boolean) => {
    setAutoOcultar(v);
    setHover(false);
    setSecao(null);
    try {
      localStorage.setItem(storageKey, String(v));
    } catch {
      /* preferência é conveniência: falhar aqui não pode travar a barra */
    }
  };

  const visiveis = useMemo(() => {
    const termos = norm(q.trim()).split(/\s+/).filter(Boolean);
    return sections
      .map((sec) => ({
        sec,
        itens: sec.items.filter((item) => {
          if (!termos.length) return true;
          const palheiro = norm(`${item.label} ${item.desc ?? ""} ${sec.label}`);
          return termos.every((t) => palheiro.includes(t));
        }),
      }))
      // Seção "direta" (Hub) não tem subitens: aparece sem busca, ou quando o NOME dela casa com a busca.
      .filter((s) => (s.sec.direto ? !termos.length || termos.every((t) => norm(s.sec.label).includes(t)) : s.itens.length > 0));
  }, [q, sections]);

  const buscando = q.trim().length > 0;
  const iniciais =
    user.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join("")
      .toUpperCase() || "?";

  return (
    <aside
      aria-label="Menu lateral"
      className={`sb ${theme === "light" ? "sb--light" : ""}`}
      style={{ width: largura }}
      onMouseEnter={() => { if (autoOcultar) { setHover(true); setSecao((x) => x ?? sections.find((y) => y.ativa && !y.direto)?.id ?? null); } }}
      onMouseLeave={() => {
        if (!autoOcultar) return;
        setHover(false);
        setSecao(null);
      }}
    >
      {renderMarca && <div className={`sb-marca ${expandida ? "" : "sb-marca--rail"}`}>{renderMarca(expandida)}</div>}

      {/* busca — no trilho vira só a lupa */}
      {expandida ? (
        <label className="sb-search">
          <IconeBusca size={14} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label="Buscar no menu"
          />
        </label>
      ) : (
        <div className="sb-search-rail" aria-hidden="true">
          <IconeBusca size={16} />
        </div>
      )}

      <nav className="sb-nav">
        {visiveis.length === 0 && expandida && <p className="sb-empty">Nada encontrado para “{q}”.</p>}
        {visiveis.map(({ sec, itens }) => {
          const aberta = expandida && (buscando || secao === sec.id);
          if (sec.direto) {
            return (
              <button key={sec.id} type="button" className={`sb-section ${expandida ? "" : "sb-section--rail"} ${sec.ativa ? "is-current" : ""}`}
                title={expandida ? undefined : sec.label} onClick={sec.direto} aria-current={sec.ativa ? "page" : undefined}>
                <span className={`sb-section-icon sb-tone-${sec.tone ?? "accent"}`}>{sec.icon}</span>
                {expandida && <span className="sb-section-label">{sec.label}</span>}
              </button>
            );
          }
          return (
            <div key={sec.id}>
              <button
                type="button"
                className={`sb-section ${expandida ? "" : "sb-section--rail"} ${aberta ? "is-open" : ""} ${sec.ativa ? "is-current" : ""}`}
                aria-expanded={aberta}
                title={expandida ? undefined : sec.label}
                onClick={() => setSecao(secao === sec.id ? null : sec.id)}
              >
                <span className={`sb-section-icon sb-tone-${sec.tone ?? "accent"}`}>{sec.icon}</span>
                {expandida && (
                  <>
                    <span className="sb-section-label">{sec.label}</span>
                    <span className="sb-count">{itens.length}</span>
                    <span className={`sb-chevron ${aberta ? "is-open" : ""}`}>
                      <IconeSeta />
                    </span>
                  </>
                )}
              </button>
              {/* 0fr → 1fr: a altura vem do conteúdo */}
              <div className={`sb-collapse ${aberta ? "is-open" : ""}`}>
                <Lista aberta={aberta}>
                  {itens.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={`sb-item ${item.ativo ? "is-active" : ""}`}
                        aria-current={item.ativo ? "page" : undefined}
                        disabled={item.emBreve || !item.onSelect}
                        title={item.desc}
                        onClick={item.onSelect}
                      >
                        <span className="sb-item-label">{item.label}</span>
                        {item.atalho && <kbd className="sb-kbd">{item.atalho}</kbd>}
                        {(item.emBreve || !item.onSelect) && <span className="sb-soon">em breve</span>}
                      </button>
                    </li>
                  ))}
                </Lista>
              </div>
            </div>
          );
        })}
      </nav>

      {assistant && (
        <button
          type="button"
          className={`sb-assistant ${expandida ? "" : "sb-assistant--rail"}`}
          onClick={assistant.onOpen}
          title={assistant.shortcut ? `${assistant.name} (${assistant.shortcut})` : assistant.name}
        >
          <span className="sb-assistant-row">
            {assistant.avatarUrl ? (
              <img src={assistant.avatarUrl} alt={assistant.name} className="sb-avatar-img" />
            ) : (
              <span className="sb-avatar-img sb-avatar-fallback">{assistant.name[0]}</span>
            )}
            {expandida && (
              <>
                <span className="sb-assistant-name">{assistant.name} · {assistant.status ?? "ativo"}</span>
                {assistant.shortcut && <kbd className="sb-kbd">{assistant.shortcut}</kbd>}
              </>
            )}
          </span>
          {expandida && assistant.subtitle && <span className="sb-assistant-sub">{assistant.subtitle}</span>}
        </button>
      )}

      <footer className="sb-footer">
        {expandida && (
          <label className="sb-check">
            <input
              type="checkbox"
              checked={autoOcultar}
              onChange={(e) => alternarAutoOcultar(e.target.checked)}
            />
            <span>Auto-ocultar menu lateral</span>
          </label>
        )}
        {expandida && user.company && (
          <div className="sb-company">
            <div className="sb-company-label">Empresa</div>
            <div className="sb-company-name" title={user.company}>
              {user.company}
            </div>
          </div>
        )}
        {renderFerramentas && <div className={`sb-tools ${expandida ? "" : "sb-tools--rail"}`}>{renderFerramentas(expandida)}</div>}
        <div className={`sb-user ${expandida ? "" : "sb-user--rail"}`}>
          <div className="sb-initials" title={expandida ? undefined : `${user.name}${user.role ? ` · ${user.role}` : ""}`}>
            {iniciais}
          </div>
          {expandida && (
            <>
              <div className="sb-user-text">
                <div className="sb-user-name">{user.name}</div>
                {user.role && <div className="sb-user-role">{user.role}</div>}
              </div>
              {onLogout && (
                <button type="button" className="sb-logout" onClick={onLogout} title="Sair" aria-label="Sair">
                  <IconeSair />
                </button>
              )}
            </>
          )}
        </div>
      </footer>
    </aside>
  );
}

export default Sidebar;
