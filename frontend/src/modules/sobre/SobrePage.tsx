/**
 * SoftHam — Página Sobre (versão portável)
 *
 * Componente React puro, agnóstico de roteador (React Router, TanStack, Next).
 * Wrapper de rota fica por conta do app receptor — ver SKILL.md.
 *
 * ASSETS ESPERADOS em src/assets/sobre/ (nomes exatos):
 *   - softham-logo.png     ← oficial (vem junto com a skill; NÃO SUBSTITUIR)
 *   - logo-repone.png
 *   - logo-aduanexp.png
 *   - logo-salesspot.png
 *   - logo-4graficas.png
 *   - logo-customerscrm.png
 *   - logo-meudfe.png
 *   - logo-parking.png
 *   - logo-quickcash.png
 *   - logo-studentapp.png
 *   - logo-tyrescontrol.png
 *
 * FONTES esperadas (adicionar no <head> se ainda não existirem):
 *   Syne (700, 800), JetBrains Mono (400, 500), Inter (300, 400, 500, 700)
 *
 * Se seu bundler não suportar `import x from './foo.png'` como URL string,
 * troca os imports abaixo por `new URL(...)` ou string literal do caminho público.
 */

import { useState } from "react";
import { useSobreStore } from "@/shared/stores/useSobreStore";
import softhamLogo from "@/assets/sobre/softham-logo.svg";
import logoRepOne from "@/assets/sobre/logo-repone.svg";
import logoAduanexp from "@/assets/sobre/logo-aduanexp.svg";
import logoSalesSpot from "@/assets/sobre/logo-salesspot.svg";
import logo4Graficas from "@/assets/sobre/logo-4graficas.svg";
import logoCustomersCRM from "@/assets/sobre/logo-customerscrm.svg";
import logoMeuDFe from "@/assets/sobre/logo-meudfe.svg";
import logoParking from "@/assets/sobre/logo-parking.svg";
import logoQuickCash from "@/assets/sobre/logo-quickcash.svg";
import logoStudentApp from "@/assets/sobre/logo-studentapp.svg";
import logoTyresControl from "@/assets/sobre/logo-tyrescontrol.svg";
import "./sobre.css";

const produtos = [
  { src: logoRepOne, name: "RepOne" },
  { src: logoAduanexp, name: "Aduanexp" },
  { src: logoSalesSpot, name: "SalesSpot" },
  { src: logo4Graficas, name: "4Gráficas" },
  { src: logoCustomersCRM, name: "Customers CRM" },
  { src: logoMeuDFe, name: "meuDFe" },
  { src: logoParking, name: "Parking" },
  { src: logoQuickCash, name: "QuickCash" },
  { src: logoStudentApp, name: "Student app" },
  { src: logoTyresControl, name: "Tyres Control" },
];

export function SobrePage() {
  const [full, setFull] = useState(false);
  const close = () => useSobreStore.getState().setOpen(false);
  return (
    <div className="sobre-overlay">
      <div className={`sobre-modal${full ? " sobre-modal--full" : ""}`}>
        <div className="sobre-controls">
          <button className="sobre-ctrl" onClick={() => setFull((f) => !f)} title="Tela cheia" aria-label="Tela cheia">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" /></svg>
          </button>
          <button className="sobre-ctrl" onClick={close} title="Fechar" aria-label="Fechar">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
        <div className="sobre-scroll">
    <div className="sh-root">
      {/* Fixed logo mark */}
      <a href="#topo" className="sh-mark" aria-label="SoftHam">
        <img src={softhamLogo} alt="SoftHam" />
      </a>

      {/* Top nav bar */}
      <header className="sh-nav" id="topo">
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {/* window.history.back() em vez de useNavigate(-1) — este componente é agnóstico de
              roteador (ver topo do arquivo); troque por navigate(-1) se o app receptor usa
              React Router e quiser integração mais idiomática. */}
          <button
            onClick={close}
            className="sh-mono sh-back"
            style={{ background: "none", border: "none", cursor: "pointer", padding: 0, display: "flex", alignItems: "center", gap: 6 }}
          >
            ← Voltar ao sistema
          </button>
          <span className="sh-mono">SoftHam / Sobre</span>
        </div>
        <nav>
          <a href="#historia">História</a>
          <a href="#pilares">Pilares</a>
          <a href="#numeros">Números</a>
          <a href="#produtos">Produtos</a>
          <a href="#sistemas">Sistemas</a>
        </nav>
        <span className="sh-mono sh-nav-year">EST. 1989</span>
      </header>

      {/* HERO */}
      <section className="sh-hero" id="historia">
        <div className="sh-hero-inner">
          <h2 className="sh-eyebrow">NOSSA HISTÓRIA</h2>
          <h1 className="sh-h1">
            LEGADO EM
            <br />
            <span className="sh-outline">EVOLUÇÃO.</span>
          </h1>
          <p className="sh-lead">
            Desde 1989, a SoftHam projeta ecossistemas de software próprios,
            robustos e independentes. Nascemos para transformar complexidade
            técnica em vantagem competitiva — sem intermediários, sem atalhos,
            sem revender o que podemos construir melhor.
          </p>
          <div className="sh-hero-cta">
            <a href="#pilares" className="sh-btn sh-btn-ghost">
              <span>Conhecer os pilares</span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </a>
            <a href="#contato" className="sh-btn sh-btn-solid">
              Falar com um especialista
            </a>
          </div>
        </div>

        <div className="sh-hero-logo" aria-hidden>
          <div className="sh-hero-logo-ring" />
          <div className="sh-hero-logo-ring sh-hero-logo-ring-2" />
          <img src={softhamLogo} alt="" />
        </div>
        <div className="sh-hero-bg" aria-hidden>
          1989
        </div>
        <div className="sh-hero-grid" aria-hidden />
      </section>

      {/* PILLARS — inverted white section */}
      <section className="sh-pillars" id="pilares">
        <div className="sh-pillars-head">
          <span className="sh-mono">§ 02 — FUNDAMENTOS</span>
          <h2>
            Missão, visão <em>&amp;</em> valores.
          </h2>
          <p>
            Os pilares que fundamentam cada linha de código que escrevemos,
            afiados por mais de três décadas de evolução contínua.
          </p>
        </div>

        <div className="sh-pillars-grid">
          <article className="sh-pillar">
            <span className="sh-pillar-num">01.</span>
            <h3>Missão</h3>
            <p>
              Fornecer ecossistemas de software robustos e independentes,
              permitindo que empresas parceiras cresçam com tecnologias
              escaláveis e sem intermediários.
            </p>
          </article>
          <article className="sh-pillar">
            <span className="sh-pillar-num">02.</span>
            <h3>Visão</h3>
            <p>
              Ser o principal e mais confiável parceiro tecnológico de empresas
              que buscam autonomia digital, liderando o mercado com produtos
              100% próprios.
            </p>
          </article>
          <article className="sh-pillar">
            <span className="sh-pillar-num">03.</span>
            <h3>Valores</h3>
            <ul>
              <li>Excelência técnica radical</li>
              <li>Arquitetura independente</li>
              <li>Transparência total</li>
              <li>Evolução constante</li>
            </ul>
          </article>
        </div>
      </section>

      {/* NUMBERS */}
      <section className="sh-numbers" id="numeros">
        <div className="sh-numbers-head">
          <span className="sh-mono">§ 03 — SINAIS VITAIS</span>
        </div>
        <div className="sh-numbers-grid">
          <div className="sh-num">
            <div className="sh-num-value sh-num-accent">1989</div>
            <div className="sh-num-label">Fundação</div>
          </div>
          <div className="sh-num">
            <div className="sh-num-value">1M+</div>
            <div className="sh-num-label">Linhas de código</div>
          </div>
          <div className="sh-num">
            <div className="sh-num-value">100%</div>
            <div className="sh-num-label">Capital nacional</div>
          </div>
          <div className="sh-num">
            <div className="sh-num-value sh-num-accent">24/7</div>
            <div className="sh-num-label">Operação em nuvem</div>
          </div>
        </div>
      </section>

      {/* PRODUCTS — ecosystem with orbital */}
      <section className="sh-products" id="produtos">
        <div className="sh-products-inner">
          <div className="sh-products-head">
            <span className="sh-mono">§ 04 — NOSSO ECOSSISTEMA</span>
            <h2>
              Softwares <em>próprios.</em>
            </h2>
            <p>
              Dez plataformas desenvolvidas internamente pela SoftHam — cada uma
              resolvendo um problema real de mercado com arquitetura escalável,
              multi-tenant e evolução contínua.
            </p>
          </div>

          <div className="sh-orbit" aria-hidden>
            <div className="sh-orbit-center">
              <img src={softhamLogo} alt="" />
            </div>
            <div className="sh-orbit-ring sh-orbit-ring-1" />
            <div className="sh-orbit-ring sh-orbit-ring-2" />
            <div className="sh-orbit-satellites">
              {produtos.map((logo) => (
                <img
                  key={logo.name}
                  className="sh-orbit-logo"
                  src={logo.src}
                  alt={logo.name}
                  loading="lazy"
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* APP CARDS — detailed system cards */}
      <section className="sh-apps" id="sistemas">
        <div className="sh-apps-head">
          <span className="sh-mono">§ 05 — SOLUÇÕES</span>
          <h2>
            Sistemas <em>próprios.</em>
          </h2>
          <p>
            Cada plataforma foi arquitetada para resolver um problema específico
            de mercado, com autonomia técnica e evolução contínua.
          </p>
        </div>

        <div className="sh-apps-grid">
          {[
            { logo: logoRepOne, name: "RepOne", desc: "Gestão comercial completa: vendas, pedidos, faturamento e relacionamento em uma única plataforma integrada." },
            { logo: logoAduanexp, name: "Aduanexp", desc: "Controle aduaneiro e logística internacional com rastreabilidade, compliance e agilidade nas operações." },
            { logo: logoSalesSpot, name: "SalesSpot", desc: "ERP + PDV completo para o varejo: gestão, estoque, caixa e fiscal (NF-e/NFC-e) em uma só plataforma." },
            { logo: logo4Graficas, name: "4Gráficas", desc: "ERP especializado para gráficas, unindo produção, estoque, financeiro e atendimento sob medida do setor." },
            { logo: logoCustomersCRM, name: "Customers CRM", desc: "Relacionamento com clientes, pipelines, campanhas e histórico de interações em uma interface objetiva." },
            { logo: logoMeuDFe, name: "meuDFe", desc: "Gestão de documentos fiscais eletrônicos com consulta, armazenamento e integração fiscal segura." },
            { logo: logoParking, name: "Parking", desc: "Gestão de estacionamentos com controle de entradas, saídas, mensalistas, tarifação e relatórios operacionais." },
            { logo: logoQuickCash, name: "QuickCash", desc: "Operações financeiras ágeis: caixa, recebimentos, conciliação e fluxo de caixa simplificado." },
            { logo: logoStudentApp, name: "Student app", desc: "Plataforma educacional para gestão de alunos, turmas, notas, frequência e comunicação institucional." },
            { logo: logoTyresControl, name: "Tyres Control", desc: "Controle de pneus e frotas: vida útil, recauchutagem, movimentação e manutenção preventiva." },
          ].map((app) => (
            <article className="sh-app-card" key={app.name}>
              <div className="sh-app-card-top">
                <img src={app.logo} alt={app.name} loading="lazy" />
                <h3>{app.name}</h3>
              </div>
              <p>{app.desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* FOOTER */}
      <footer className="sh-footer">
        <div className="sh-footer-brand">
          <img src={softhamLogo} alt="SoftHam" />
          <div>
            <p className="sh-footer-name">SoftHam Sistemas</p>
            <p className="sh-mono">TECNOLOGIA PRÓPRIA DESDE 1989</p>
          </div>
        </div>
        <div className="sh-footer-contact">
          <a href="https://www.softham.com.br" target="_blank" rel="noreferrer" className="sh-mono">
            www.softham.com.br
          </a>
          <a href="https://wa.me/5567996078885" target="_blank" rel="noreferrer" className="sh-mono">
            (67) 9 9607-8885
          </a>
        </div>
        <p className="sh-footer-copy">
          © {new Date().getFullYear()} SoftHam. Todos os direitos reservados.
        </p>
      </footer>
    </div>
        </div>
      </div>
    </div>
  );
}
