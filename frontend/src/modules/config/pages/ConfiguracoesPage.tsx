import { useEffect, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import { useAuthStore } from '@/shared/stores/useAuthStore';
import { CCLASSTRIB_410, IBSCBS_EXPORTACAO } from '../utils/cclasstrib';

const mono = "'IBM Plex Mono',monospace";
const fmtNcm = (n: unknown) => String(n ?? '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3');
// Códigos do módulo DFe (07/08/2026). Vivem juntos na tela porque cobrem o mesmo trecho — o
// brasileiro — e são contratados em conjunto. Se um dia entrar um terceiro documento de
// transporte nacional, é aqui que ele se junta ao grupo.
const DFE = ['CTE', 'MDFE'];
const C = {
  panel: 'var(--ae-panel-solid, #06243c)', border: 'var(--ae-border)', text: 'var(--ae-text)',
  muted: 'var(--ae-text-muted)', subtle: 'var(--ae-text-subtle)',
  accent: 'var(--ae-accent)', accentBright: 'var(--ae-accent-bright)',
  accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))', accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', warn: 'var(--ae-warning)', info: 'var(--ae-info)',
};

type Doc = { tipo_documento_codigo: string; habilitado: boolean; sigla: string; nome: string; modelo: string | null };
type Num = { tipo_documento_codigo: string; serie: number; proximo_numero: number; sigla: string; nome: string };

const maskCnpj = (v: string) => v.replace(/\D/g, '').slice(0, 14)
  .replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
  .replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
const maskCep = (v: string) => v.replace(/\D/g, '').slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
const readFile = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(f); });
const fmtData = (s?: string | null) => (s ? new Date(s).toLocaleString('pt-BR') : null);

// Estilos e o componente Field em ESCOPO DE MÓDULO (identidade estável) — definir
// dentro do componente recria o tipo a cada render e o input PERDE O FOCO ao digitar.
const labelCss: React.CSSProperties = { fontFamily: mono, fontSize: 10, textTransform: 'uppercase', letterSpacing: '.07em', color: C.subtle, display: 'block', marginBottom: 6 };
const inputCss: React.CSSProperties = { width: '100%', boxSizing: 'border-box', background: C.input, border: `1px solid ${C.border}`, borderRadius: 9, color: C.text, fontSize: 12.5, padding: '9px 11px', outline: 'none' };
const btnGhost: React.CSSProperties = { background: 'transparent', border: `1px solid ${C.border}`, color: C.muted, borderRadius: 9, padding: '9px 16px', fontSize: 12.5, cursor: 'pointer' };
const btnPrimary: React.CSSProperties = { border: 'none', borderRadius: 9, padding: '9px 18px', cursor: 'pointer', color: '#fff', fontWeight: 600, fontSize: 12.5, background: 'linear-gradient(135deg,#19B682,#107DC2)' };
const card: React.CSSProperties = { background: 'var(--ae-panel)', border: `1px solid ${C.border}`, borderRadius: 14, padding: 20 };
const grid: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(12,1fr)', gap: 13 };
/**
 * Campo do formulário. O `help` vira HINT (tooltip), não legenda fixa.
 *
 * 03/09/2026, pedido do dono: como texto abaixo do campo, a ajuda empurrava a linha inteira e
 * DESALINHAVA os campos vizinhos do grid — dois campos lado a lado, um com help e outro sem,
 * ficavam com alturas diferentes e o formulário crescia sem necessidade.
 *
 * Como tooltip: quem precisa passa o mouse, quem já sabe não paga nada em espaço. O `title`
 * envolve o rótulo E o campo, então o hint aparece em qualquer ponto — o operador não precisa
 * adivinhar onde parar o cursor. O ⓘ ao lado do rótulo é a única pista visual, e custa 12px.
 */
function Field({ label, span = 6, req, help, children }: { label: string; span?: number; req?: boolean; help?: string; children: React.ReactNode }) {
  return (
    <div style={{ gridColumn: `span ${span}` }} title={help || undefined}>
      <label style={labelCss}>
        {label}{req && <span style={{ color: C.warn, marginLeft: 3 }}>*</span>}
        {help && <span style={{ marginLeft: 4, opacity: .5, cursor: 'help' }}>ⓘ</span>}
      </label>{children}
    </div>
  );
}
// Ícones SVG inline (sem emoji — padrão do projeto).
const IconWarn = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.7 18.7-9-15.4a2 2 0 0 0-3.4 0l-9 15.4A2 2 0 0 0 2 21.8h20a2 2 0 0 0 1.7-3.1Z" /><path d="M12 9v4M12 17h.01" /></svg>;
const IconCheck = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>;
const IconLock = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>;

export function ConfiguracoesPage() {
  const [emp, setEmp] = useState<Record<string, any>>({});
  const [nfe, setNfe] = useState<Record<string, any>>({});
  const [docs, setDocs] = useState<Doc[]>([]);
  const [num, setNum] = useState<Num[]>([]);
  const [tab, setTab] = useState('dados');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busca, setBusca] = useState(false);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  // certificado / logo / diagnóstico (ACBr)
  const [pfxUrl, setPfxUrl] = useState(''); const [pfxName, setPfxName] = useState('');
  const [senha, setSenha] = useState(''); const [showSenha, setShowSenha] = useState(false);
  const [envCert, setEnvCert] = useState(false);
  const [logoUrl, setLogoUrl] = useState(''); const [envLogo, setEnvLogo] = useState(false);
  const [diag, setDiag] = useState<string>(''); const [diagLoad, setDiagLoad] = useState(false);
  const pfxRef = useRef<HTMLInputElement>(null); const logoRef = useRef<HTMLInputElement>(null);
  // e-mail (SMTP/IMAP)
  const [mail, setMail] = useState<Record<string, any>>({});
  const [showSmtp, setShowSmtp] = useState(false);
  const [testando, setTestando] = useState(false); const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testandoImap, setTestandoImap] = useState(false); const [testMsgImap, setTestMsgImap] = useState<{ ok: boolean; text: string } | null>(null);
  const setMl = (k: string, v: any) => setMail((o) => ({ ...o, [k]: v }));
  // DU-E (Siscomex Portal Único) — Configurações → DU-E
  const role = useAuthStore((s) => s.user?.role);
  const isMaster = role === 'master';
  const [due, setDue] = useState<Record<string, any>>({});
  const [savingDue, setSavingDue] = useState(false);
  const [erroDue, setErroDue] = useState(''); const [okDue, setOkDue] = useState('');
  const setDu = (k: string, v: any) => setDue((o) => ({ ...o, [k]: v }));
  // Chave de acesso do Portal Único (Client-Id + Client-Secret do responsável legal). O segredo só
  // existe neste estado enquanto é digitado: depois de salvar é apagado da tela e o backend nunca o
  // devolve (a tela recebe só o status em `due.chave_acesso`).
  const [chv, setChv] = useState<{ client_id: string; client_secret: string; cpf_titular: string; expira_em: string }>({ client_id: '', client_secret: '', cpf_titular: '', expira_em: '' });
  const [savingChv, setSavingChv] = useState(false);
  const [testandoChv, setTestandoChv] = useState(false);
  const [msgChv, setMsgChv] = useState<{ ok: boolean; text: string } | null>(null);
  const setCh = (k: keyof typeof chv, v: string) => setChv((o) => ({ ...o, [k]: v }));
  // Cada ambiente do Portal tem cadastro de chaves próprio (PLAT-ER8007 com a chave do outro).
  const [chvAmb, setChvAmb] = useState<'producao' | 'validacao'>('producao');
  // Atributos ATT_* por NCM (padrão da empresa) — preenchidos sozinhos nos itens ao criar a DU-E.
  const [atrs, setAtrs] = useState<any[]>([]);
  const [atrPend, setAtrPend] = useState(false);
  const [novoAtr, setNovoAtr] = useState({ ncm: '', codigo: '', valor: '', descricao: '' });
  const [msgAtr, setMsgAtr] = useState<{ ok: boolean; text: string } | null>(null);
  // Exigidos pelo catálogo oficial do Siscomex para as NCMs que a empresa exporta (GET /due/atributos/exigidos).
  const [exig, setExig] = useState<any[]>([]);
  const [exigCatalogo, setExigCatalogo] = useState(true);
  const [escolhaAtr, setEscolhaAtr] = useState<Record<string, string>>({});
  const [salvandoAtr, setSalvandoAtr] = useState<string | null>(null);
  const recarregarAtrs = async () => {
    try { const { data } = await api.get('/due/atributos'); setAtrs(data.data || []); setAtrPend(!!data.migracao_pendente); } catch { /* */ }
    try { const { data } = await api.get('/due/atributos/exigidos'); setExig(data.data || []); setExigCatalogo(data.catalogo !== false); } catch { /* */ }
  };

  const hidratar = (d: any) => { setEmp(d.emitente || {}); setNfe(d.nfe || {}); setDocs(d.documentos || []); setNum(d.numeracao || []); };
  const recarregar = async () => { const { data } = await api.get('/config/emitente'); hidratar(data.data); };
  const recarregarDue = async () => { const { data } = await api.get('/due/config'); setDue(data.data || {}); recarregarAtrs(); };

  useEffect(() => { (async () => { try { await recarregar(); try { const { data } = await api.get('/email/config'); setMail(data.data || {}); } catch { /* */ } try { await recarregarDue(); } catch { /* */ } } finally { setLoading(false); } })(); }, []);

  const setE = (k: string, v: any) => setEmp((o) => ({ ...o, [k]: v }));
  const setNf = (k: string, v: any) => setNfe((o) => ({ ...o, [k]: v }));
  const hab = (codigo: string) => docs.find((d) => d.tipo_documento_codigo === codigo)?.habilitado;
  const toggleDoc = (codigo: string) => setDocs((ds) => ds.map((d) => (d.tipo_documento_codigo === codigo ? { ...d, habilitado: !d.habilitado } : d)));
  const setNumVal = (codigo: string, field: 'serie' | 'proximo_numero', v: string) =>
    setNum((ns) => ns.map((n) => (n.tipo_documento_codigo === codigo ? { ...n, [field]: Number(v) || 0 } : n)));

  const temNfe = !!hab('NFE_EXPORT');
  const temTransporte = !!(hab('MIC') || hab('CRT'));
  const TABS = [
    { id: 'dados', label: 'Dados gerais' },
    { id: 'perfil', label: 'Perfil fiscal' },
    ...(temNfe ? [{ id: 'nfe', label: 'NF-e (modelo 55)' }] : []),
    ...(temNfe ? [{ id: 'cert', label: 'Certificado & Logo' }] : []),
    ...(temTransporte ? [{ id: 'transp', label: 'Transporte' }] : []),
    { id: 'email', label: 'E-mail' },
    { id: 'due', label: 'DU-E' },
  ];
  const active = TABS.some((t) => t.id === tab) ? tab : 'dados';
  const nfeNum = num.find((n) => n.tipo_documento_codigo === 'NFE_EXPORT');
  const micNum = num.find((n) => n.tipo_documento_codigo === 'MIC');
  const crtNum = num.find((n) => n.tipo_documento_codigo === 'CRT');
  // UAT 2026-08-01: prefixo do nº de MIC/CRT = Cód. AANT (aba Dados gerais) + sequência de
  // 5 dígitos própria de cada tipo (ver mic.controller.ts/crt.controller.ts — "o CRT engloba
  // vários MICs, a sequência nunca será a mesma", ofício do dono).
  const exemploNumeracao = (n?: Num) => (emp.cod_aant || 'BR6300') + String(n?.proximo_numero ?? 1).padStart(5, '0');

  async function buscarCnpj() {
    const cnpj = String(emp.cnpj || '').replace(/\D/g, '');
    if (cnpj.length !== 14) { setErro('Informe um CNPJ com 14 dígitos.'); return; }
    setErro(''); setBusca(true);
    try {
      const { data } = await api.get('/lookup/cnpj/' + cnpj);
      const j = data.data;
      setEmp((o) => ({ ...o,
        razao_social: j.razao_social || o.razao_social, nome_fantasia: j.nome_fantasia || o.nome_fantasia,
        endereco: [j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(' ') || o.endereco,
        numero: j.numero ? String(j.numero) : o.numero, bairro: j.bairro || o.bairro, uf: j.uf || o.uf,
        cep: j.cep ? maskCep(String(j.cep)) : o.cep, municipio_ibge: j.codigo_municipio_ibge || o.municipio_ibge, email: j.email || o.email,
      }));
    } catch { setErro('Não foi possível consultar o CNPJ.'); }
    finally { setBusca(false); }
  }

  async function salvar() {
    setErro(''); setOk('');
    if (!String(emp.razao_social || '').trim()) { setErro('Informe a razão social (aba Dados gerais).'); setTab('dados'); return; }
    setSaving(true);
    try {
      const { data } = await api.put('/config/emitente', {
        emitente: emp, nfe,
        documentos: docs.map((d) => ({ tipo_documento_codigo: d.tipo_documento_codigo, habilitado: d.habilitado })),
        numeracao: num.map((n) => ({ tipo_documento_codigo: n.tipo_documento_codigo, serie: n.serie, proximo_numero: n.proximo_numero })),
      });
      hidratar(data.data);
      try { await api.put('/email/config', mail); } catch { /* e-mail é opcional */ }
      setOk('Configuração salva com sucesso.'); setTimeout(() => setOk(''), 3000);
    } catch (e: any) { setErro(e?.response?.data?.message || 'Falha ao salvar.'); }
    finally { setSaving(false); }
  }

  async function testarEmail() {
    setTestMsg(null); setTestando(true);
    try {
      const { data } = await api.post('/email/test', mail);
      setTestMsg({ ok: true, text: data.message || 'Conexão estabelecida!' });
    } catch (e: any) { setTestMsg({ ok: false, text: e?.response?.data?.message || 'Falha na conexão SMTP.' }); }
    finally { setTestando(false); }
  }

  async function salvarChaveDue() {
    setMsgChv(null); setSavingChv(true);
    try {
      const { data } = await api.put('/due/config/chave', { ...chv, ambiente: chvAmb });
      setDue((o) => ({ ...o, chave_acesso: data.data }));
      setChv({ client_id: '', client_secret: '', cpf_titular: '', expira_em: '' }); // segredo sai da tela
      setMsgChv({ ok: true, text: `Chave de ${chvAmb === 'producao' ? 'produção' : 'validação'} salva (criptografada). Use "Testar" para conferir.` });
    } catch (e: any) {
      setMsgChv({ ok: false, text: e?.response?.status === 403 ? 'Sem permissão (apenas administrador).' : (e?.response?.data?.message || 'Falha ao salvar a chave.') });
    } finally { setSavingChv(false); }
  }
  async function apagarChaveDue() {
    if (!window.confirm(`Apagar a chave de ${chvAmb === 'producao' ? 'PRODUÇÃO' : 'VALIDAÇÃO'} do AduanExp? Isso NÃO revoga a chave no Portal Único — para revogar, use Perfil do Usuário → Chaves de acesso no Portal.`)) return;
    setMsgChv(null); setSavingChv(true);
    try {
      const { data } = await api.delete('/due/config/chave', { params: { ambiente: chvAmb } });
      setDue((o) => ({ ...o, chave_acesso: data.data }));
      setMsgChv({ ok: true, text: 'Chave apagada do AduanExp. Lembre de revogá-la também no Portal, se não for mais usar.' });
    } catch (e: any) {
      setMsgChv({ ok: false, text: e?.response?.data?.message || 'Falha ao apagar a chave.' });
    } finally { setSavingChv(false); }
  }
  async function testarChaveDue() {
    setMsgChv(null); setTestandoChv(true);
    try {
      const { data } = await api.post('/due/config/testar', { ambiente: chvAmb });
      setMsgChv({ ok: true, text: data?.data?.mensagem || 'Conectado.' });
    } catch (e: any) {
      setMsgChv({ ok: false, text: e?.response?.data?.message || 'Falha ao testar a conexão.' });
    } finally { setTestandoChv(false); }
  }

  async function incluirAtr() {
    setMsgAtr(null);
    try {
      await api.post('/due/atributos', novoAtr);
      setNovoAtr({ ncm: '', codigo: '', valor: '', descricao: '' });
      await recarregarAtrs();
      setMsgAtr({ ok: true, text: 'Atributo cadastrado. Vale para as DU-E criadas daqui em diante.' });
    } catch (e: any) { setMsgAtr({ ok: false, text: e?.response?.status === 403 ? 'Sem permissão (apenas administrador).' : (e?.response?.data?.message || 'Falha ao cadastrar.') }); }
  }
  /** Grava o valor escolhido na lista de exigidos (mesmo POST do cadastro manual; o servidor confere no catálogo). */
  async function definirExigido(r: any) {
    const chave = `${r.ncm}|${r.codigo}`;
    const valor = escolhaAtr[chave];
    if (!valor) return;
    const opc = (r.dominio || []).find((d: any) => d.codigo === valor);
    setMsgAtr(null); setSalvandoAtr(chave);
    try {
      await api.post('/due/atributos', { ncm: r.ncm, codigo: r.codigo, valor, descricao: opc ? `${r.nome_apresentacao || r.nome} - ${opc.descricao}`.slice(0, 200) : null });
      setEscolhaAtr((o) => { const n = { ...o }; delete n[chave]; return n; });
      await recarregarAtrs();
      setMsgAtr({ ok: true, text: `NCM ${fmtNcm(r.ncm)}: ${r.codigo} = ${valor} definido. Vale para as DU-E criadas daqui em diante.` });
    } catch (e: any) { setMsgAtr({ ok: false, text: e?.response?.status === 403 ? 'Sem permissão (apenas administrador).' : (e?.response?.data?.message || 'Falha ao gravar.') }); }
    finally { setSalvandoAtr(null); }
  }
  async function excluirAtr(id: string) {
    setMsgAtr(null);
    try { await api.delete(`/due/atributos/${id}`); await recarregarAtrs(); }
    catch (e: any) { setMsgAtr({ ok: false, text: e?.response?.data?.message || 'Falha ao excluir.' }); }
  }

  async function salvarDue() {
    setErroDue(''); setOkDue(''); setSavingDue(true);
    try {
      const { data } = await api.put('/due/config', {
        ambiente: due.ambiente, role_type: due.role_type,
        urf_despacho: due.urf_despacho, recinto_despacho: due.recinto_despacho, tipo_recinto_despacho: due.tipo_recinto_despacho,
        urf_embarque: due.urf_embarque, recinto_embarque: due.recinto_embarque, tipo_recinto_embarque: due.tipo_recinto_embarque,
        forma_exportacao: due.forma_exportacao, via_transporte_especial: due.via_transporte_especial,
        registro_habilitado: due.registro_habilitado,
      });
      setDue(data.data || {});
      setOkDue('Configuração da DU-E salva com sucesso.'); setTimeout(() => setOkDue(''), 3000);
    } catch (e: any) {
      setErroDue(e?.response?.status === 403 ? 'Sem permissão (apenas administrador).' : (e?.response?.data?.message || 'Falha ao salvar a configuração da DU-E.'));
    } finally { setSavingDue(false); }
  }

  async function testarImap() {
    setTestMsgImap(null); setTestandoImap(true);
    try { const { data } = await api.post('/email/imap/test', mail); setTestMsgImap({ ok: true, text: data.message || 'Conexão IMAP OK!' }); }
    catch (e: any) { setTestMsgImap({ ok: false, text: e?.response?.data?.message || 'Falha na conexão IMAP.' }); }
    finally { setTestandoImap(false); }
  }

  async function selecPfx(f?: File) { if (!f) return; setPfxName(f.name); setPfxUrl(await readFile(f)); }
  async function enviarCert() {
    setErro(''); setOk('');
    if (!pfxUrl) { setErro('Selecione o arquivo .pfx.'); return; }
    if (!senha) { setErro('Informe a senha do certificado.'); return; }
    setEnvCert(true);
    try {
      const { data } = await api.put('/config/certificado', { pfxBase64: pfxUrl, senha });
      setOk(data.message || 'Certificado enviado.'); setPfxUrl(''); setPfxName(''); setSenha(''); await recarregar();
    } catch (e: any) { setErro(e?.response?.data?.message || 'Falha ao enviar o certificado.'); }
    finally { setEnvCert(false); }
  }
  async function selecLogo(f?: File) { if (!f) return; const u = await readFile(f); setLogoUrl(u); }
  async function enviarLogo() {
    if (!logoUrl) { setErro('Selecione uma imagem.'); return; }
    setErro(''); setOk(''); setEnvLogo(true);
    try { const { data } = await api.post('/config/logotipo', { dataUrl: logoUrl }); setOk(data.message || 'Logo enviado.'); await recarregar(); }
    catch (e: any) { setErro(e?.response?.data?.message || 'Falha ao enviar o logotipo.'); }
    finally { setEnvLogo(false); }
  }
  async function diagnosticar() {
    setErro(''); setDiag(''); setDiagLoad(true);
    try { const { data } = await api.get('/config/acbr/diagnostico'); setDiag(JSON.stringify(data.data, null, 2)); }
    catch (e: any) { setDiag('⚠ ' + (e?.response?.data?.message || 'Falha no diagnóstico ACBr.')); }
    finally { setDiagLoad(false); }
  }

  const inpE = (k: string, o: { mono?: boolean; maxLength?: number; type?: string; mask?: (v: string) => string } = {}) => (
    <input value={emp[k] ?? ''} type={o.type || 'text'} maxLength={o.maxLength} onChange={(e) => setE(k, o.mask ? o.mask(e.target.value) : e.target.value)} style={{ ...inputCss, fontFamily: o.mono ? mono : undefined }} />
  );
  const inpN = (k: string, o: { mono?: boolean; maxLength?: number; ph?: string } = {}) => (
    <input value={nfe[k] ?? ''} maxLength={o.maxLength} placeholder={o.ph} onChange={(e) => setNf(k, e.target.value)} style={{ ...inputCss, fontFamily: o.mono ? mono : undefined }} />
  );
  const inpDu = (k: string, o: { mono?: boolean; maxLength?: number; ph?: string } = {}) => (
    <input value={due[k] ?? ''} maxLength={o.maxLength} placeholder={o.ph} disabled={!isMaster} onChange={(e) => setDu(k, e.target.value)} style={{ ...inputCss, fontFamily: o.mono ? mono : undefined, opacity: isMaster ? 1 : 0.65, cursor: isMaster ? 'text' : 'not-allowed' }} />
  );

  if (loading) return <div style={{ maxWidth: 980, margin: '0 auto', padding: 22, color: C.subtle }}>Carregando…</div>;

  return (
    <div key="editor" data-form-aba style={{ maxWidth: 980, margin: '0 auto', padding: 22, color: C.text }}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 18, fontWeight: 600 }}>Configuração do Emitente</div>
        <div style={{ fontSize: 11, color: C.subtle, marginTop: 2 }}>Dados fiscais, documentos, certificado digital e padrões da NF-e de exportação.</div>
      </div>

      <div style={{ display: 'flex', gap: 4, borderBottom: `1px solid ${C.border}`, marginBottom: 18, flexWrap: 'wrap' }}>
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{
            padding: '9px 14px', border: 'none', background: 'none', cursor: 'pointer', fontSize: 12.5,
            fontWeight: active === t.id ? 700 : 500, color: active === t.id ? C.accentBright : C.muted,
            borderBottom: active === t.id ? `2px solid ${C.accent}` : '2px solid transparent', marginBottom: -1,
          }}>{t.label}</button>
        ))}
      </div>

      {/* Dados gerais */}
      {active === 'dados' && (
        <div style={card}><div style={grid}>
          <Field label="CNPJ" span={4}>
            <div style={{ display: 'flex', gap: 6 }}>
              <input value={emp.cnpj ?? ''} placeholder="00.000.000/0000-00" onChange={(e) => setE('cnpj', maskCnpj(e.target.value))} style={{ ...inputCss, fontFamily: mono }} />
              <button type="button" onClick={buscarCnpj} disabled={busca} title="Buscar dados" style={{ flex: 'none', width: 42, border: `1px solid ${C.border}`, background: 'rgba(16,125,194,.14)', color: C.info, borderRadius: 9, cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
                {busca ? '…' : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>}
              </button>
            </div>
          </Field>
          <Field label="Inscrição Estadual" span={4}>{inpE('inscricao_estadual', { mono: true })}</Field>
          <Field label="Ambiente de emissão" span={4}>
            <select value={emp.ambiente ?? 2} onChange={(e) => setE('ambiente', Number(e.target.value))} style={inputCss}>
              <option value={2}>Homologação (testes)</option><option value={1}>Produção</option>
            </select>
          </Field>
          <Field label="Razão Social" span={12} req>{inpE('razao_social')}</Field>
          <Field label="Nome Fantasia" span={12}>{inpE('nome_fantasia')}</Field>
          <Field label="Regime Tributário (CRT)" span={4}>
            <select value={emp.crt ?? ''} onChange={(e) => setE('crt', e.target.value === '' ? null : Number(e.target.value))} style={inputCss}>
              <option value="">—</option><option value={1}>1 — Simples Nacional</option><option value={2}>2 — Simples (excesso)</option><option value={3}>3 — Regime Normal</option>
            </select>
          </Field>
          <Field label="E-mail" span={4}>{inpE('email', { type: 'email' })}</Field>
          <Field label="Telefone" span={2}>{inpE('telefone')}</Field>
          <Field label="Telefone 2" span={2}>{inpE('telefone2')}</Field>
          <Field label="CEP" span={3}>{inpE('cep', { mono: true, mask: maskCep })}</Field>
          <Field label="Endereço" span={7}>{inpE('endereco')}</Field>
          <Field label="Número" span={2}>{inpE('numero')}</Field>
          <Field label="Complemento" span={4}>{inpE('complemento')}</Field>
          <Field label="Bairro" span={4}>{inpE('bairro')}</Field>
          <Field label="Cód. IBGE" span={2}>{inpE('municipio_ibge', { mono: true, maxLength: 7 })}</Field>
          <Field label="UF" span={2}>{inpE('uf', { maxLength: 2 })}</Field>
          <Field label="Cód. AANT (base do nº MIC)" span={4}>{inpE('cod_aant', { mono: true, maxLength: 20 })}</Field>
          <Field label="Alfândega de origem (padrão MIC)" span={4}>{inpE('alfandega_origem')}</Field>
          <Field label="Alfândega de destino (padrão MIC)" span={4}>{inpE('alfandega_destino')}</Field>
          {/* Margem padrão (03/09/2026): o operador ESQUECIA de informar o % ao importar a nota
              de compra, e nota com margem 0 vende pelo preço de custo — prejuízo que não avisa.
              Mesma solução do Delphi: a empresa informa o percentual dela aqui e a tela de
              compra já vem preenchida. Continua EDITÁVEL por nota: negociação foge do padrão, e
              travar aqui obrigaria a voltar em Configurações toda vez. */}
          <Field label="Margem padrão de venda (%)" span={4}
            help="Sugerido ao importar nota de compra. Pode ser alterado em cada nota.">
            {inpE('margem_padrao_percentual', { mono: true, type: 'number' })}
          </Field>
          <div style={{ gridColumn: 'span 12' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.muted, fontSize: 12.5, cursor: 'pointer' }}>
              <input type="checkbox" checked={emp.ativo !== false} onChange={(e) => setE('ativo', e.target.checked)} /> Emitente ativo
            </label>
          </div>
        </div></div>
      )}

      {/* Perfil fiscal */}
      {active === 'perfil' && (
        <div style={card}>
          {/* Módulo DFe (07/08/2026): CT-e e MDF-e ganharam bloco PRÓPRIO, separado dos documentos
              de exportação. Não é enfeite — são de natureza diferente: cobrem o trecho BRASILEIRO
              do transporte (indústria → fronteira), enquanto MIC/CRT cobrem o internacional. E são
              contratados juntos, o que a tela precisa dizer para ninguém ligar um só e estranhar. */}
          <label style={labelCss}>Documentos de exportação</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 10, marginTop: 4 }}>
            {docs.filter((d) => !DFE.includes(d.tipo_documento_codigo)).map((d) => (
              <label key={d.tipo_documento_codigo} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '11px 12px', cursor: 'pointer', border: `1px solid ${d.habilitado ? C.accentEdge : C.border}`, borderRadius: 10, background: d.habilitado ? C.accentSoft : 'transparent' }}>
                <input type="checkbox" checked={d.habilitado} onChange={() => toggleDoc(d.tipo_documento_codigo)} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 12.5 }}>{d.sigla}{d.modelo ? <span style={{ color: C.subtle, fontWeight: 400 }}> · mod. {d.modelo}</span> : ''}</div>
                  <div style={{ fontSize: 10.5, color: C.subtle, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.nome}</div>
                </div>
              </label>
            ))}
          </div>

          {docs.some((d) => DFE.includes(d.tipo_documento_codigo)) && (
            <>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 22 }}>
                <label style={{ ...labelCss, margin: 0 }}>Módulo DFe · transporte brasileiro</label>
                <span style={{ fontSize: 10, fontFamily: mono, color: C.accent, border: `1px solid ${C.accentEdge}`, background: C.accentSoft, borderRadius: 999, padding: '2px 8px' }}>contratados juntos</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 10, marginTop: 6 }}>
                {docs.filter((d) => DFE.includes(d.tipo_documento_codigo)).map((d) => (
                  <label key={d.tipo_documento_codigo} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '11px 12px', cursor: 'pointer', border: `1px solid ${d.habilitado ? C.accentEdge : C.border}`, borderRadius: 10, background: d.habilitado ? C.accentSoft : 'transparent' }}>
                    <input type="checkbox" checked={d.habilitado} onChange={() => toggleDoc(d.tipo_documento_codigo)} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 12.5 }}>{d.sigla}{d.modelo ? <span style={{ color: C.subtle, fontWeight: 400 }}> · mod. {d.modelo}</span> : ''}</div>
                      <div style={{ fontSize: 10.5, color: C.subtle, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.nome}</div>
                    </div>
                  </label>
                ))}
              </div>
              <div style={{ fontSize: 10.5, color: C.subtle, marginTop: 8, lineHeight: 1.5 }}>
                MIC e CRT cobrem o trecho <b style={{ color: C.text }}>internacional</b>; CT-e e MDF-e cobrem o percurso <b style={{ color: C.text }}>dentro do Brasil</b>, da indústria até a fronteira. No rodoviário o MDF-e manifesta a viagem e referencia os CT-es (ou as NF-es) que estão no veículo — por isso os dois andam sempre juntos.
              </div>
            </>
          )}

          <div style={{ fontSize: 10.5, color: C.subtle, marginTop: 18, lineHeight: 1.5, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>As rotinas marcadas liberam suas abas. NFCom, NFS-e e NFC-e não se aplicam à exportação.</div>
        </div>
      )}

      {/* NF-e (modelo 55) */}
      {active === 'nfe' && (
        <div style={card}><div style={grid}>
          <Field label="Série" span={3}>
            <input type="number" value={nfeNum?.serie ?? 1} onChange={(e) => setNumVal('NFE_EXPORT', 'serie', e.target.value)} style={inputCss} />
          </Field>
          <Field label="Próximo nº a emitir" span={3}>
            <input type="number" value={nfeNum?.proximo_numero ?? 1} onChange={(e) => setNumVal('NFE_EXPORT', 'proximo_numero', e.target.value)} style={{ ...inputCss, fontFamily: mono }} />
          </Field>
          {/* UAT 2026-08-01: era texto livre e guardava 7101 — "venda de PRODUÇÃO do
              estabelecimento", que nunca se aplica a uma comercial exportadora (não fabrica
              nada). Virou seleção fechada com os dois CFOPs possíveis deste perfil. O backend
              ainda valida contra a mesma lista e cai para 7501 se vier qualquer outra coisa. */}
          {/* 23/10/2026: o CFOP de CADA nota agora segue o "Tipo de exportação" do processo
              (Indireta = 7501, Direta = 7102). Este campo só define o tipo SUGERIDO ao criar
              um processo novo quando a tela não escolhe. */}
          <Field label="CFOP padrão (novo processo)" span={3}>
            <select value={nfe['cfop_export_padrao'] ?? ''} onChange={(e) => setNf('cfop_export_padrao', e.target.value)} style={{ ...inputCss, fontFamily: mono }}>
              <option value="7501">7501 — exportação indireta (fim específico)</option>
              <option value="7102">7102 — mercadoria adquirida de terceiros</option>
            </select>
          </Field>
          <Field label="Origem (ICMS)" span={3}>{inpN('origem_padrao', { mono: true, maxLength: 1, ph: '0' })}</Field>
          <Field label="CST ICMS (Normal)" span={3}>{inpN('cst_icms_padrao', { mono: true, maxLength: 2, ph: '41' })}</Field>
          <Field label="CSOSN (Simples)" span={3}>{inpN('csosn_padrao', { mono: true, maxLength: 3, ph: '300' })}</Field>
          <Field label="CST PIS" span={2}>{inpN('cst_pis_padrao', { mono: true, maxLength: 2, ph: '07' })}</Field>
          <Field label="CST COFINS" span={2}>{inpN('cst_cofins_padrao', { mono: true, maxLength: 2, ph: '07' })}</Field>
          <Field label="CST IPI" span={2}>{inpN('cst_ipi_padrao', { mono: true, maxLength: 2, ph: '54' })}</Field>
          {/* Reforma tributária (NT 2025.002). Saiu do código em 03/08/2026: naquele dia a
              homologação da SEFAZ passou a recusar o 410004 — o código OFICIAL da exportação —
              como se não existisse (999, "erro não catalogado"), o mesmo retorno que dá para
              código inventado. Com o par aqui, a troca não espera deploy. */}
          <Field label="CST IBS/CBS" span={2}>{inpN('ibscbs_cst', { mono: true, maxLength: 3, ph: '410' })}</Field>
          <Field label="Classificação tributária (cClassTrib)" span={4}>
            <select
              value={nfe['ibscbs_cclasstrib'] ?? IBSCBS_EXPORTACAO.cClassTrib}
              onChange={(e) => setNf('ibscbs_cclasstrib', e.target.value)}
              style={{ ...inputCss, fontFamily: mono }}
            >
              {CCLASSTRIB_410.map((c) => (
                <option key={c.codigo} value={c.codigo}>{c.codigo} — {c.descricao}</option>
              ))}
            </select>
          </Field>
          <Field label="Informações complementares (texto fixo da nota)" span={12}>
            <textarea value={nfe.informacoes_complementares ?? ''} onChange={(e) => setNf('informacoes_complementares', e.target.value)} rows={3} style={{ ...inputCss, resize: 'vertical' }} />
          </Field>
          <div style={{ gridColumn: 'span 12', fontSize: 10.5, color: C.subtle, lineHeight: 1.5 }}>Exportação é imune — os códigos carregam a desoneração. Estes são padrões de preenchimento; cada item pode sobrescrever. Ambiente e série/numeração valem para a emissão na SEFAZ.</div>
          <div style={{ gridColumn: 'span 12', fontSize: 10.5, color: C.warn, lineHeight: 1.5 }}>
            ⚠️ O par correto da exportação é <b style={{ fontFamily: mono }}>410 / 410004</b> (“Exportações de bens e serviços”).
            A lista existe porque a SEFAZ altera a tabela dela sem aviso — não para escolher um código que “passa”.
            Autorizar com classificação errada (ex.: <span style={{ fontFamily: mono }}>410001</span> = bonificação) produz nota válida e falsa.
          </div>
        </div></div>
      )}

      {/* Certificado & Logo (ACBr) */}
      {active === 'cert' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={card}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Certificado digital A1</div>
            <div style={{ fontSize: 11.5, color: C.subtle, marginBottom: 16, lineHeight: 1.5 }}>Envie o certificado <b style={{ color: C.muted }}>A1 (.pfx)</b> para habilitar a emissão. Salve o emitente antes (CNPJ e Razão Social). O arquivo é enviado <b style={{ color: C.muted }}>direto à ACBr</b> e não fica armazenado aqui. {emp.certificado_enviado_em && <span style={{ color: C.accentBright }}>· Último envio: {fmtData(emp.certificado_enviado_em)}</span>}</div>
            <div style={grid}>
              <Field label="Arquivo do certificado (.pfx)" span={6}>
                <input ref={pfxRef} type="file" accept=".pfx,application/x-pkcs12" style={{ display: 'none' }} onChange={(e) => selecPfx(e.target.files?.[0])} />
                <button onClick={() => pfxRef.current?.click()} style={{ ...btnGhost, width: '100%', textAlign: 'left', color: pfxName ? C.text : C.subtle }}>{pfxName || 'Selecionar arquivo .pfx'}</button>
              </Field>
              <Field label="Senha do certificado" span={4}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input type={showSenha ? 'text' : 'password'} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="off" style={{ ...inputCss, fontFamily: mono }} />
                  <button type="button" onClick={() => setShowSenha((v) => !v)} style={{ flex: 'none', width: 42, border: `1px solid ${C.border}`, background: 'transparent', color: C.muted, borderRadius: 9, cursor: 'pointer' }}>{showSenha ? '🙈' : '👁'}</button>
                </div>
              </Field>
              <div style={{ gridColumn: 'span 2', display: 'flex', alignItems: 'flex-end' }}>
                <button onClick={enviarCert} disabled={envCert} style={{ ...btnPrimary, width: '100%', opacity: envCert ? 0.6 : 1 }}>{envCert ? 'Enviando…' : 'Enviar'}</button>
              </div>
            </div>
            <div style={{ marginTop: 14 }}>
              <button onClick={diagnosticar} disabled={diagLoad} style={btnGhost}>{diagLoad ? 'Consultando…' : '🛡 Diagnosticar ACBr — o que está cadastrado lá?'}</button>
              <div style={{ fontSize: 10.5, color: C.subtle, marginTop: 6 }}>Pergunta direto à ACBr (no ambiente do emitente) se o CNPJ está cadastrado e se o certificado chegou. Use se a emissão acusar "certificado não encontrado".</div>
              {diag && <pre style={{ marginTop: 10, padding: 12, background: C.input, border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 11, color: C.muted, fontFamily: mono, whiteSpace: 'pre-wrap', maxHeight: 240, overflow: 'auto' }}>{diag}</pre>}
            </div>
          </div>

          <div style={card}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Logotipo da empresa</div>
            <div style={{ fontSize: 11.5, color: C.subtle, marginBottom: 16, lineHeight: 1.5 }}>Aparece no DANFE das notas impressas. Enviado direto à ACBr. Salve o CNPJ antes. {emp.logotipo_enviado_em && <span style={{ color: C.accentBright }}>· Último envio: {fmtData(emp.logotipo_enviado_em)}</span>}</div>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <div style={{ width: 120, height: 64, border: `1px dashed ${C.border}`, borderRadius: 10, display: 'grid', placeItems: 'center', background: C.input, overflow: 'hidden' }}>
                {logoUrl ? <img src={logoUrl} alt="logo" style={{ maxWidth: '100%', maxHeight: '100%' }} /> : <span style={{ fontSize: 10, color: C.subtle }}>sem prévia</span>}
              </div>
              <input ref={logoRef} type="file" accept="image/png,image/jpeg" style={{ display: 'none' }} onChange={(e) => selecLogo(e.target.files?.[0])} />
              <button onClick={() => logoRef.current?.click()} style={btnGhost}>Selecionar imagem</button>
              <button onClick={enviarLogo} disabled={envLogo || !logoUrl} style={{ ...btnPrimary, opacity: (envLogo || !logoUrl) ? 0.6 : 1 }}>{envLogo ? 'Enviando…' : 'Enviar logo'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Transporte */}
      {active === 'transp' && (
        <div style={card}><div style={grid}>
          <Field label="RNTRC (registro ANTT)" span={6}>{inpE('rntrc', { mono: true, maxLength: 10 })}</Field>
          {/* UAT 2026-08-01 — ofício do dono: a SEFAZ pesa a carga antes de embarcar e o limite
              é sobre o peso LÍQUIDO; configurável porque outra aduana pode ter outro limite.
              Campo é só INSUMO de um AVISO na emissão (emitirNfe) — nunca bloqueia. */}
          <Field label="Limite de peso líquido (kg)" span={6} help="Limite da aduana (ex.: 32.000 kg). Usado só para AVISO na emissão da NF-e — não bloqueia.">
            {inpE('limite_peso_liquido_kg', { mono: true, type: 'number' })}
          </Field>
          {/* UAT 2026-08-01 — numeração de MIC/CRT passou a vir de numeracao_fiscal (mesma
              tabela/mecânica da NF-e). Duas linhas INDEPENDENTES: "o CRT engloba vários MICs,
              a sequência nunca será a mesma" (ofício do dono). O prefixo vem do Cód. AANT
              (aba Dados gerais). Se a linha ainda não existir (DDL não rodado), o campo fica
              vazio/desabilitado — não inventamos linha aqui. */}
          <Field label="Próximo nº do MIC" span={6} help={micNum ? `Cód. AANT + sequência. Ex.: ${exemploNumeracao(micNum)}` : 'Linha ainda não existe em numeracao_fiscal (rode db/numeracao_mic_crt_2026-08-01.sql).'}>
            <input type="number" disabled={!micNum} value={micNum?.proximo_numero ?? ''} onChange={(e) => setNumVal('MIC', 'proximo_numero', e.target.value)} style={{ ...inputCss, fontFamily: mono, opacity: micNum ? 1 : 0.55, cursor: micNum ? 'text' : 'not-allowed' }} />
          </Field>
          <Field label="Próximo nº do CRT" span={6} help={crtNum ? `Cód. AANT + sequência. Ex.: ${exemploNumeracao(crtNum)}` : 'Linha ainda não existe em numeracao_fiscal (rode db/numeracao_mic_crt_2026-08-01.sql).'}>
            <input type="number" disabled={!crtNum} value={crtNum?.proximo_numero ?? ''} onChange={(e) => setNumVal('CRT', 'proximo_numero', e.target.value)} style={{ ...inputCss, fontFamily: mono, opacity: crtNum ? 1 : 0.55, cursor: crtNum ? 'text' : 'not-allowed' }} />
          </Field>
          <div style={{ gridColumn: 'span 12', fontSize: 10.5, color: C.subtle, lineHeight: 1.5 }}>🚚 Os caminhões e carretas ficam em <b style={{ color: C.muted }}>Cadastros › Veículos</b>. O RNTRC é usado nos documentos de transporte (MIC/CRT).</div>
        </div></div>
      )}

      {/* E-mail (SMTP / IMAP) */}
      {active === 'email' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={card}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Envio de e-mail (SMTP)</div>
            <div style={{ fontSize: 11.5, color: C.subtle, marginBottom: 16, lineHeight: 1.5 }}>Servidor próprio para enviar DANFE/XML e mensagens. Para Gmail/Office365 use uma <b style={{ color: C.muted }}>senha de app</b>. Porta 587 = TLS · 465 = SSL.</div>
            <div style={grid}>
              <Field label="Servidor SMTP" span={6}><input value={mail.smtp_host ?? ''} placeholder="smtp.office365.com" onChange={(e) => setMl('smtp_host', e.target.value)} style={inputCss} /></Field>
              <Field label="Porta" span={2}><input type="number" value={mail.smtp_porta ?? 587} onChange={(e) => setMl('smtp_porta', Number(e.target.value) || 587)} style={{ ...inputCss, fontFamily: mono }} /></Field>
              <Field label="Segurança" span={4}>
                <div style={{ display: 'flex', gap: 8 }}>
                  {([['smtp_tls', 'TLS'], ['smtp_ssl', 'SSL']] as const).map(([f, l]) => (
                    <button key={f} type="button" onClick={() => setMl(f, !mail[f])} style={{ flex: 1, padding: '9px 0', borderRadius: 9, cursor: 'pointer', fontSize: 12, fontWeight: 700, border: `1px solid ${mail[f] ? C.accentEdge : C.border}`, background: mail[f] ? C.accentSoft : 'transparent', color: mail[f] ? C.accentBright : C.muted }}>{l}</button>
                  ))}
                </div>
              </Field>
              <Field label="E-mail de envio (remetente)" span={6}><input type="email" value={mail.smtp_remetente ?? ''} placeholder="exportacao@empresa.com" onChange={(e) => setMl('smtp_remetente', e.target.value)} style={inputCss} /></Field>
              <Field label="Nome do remetente" span={6}><input value={mail.smtp_remetente_nome ?? ''} placeholder="Exportadora Colorado" onChange={(e) => setMl('smtp_remetente_nome', e.target.value)} style={inputCss} /></Field>
              <Field label="Usuário / login SMTP" span={6}><input value={mail.smtp_usuario ?? ''} placeholder="(vazio = igual ao e-mail de envio)" onChange={(e) => setMl('smtp_usuario', e.target.value)} style={inputCss} /></Field>
              <Field label="Senha / senha de app" span={6}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input type={showSmtp ? 'text' : 'password'} value={mail.smtp_senha ?? ''} autoComplete="off" onChange={(e) => setMl('smtp_senha', e.target.value)} style={{ ...inputCss, fontFamily: mono }} />
                  <button type="button" onClick={() => setShowSmtp((v) => !v)} style={{ flex: 'none', width: 42, border: `1px solid ${C.border}`, background: 'transparent', color: C.muted, borderRadius: 9, cursor: 'pointer' }}>{showSmtp ? '🙈' : '👁'}</button>
                </div>
              </Field>
              <Field label="E-mail em cópia (CC) — opcional" span={6}><input type="email" value={mail.email_copia ?? ''} placeholder="copia@empresa.com" onChange={(e) => setMl('email_copia', e.target.value)} style={inputCss} /></Field>
            </div>
            <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
              <button type="button" onClick={testarEmail} disabled={testando || !mail.smtp_host} style={{ ...btnPrimary, opacity: (testando || !mail.smtp_host) ? 0.6 : 1 }}>{testando ? 'Testando…' : '📡 Testar conexão'}</button>
              {testMsg && <span style={{ fontSize: 12.5, fontWeight: 600, color: testMsg.ok ? C.accentBright : C.warn }}>{testMsg.ok ? '✓ ' : '⚠ '}{testMsg.text}</span>}
              <span style={{ fontSize: 10.5, color: C.subtle, marginLeft: 'auto' }}>O teste usa os dados acima (salve depois para persistir).</span>
            </div>
          </div>

          <div style={{ ...card, opacity: 0.92 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>Central de E-mails — IMAP</div>
              <button type="button" onClick={() => setMl('central_ativo', !mail.central_ativo)} style={{ padding: '6px 16px', borderRadius: 20, border: `1px solid ${mail.central_ativo ? C.accentEdge : C.border}`, background: mail.central_ativo ? C.accentSoft : 'transparent', color: mail.central_ativo ? C.accentBright : C.muted, fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>{mail.central_ativo ? 'Central ativa' : 'Central inativa'}</button>
            </div>
            <div style={{ fontSize: 11.5, color: C.subtle, marginBottom: 16, lineHeight: 1.5 }}>Recebimento de e-mails (caixa de entrada e histórico de saída) dentro do sistema. Configure o IMAP aqui e acompanhe em Utilitários › E-mails (abas Entrada e Saída).</div>
            <div style={grid}>
              <Field label="Servidor IMAP" span={6}><input value={mail.imap_host ?? ''} placeholder="imap.empresa.com (vazio = igual ao SMTP)" onChange={(e) => setMl('imap_host', e.target.value)} style={inputCss} /></Field>
              <Field label="Porta IMAP" span={3}><input type="number" value={mail.imap_porta ?? 993} onChange={(e) => setMl('imap_porta', Number(e.target.value) || 993)} style={{ ...inputCss, fontFamily: mono }} /></Field>
              <Field label="SSL" span={3}>
                <button type="button" onClick={() => setMl('imap_ssl', mail.imap_ssl === false ? true : !mail.imap_ssl)} style={{ width: '100%', padding: '9px 0', borderRadius: 9, cursor: 'pointer', fontSize: 12, fontWeight: 700, border: `1px solid ${mail.imap_ssl !== false ? C.accentEdge : C.border}`, background: mail.imap_ssl !== false ? C.accentSoft : 'transparent', color: mail.imap_ssl !== false ? C.accentBright : C.muted }}>{mail.imap_ssl !== false ? 'SSL ativo' : 'SSL inativo'}</button>
              </Field>
            </div>
            <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 14 }}>
              <button type="button" onClick={testarImap} disabled={testandoImap || (!mail.imap_host && !mail.smtp_host)} style={{ ...btnGhost, opacity: (testandoImap || (!mail.imap_host && !mail.smtp_host)) ? 0.6 : 1 }}>{testandoImap ? 'Testando…' : '📥 Testar IMAP'}</button>
              {testMsgImap && <span style={{ fontSize: 12.5, fontWeight: 600, color: testMsgImap.ok ? C.accentBright : C.warn }}>{testMsgImap.ok ? '✓ ' : '⚠ '}{testMsgImap.text}</span>}
            </div>
          </div>
        </div>
      )}

      {/* DU-E (Siscomex Portal Único) */}
      {active === 'due' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={card}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Parâmetros da DU-E</div>
            <div style={{ fontSize: 11.5, color: C.subtle, marginBottom: 16, lineHeight: 1.5 }}>
              Códigos do Portal Único (URF/recinto/formas) usados ao montar o XML da DU-E. {!isMaster && <span style={{ color: C.warn }}>Somente administrador (master) pode editar esta aba.</span>}
            </div>
            <div style={grid}>
              <Field label="Ambiente" span={4}>
                <select value={due.ambiente ?? 'validacao'} disabled={!isMaster} onChange={(e) => setDu('ambiente', e.target.value)} style={{ ...inputCss, opacity: isMaster ? 1 : 0.65, cursor: isMaster ? 'pointer' : 'not-allowed' }}>
                  <option value="validacao">Validação (homologação)</option>
                  <option value="producao">Produção</option>
                </select>
              </Field>
              <Field label="Role-Type" span={4} help="Header de autenticação no Siscomex. Padrão: IMPEXP.">{inpDu('role_type', { mono: true, maxLength: 12, ph: 'IMPEXP' })}</Field>
              <Field label="Forma de exportação (CUS)" span={4} help="AdditionalInformation CUS — padrão 1001 (conta própria).">{inpDu('forma_exportacao', { mono: true, maxLength: 5, ph: '1001' })}</Field>
              <Field label="URF despacho" span={3} help="Código da unidade de despacho, ex.: despachante da Colorado.">{inpDu('urf_despacho', { mono: true, maxLength: 7, ph: '0717700' })}</Field>
              <Field label="Recinto despacho" span={3}>{inpDu('recinto_despacho', { mono: true, maxLength: 7 })}</Field>
              <Field label="Tipo recinto despacho" span={3} help="281 alfandegado · 22 não-dom. · 19 domiciliar">{inpDu('tipo_recinto_despacho', { mono: true, maxLength: 3, ph: '281' })}</Field>
              <Field label="Via de transporte (TRA)" span={3} help="AdditionalInformation TRA, ex.: 4001.">{inpDu('via_transporte_especial', { mono: true, maxLength: 5, ph: '4001' })}</Field>
              <Field label="URF embarque" span={4} help="URF/recinto vêm do despachante da Colorado.">{inpDu('urf_embarque', { mono: true, maxLength: 7 })}</Field>
              <Field label="Recinto embarque" span={4}>{inpDu('recinto_embarque', { mono: true, maxLength: 7 })}</Field>
              <Field label="Tipo recinto embarque" span={4} help="281 alfandegado · 22 não-dom. · 19 domiciliar">{inpDu('tipo_recinto_embarque', { mono: true, maxLength: 3, ph: '281' })}</Field>
            </div>
          </div>

          {/* Atributos ATT_* por NCM — padrão da empresa (24/11/2026: o Portal recusou por ATT_1090 na 7308.30.00) */}
          <div style={card}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Atributos da DU-E por NCM</div>
            <div style={{ fontSize: 11.5, color: C.subtle, marginBottom: 14, lineHeight: 1.55 }}>
              Algumas NCMs exigem atributos no Portal Único (ex.: <code style={{ fontFamily: mono }}>ATT_1090</code> "Destaque" na 7308.30.00).
              A lista abaixo vem do <b style={{ color: C.muted }}>catálogo oficial do Siscomex</b> (atualizado todo dia) cruzado com o que a empresa exporta: escolha a opção uma vez por NCM
              e ela é preenchida <b style={{ color: C.muted }}>sozinha</b> nos itens ao criar a DU-E. A opção depende do produto — na dúvida, confira numa DU-E anterior do despachante.
            </div>
            {atrPend ? (
              <div style={{ fontSize: 12.5, color: C.warn, display: 'flex', gap: 8, alignItems: 'center' }}><IconWarn /> O banco desta empresa ainda não recebeu o cadastro de atributos. Avise o suporte SoftHam.</div>
            ) : (
              <>
                {/* O que o catálogo oficial exige para as NCMs que a empresa exporta — a "lista de tarefas". */}
                {!exigCatalogo ? (
                  <div style={{ fontSize: 12, color: C.subtle, marginBottom: 12 }}>Catálogo oficial de atributos ainda não carregado no servidor — use o cadastro manual abaixo.</div>
                ) : exig.length > 0 && (() => {
                  const faltando = exig.filter((r) => r.obrigatorio && !(r.valores || []).length).length;
                  return (
                    <div style={{ marginBottom: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, fontSize: 12.5 }}>
                        <b>NCMs que a empresa exporta e exigem atributo</b>
                        <span style={{ color: C.subtle }}>{new Set(exig.map((r) => r.ncm)).size} NCMs</span>
                        <span style={{ marginLeft: 'auto', fontFamily: mono, fontSize: 11, padding: '2px 8px', borderRadius: 999, color: faltando ? C.warn : C.accentBright, border: `1px solid ${faltando ? C.border : C.accentEdge}`, background: faltando ? undefined : C.accentSoft }}>
                          {faltando ? `${faltando} faltando definir` : 'todas definidas'}
                        </span>
                      </div>
                      <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, maxHeight: 380, overflowY: 'auto' }}>
                        {exig.map((r: any) => {
                          const chave = `${r.ncm}|${r.codigo}`;
                          const definidos: string[] = r.valores || [];
                          const dom: any[] = r.dominio || [];
                          const descDe = (v: string) => dom.find((d) => d.codigo === v)?.descricao;
                          return (
                            <div key={chave} style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr 150px', gap: 12, padding: '10px 12px', borderBottom: `1px solid ${C.border}`, alignItems: 'center', fontSize: 12.5 }}>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontFamily: mono, fontWeight: 700 }}>{fmtNcm(r.ncm)} <span style={{ fontWeight: 400, color: C.subtle, fontSize: 11 }}>· {r.itens} {r.itens === 1 ? 'item' : 'itens'}</span></div>
                                <div title={r.ncm_descricao || ''} style={{ color: C.muted, fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.ncm_descricao || '—'}</div>
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div title={r.orientacao_preenchimento || r.informacao_adicional || ''}>
                                  <span style={{ fontFamily: mono, fontSize: 11, color: C.subtle }}>{r.codigo}</span> {r.nome_apresentacao || r.nome}{r.obrigatorio ? '' : <span style={{ color: C.subtle }}> (opcional)</span>}
                                </div>
                                {definidos.length > 0 ? (
                                  <div style={{ color: C.accentBright, fontSize: 12 }}>{definidos.map((v) => `${v}${descDe(v) ? ' — ' + descDe(v) : ''}`).join(' · ')}</div>
                                ) : isMaster && dom.length > 0 ? (
                                  <select value={escolhaAtr[chave] || ''} onChange={(e) => setEscolhaAtr((o) => ({ ...o, [chave]: e.target.value }))} style={{ ...inputCss, marginTop: 4, padding: '6px 8px', fontSize: 12 }}>
                                    <option value="">Escolha a opção que descreve o produto…</option>
                                    {dom.map((d) => <option key={d.codigo} value={d.codigo}>{d.codigo} — {d.descricao}</option>)}
                                  </select>
                                ) : (
                                  <div style={{ color: C.subtle, fontSize: 11.5 }}>{dom.length ? 'Ainda não definido.' : 'Campo livre — use o cadastro manual abaixo.'}</div>
                                )}
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                {definidos.length > 0 ? (
                                  <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', color: C.accentBright, fontSize: 12 }}><IconCheck /> definido</span>
                                ) : isMaster && dom.length > 0 ? (
                                  <button type="button" onClick={() => definirExigido(r)} disabled={!escolhaAtr[chave] || salvandoAtr === chave} style={{ ...btnPrimary, padding: '6px 12px', fontSize: 12, opacity: (!escolhaAtr[chave] || salvandoAtr === chave) ? 0.6 : 1 }}>{salvandoAtr === chave ? 'Gravando…' : 'Definir'}</button>
                                ) : (
                                  <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', color: C.warn, fontSize: 12 }}><IconWarn /> falta</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>Definidos pela empresa</div>
                <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden', marginBottom: 12 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '120px 120px 100px 1fr 60px', gap: 8, padding: '8px 12px', fontFamily: mono, fontSize: 10, textTransform: 'uppercase', letterSpacing: '.06em', color: C.subtle, borderBottom: `1px solid ${C.border}` }}>
                    <span>NCM</span><span>Atributo</span><span>Valor</span><span>Descrição</span><span />
                  </div>
                  {atrs.length === 0 && <div style={{ padding: 12, fontSize: 12.5, color: C.subtle }}>Nenhum atributo cadastrado.</div>}
                  {atrs.map((a: any) => (
                    <div key={a.id} style={{ display: 'grid', gridTemplateColumns: '120px 120px 100px 1fr 60px', gap: 8, padding: '8px 12px', fontSize: 12.5, borderBottom: `1px solid ${C.border}`, alignItems: 'center' }}>
                      <span style={{ fontFamily: mono }}>{fmtNcm(a.ncm)}</span>
                      <span style={{ fontFamily: mono }}>{a.codigo}</span>
                      <span style={{ fontFamily: mono, fontWeight: 700 }}>{a.valor}</span>
                      <span style={{ color: C.muted }}>{a.descricao || '—'}</span>
                      {isMaster ? <button type="button" onClick={() => excluirAtr(a.id)} title="Excluir" style={{ background: 'none', border: 'none', color: C.warn, cursor: 'pointer', fontSize: 12 }}>excluir</button> : <span />}
                    </div>
                  ))}
                </div>
                {isMaster && (
                  <div style={grid}>
                    <Field label="NCM" span={3}><input value={novoAtr.ncm} maxLength={10} placeholder="7308.30.00" onChange={(e) => setNovoAtr((o) => ({ ...o, ncm: e.target.value }))} style={{ ...inputCss, fontFamily: mono }} /></Field>
                    <Field label="Atributo" span={3}><input value={novoAtr.codigo} maxLength={20} placeholder="ATT_1090" onChange={(e) => setNovoAtr((o) => ({ ...o, codigo: e.target.value.toUpperCase() }))} style={{ ...inputCss, fontFamily: mono }} /></Field>
                    <Field label="Valor" span={2}><input value={novoAtr.valor} maxLength={100} placeholder="99" onChange={(e) => setNovoAtr((o) => ({ ...o, valor: e.target.value }))} style={{ ...inputCss, fontFamily: mono }} /></Field>
                    <Field label="Descrição (opcional)" span={4}><input value={novoAtr.descricao} maxLength={200} placeholder="Destaque - DEMAIS" onChange={(e) => setNovoAtr((o) => ({ ...o, descricao: e.target.value }))} style={inputCss} /></Field>
                  </div>
                )}
                {msgAtr && <div style={{ marginTop: 12, padding: 10, fontSize: 12.5, borderRadius: 10, display: 'flex', gap: 8, alignItems: 'center', color: msgAtr.ok ? C.accentBright : C.warn, border: `1px solid ${msgAtr.ok ? C.accentEdge : C.border}`, background: msgAtr.ok ? C.accentSoft : undefined }}>{msgAtr.ok ? <IconCheck /> : <IconWarn />} {msgAtr.text}</div>}
                {isMaster && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                    <button type="button" onClick={incluirAtr} disabled={!novoAtr.ncm || !novoAtr.codigo || !novoAtr.valor} style={{ ...btnPrimary, opacity: (!novoAtr.ncm || !novoAtr.codigo || !novoAtr.valor) ? 0.6 : 1 }}>Adicionar atributo</button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Credencial do Portal Único — chave de acesso do responsável legal (24/11/2026) */}
          {(() => {
            const todas = due.chave_acesso || {};
            const st = todas[chvAmb] || {};
            const nomeAmb = (a: string) => (a === 'producao' ? 'Produção' : 'Validação (testes)');
            const vencendo = st.dias_para_expirar != null && st.dias_para_expirar <= 30;
            const dataBR = (s?: string | null) => (s ? s.split('-').reverse().join('/') : '—');
            const cpfFmt = (s?: string | null) => (s && s.length === 11 ? `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${s.slice(9)}` : (s || '—'));
            const dis = !isMaster || savingChv;
            const inpCss = { ...inputCss, opacity: isMaster ? 1 : 0.65, cursor: isMaster ? 'text' : 'not-allowed' } as React.CSSProperties;
            return (
              <div style={{ ...card, borderColor: st.configurada ? (vencendo ? C.warn : C.accentEdge) : C.border }}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Credencial do Portal Único (chave de acesso)</div>
                <div style={{ fontSize: 11.5, color: C.subtle, marginBottom: 14, lineHeight: 1.55 }}>
                  O AduanExp registra a DU-E <b style={{ color: C.muted }}>em nome do responsável legal</b>, usando a chave de acesso que ele gera no Portal Único
                  (ícone do usuário → <i>Perfil do Usuário</i> → <i>Chaves de acesso</i>, tipo Pessoa Física, perfil IMPEXP).
                  O segredo é gravado <b style={{ color: C.muted }}>criptografado</b> e nunca é mostrado de novo.
                </div>

                <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                  {(['producao', 'validacao'] as const).map((a) => {
                    const sx = todas[a] || {};
                    const sel = chvAmb === a;
                    return (
                      <button key={a} type="button" onClick={() => { setChvAmb(a); setMsgChv(null); setChv({ client_id: '', client_secret: '', cpf_titular: '', expira_em: '' }); }}
                        style={{ ...btnPrimary, background: sel ? C.accentSoft : 'transparent', color: sel ? C.accentBright : C.muted, border: `1px solid ${sel ? C.accentEdge : C.border}`, display: 'flex', alignItems: 'center', gap: 6 }}>
                        {nomeAmb(a)} · <span style={{ color: sx.configurada ? C.accentBright : C.subtle }}>{sx.migracao_pendente ? 'pendente' : (sx.configurada ? 'configurada' : 'sem chave')}</span>
                      </button>
                    );
                  })}
                </div>

                {st.migracao_pendente ? (
                  <div style={{ fontSize: 12.5, color: C.warn, display: 'flex', gap: 8, alignItems: 'center' }}><IconWarn /> O banco desta empresa ainda não recebeu a atualização da chave de acesso. Avise o suporte SoftHam.</div>
                ) : (
                  <>
                    <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 12.5, marginBottom: 14, padding: '10px 12px', border: `1px solid ${C.border}`, borderRadius: 10 }}>
                      <span>{nomeAmb(chvAmb)}: <b style={{ color: st.configurada ? C.accentBright : C.subtle }}>{st.configurada ? 'configurada' : 'não configurada'}</b></span>
                      {st.configurada && <span>Client-Id: <code style={{ fontFamily: mono }}>{st.client_id_mascarado}</code></span>}
                      {st.cpf_titular && <span>Titular (CPF): <b>{cpfFmt(st.cpf_titular)}</b></span>}
                      {st.expira_em && <span>Validade: <b style={{ color: vencendo ? C.warn : undefined }}>{dataBR(st.expira_em)}</b>{st.dias_para_expirar != null && ` (${st.dias_para_expirar < 0 ? 'VENCIDA' : `${st.dias_para_expirar} dias`})`}</span>}
                    </div>

                    <div style={grid}>
                      <Field label={st.configurada ? 'Nova chave (Client-Id)' : 'Chave (Client-Id)'} span={6}>
                        <input value={chv.client_id} disabled={dis} autoComplete="off" spellCheck={false} maxLength={200} onChange={(e) => setCh('client_id', e.target.value.trim())} style={{ ...inpCss, fontFamily: mono }} />
                      </Field>
                      <Field label="Segredo (Client-Secret)" span={6} help="Colado do Portal. Some da tela ao salvar.">
                        <input type="password" value={chv.client_secret} disabled={dis} autoComplete="new-password" spellCheck={false} maxLength={500} onChange={(e) => setCh('client_secret', e.target.value.trim())} style={{ ...inpCss, fontFamily: mono }} />
                      </Field>
                      <Field label="CPF do titular da chave" span={6} help="Quem gerou a chave (normalmente o responsável legal).">
                        <input value={chv.cpf_titular} disabled={dis} inputMode="numeric" maxLength={14} placeholder="000.000.000-00" onChange={(e) => setCh('cpf_titular', e.target.value)} style={inpCss} />
                      </Field>
                      <Field label="Validade da chave" span={6} help="A data que o Portal mostrou ao gerar a chave.">
                        <input type="date" value={chv.expira_em} disabled={dis} onChange={(e) => setCh('expira_em', e.target.value)} style={inpCss} />
                      </Field>
                    </div>

                    {msgChv && <div style={{ marginTop: 12, padding: 10, fontSize: 12.5, borderRadius: 10, display: 'flex', gap: 8, alignItems: 'center', color: msgChv.ok ? C.accentBright : C.warn, border: `1px solid ${msgChv.ok ? C.accentEdge : C.border}`, background: msgChv.ok ? C.accentSoft : undefined }}>{msgChv.ok ? <IconCheck /> : <IconWarn />} {msgChv.text}</div>}

                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14, justifyContent: 'flex-end' }}>
                      {st.configurada && <button type="button" onClick={apagarChaveDue} disabled={dis} style={{ ...btnPrimary, background: 'transparent', color: C.warn, border: `1px solid ${C.border}`, opacity: dis ? 0.6 : 1 }}>Apagar chave</button>}
                      {st.configurada && <button type="button" onClick={testarChaveDue} disabled={dis || testandoChv} title="Só autentica — não lê nem grava DU-E. O Portal exige 60 s entre tentativas." style={{ ...btnPrimary, background: 'transparent', color: C.accentBright, border: `1px solid ${C.accentEdge}`, opacity: (dis || testandoChv) ? 0.6 : 1 }}>{testandoChv ? 'Testando…' : `Testar (${chvAmb === 'producao' ? 'produção' : 'validação'})`}</button>}
                      <button type="button" onClick={salvarChaveDue} disabled={dis || !chv.client_id || !chv.client_secret || !chv.cpf_titular || !chv.expira_em} style={{ ...btnPrimary, opacity: (dis || !chv.client_id || !chv.client_secret || !chv.cpf_titular || !chv.expira_em) ? 0.6 : 1 }}>{savingChv ? 'Salvando…' : (st.configurada ? 'Substituir chave' : 'Salvar chave')}</button>
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          <div style={{ ...card, borderColor: due.registro_habilitado ? C.warn : C.border }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IconLock /> Trava de registro no Siscomex
            </div>
            <div style={{ fontSize: 11.5, color: C.warn, marginBottom: 14, lineHeight: 1.5, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <span style={{ flex: 'none', marginTop: 1 }}><IconWarn /></span>
              <span>Destrava a transmissão REAL ao Siscomex — a DU-E exige NF-e de <b>PRODUÇÃO</b>. O AduanExp já emite NF-e em produção desde 08/2026; no ambiente de validação a DU-E também usa NF-e de produção (sem efeito jurídico).</span>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 12.5, color: isMaster ? C.text : C.subtle, cursor: isMaster ? 'pointer' : 'not-allowed', marginBottom: 12 }}>
              <input type="checkbox" checked={!!due.registro_habilitado} disabled={!isMaster} onChange={(e) => setDu('registro_habilitado', e.target.checked)} />
              registro_habilitado (chave do tenant) — {due.registro_habilitado ? 'LIGADA' : 'desligada'}
              {!isMaster && <span style={{ fontSize: 10.5, color: C.subtle }}>· só administrador</span>}
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, padding: '9px 12px', border: `1px solid ${C.border}`, borderRadius: 9, background: C.input, color: C.muted }}>
              {due.registro_habilitado_env ? <span style={{ color: C.accentBright, display: 'flex' }}><IconCheck /></span> : <span style={{ color: C.subtle, display: 'flex' }}><IconWarn /></span>}
              <span>2ª chave (servidor) <code style={{ fontFamily: mono }}>DUE_REGISTRO_HABILITADO</code>: <b style={{ color: due.registro_habilitado_env ? C.accentBright : C.subtle }}>{due.registro_habilitado_env ? 'ligada' : 'desligada'}</b> — somente leitura aqui.</span>
            </div>
            <div style={{ fontSize: 12, color: C.subtle, marginTop: 10, lineHeight: 1.5 }}>
              Vale para <b style={{ color: C.muted }}>registrar e retificar</b>. Em <b style={{ color: C.muted }}>validação</b> (teste) basta esta chave da empresa.
              Em <b style={{ color: C.muted }}>produção</b>, que vale perante a Receita, as <b style={{ color: C.muted }}>duas</b> precisam estar ligadas: esta e a do servidor.
            </div>
          </div>

          {erroDue && <div style={{ padding: 11, color: C.warn, fontSize: 12.5, border: `1px solid ${C.border}`, borderRadius: 10, display: 'flex', gap: 8, alignItems: 'center' }}><IconWarn /> {erroDue}</div>}
          {okDue && <div style={{ padding: 11, color: C.accentBright, fontSize: 12.5, border: `1px solid ${C.accentEdge}`, borderRadius: 10, background: C.accentSoft, display: 'flex', gap: 8, alignItems: 'center' }}><IconCheck /> {okDue}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button data-atalho="salvar" type="button" onClick={salvarDue} disabled={savingDue || !isMaster} title={!isMaster ? 'Somente administrador (master) pode salvar' : undefined} style={{ ...btnPrimary, opacity: (savingDue || !isMaster) ? 0.6 : 1, cursor: (savingDue || !isMaster) ? 'not-allowed' : 'pointer' }}>{savingDue ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </div>
      )}

      {erro && <div style={{ marginTop: 16, padding: 11, color: C.warn, fontSize: 12.5, border: `1px solid ${C.border}`, borderRadius: 10 }}>⚠ {erro}</div>}
      {ok && <div style={{ marginTop: 16, padding: 11, color: C.accentBright, fontSize: 12.5, border: `1px solid ${C.accentEdge}`, borderRadius: 10, background: C.accentSoft }}>✓ {ok}</div>}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
        <button style={btnGhost} onClick={() => window.history.back()}>Fechar</button>
        <button data-atalho="salvar" style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }} onClick={salvar} disabled={saving}>{saving ? 'Salvando…' : 'Salvar configuração'}</button>
      </div>
    </div>
  );
}
