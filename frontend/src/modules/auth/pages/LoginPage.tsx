import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/shared/lib/api';
import { useAuthStore } from '@/shared/stores/useAuthStore';
import '@/shared/styles/identidade.css';

const maskCnpj = (v: string) =>
  v.replace(/\D/g, '').slice(0, 14)
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');

export function LoginPage() {
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);

  const [cnpj, setCnpj] = useState(() => localStorage.getItem('ae_saved_cnpj') || '');
  const [nome, setNome] = useState(() => localStorage.getItem('ae_saved_nome') || '');
  const [sobrenome, setSobrenome] = useState(() => localStorage.getItem('ae_saved_sobrenome') || '');
  const [senha, setSenha] = useState(''); // nunca é lembrada
  const [lembrar, setLembrar] = useState(() => localStorage.getItem('ae_remember') === 'true');
  const [showSenha, setShowSenha] = useState(false);
  const [erro, setErro] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setBusy(true);
    try {
      const { data } = await api.post('/auth/login', { cnpj, nome, sobrenome, senha });
      if (lembrar) {
        localStorage.setItem('ae_saved_cnpj', cnpj);
        localStorage.setItem('ae_saved_nome', nome);
        localStorage.setItem('ae_saved_sobrenome', sobrenome);
        localStorage.setItem('ae_remember', 'true');
      } else {
        localStorage.removeItem('ae_saved_cnpj');
        localStorage.removeItem('ae_saved_nome');
        localStorage.removeItem('ae_saved_sobrenome');
        localStorage.removeItem('ae_remember');
      }
      login({ user: data.user, token: data.token });
      navigate('/');
    } catch (err: any) {
      setErro(err?.response?.data?.message || 'Falha ao autenticar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="id-raiz idc-raiz idl-login">
      <form onSubmit={onSubmit}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <img src="/aduanexp-icon.webp" alt="AduanExp" width={56} height={56} style={{ display: 'inline-block' }} />
          <div className="id-titulo" style={{ fontSize: 26, fontWeight: 800, marginTop: 8, textTransform: 'uppercase', letterSpacing: '-0.01em', color: '#fff' }}>
            Aduan<span style={{ color: 'var(--ae-brand-green, #0E9A4A)' }}>Exp</span>
          </div>
          <div className="idl-rotulo" style={{ marginTop: 4, letterSpacing: '.14em' }}>Sistema de Gestão Aduaneira</div>
        </div>

        <div className="id-cartao" style={{ padding: 22 }}>
          <div className="idl-rotulo">Acesso Restrito</div>

          <div style={{ marginTop: 14 }}>
            <label className="idl-rotulo">CNPJ</label>
            <input className="idl-campo" value={cnpj} onChange={(e) => setCnpj(maskCnpj(e.target.value))}
              placeholder="00.000.000/0000-00" inputMode="numeric" autoComplete="off" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginTop: 12 }}>
            <div>
              <label className="idl-rotulo">Nome</label>
              <input className="idl-campo" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" />
            </div>
            <div>
              <label className="idl-rotulo">Sobrenome</label>
              <input className="idl-campo" value={sobrenome} onChange={(e) => setSobrenome(e.target.value)} autoComplete="off" />
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            <label className="idl-rotulo">Senha</label>
            <div style={{ position: 'relative' }}>
              <input className="idl-campo" type={showSenha ? 'text' : 'password'} value={senha}
                onChange={(e) => setSenha(e.target.value)} autoComplete="off" />
              <button type="button" className="id-icone" onClick={() => setShowSenha((s) => !s)}
                style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', color: 'var(--id-texto-2)', fontSize: 12 }}>
                {showSenha ? 'ocultar' : 'ver'}
              </button>
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, color: 'var(--id-texto-2)', fontSize: 12.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} style={{ accentColor: 'var(--id-teal-marca)' }} />
            Lembrar credenciais
          </label>

          {erro && <div style={{ marginTop: 12, color: 'var(--id-aviso)', fontSize: 12.5 }}>{erro}</div>}

          <button type="submit" disabled={busy} className="id-btn id-btn--acao"
            style={{ width: '100%', justifyContent: 'center', marginTop: 16, height: 42 }}>
            {busy ? 'Autenticando…' : 'Autenticar Acesso'}
          </button>
        </div>

        <div className="idl-rotulo" style={{ textAlign: 'center', marginTop: 16 }}>Conexão criptografada SSL ativa</div>
      </form>
    </div>
  );
}
