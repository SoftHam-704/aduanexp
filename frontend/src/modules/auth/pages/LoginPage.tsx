import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/shared/lib/api';
import { useAuthStore } from '@/shared/stores/useAuthStore';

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

  const label: React.CSSProperties = {
    fontFamily: 'var(--ae-font-mono)', fontSize: 'var(--ae-fs-10)', textTransform: 'uppercase',
    letterSpacing: 'var(--ae-ls-label)', color: 'var(--ae-text-subtle)', display: 'block', marginBottom: 6,
  };
  const input: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box', background: 'var(--ae-input-bg)',
    border: '1px solid var(--ae-border)', borderRadius: 10, color: 'var(--ae-text)',
    fontSize: 'var(--ae-fs-13)', padding: '11px 13px', outline: 'none', height: 42,
  };

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--ae-bg-grad)', padding: 24 }}>
      <form onSubmit={onSubmit} style={{ width: 380, maxWidth: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <img src="/aduanexp-icon.webp" alt="AduanExp" width={56} height={56} style={{ display: 'inline-block' }} />
          <div style={{ fontSize: 'var(--ae-fs-24)', fontWeight: 800, marginTop: 8, textTransform: 'uppercase', letterSpacing: '-0.01em' }}>
            Aduan<span style={{ color: 'var(--ae-brand-green, #0E9A4A)' }}>Exp</span>
          </div>
          <div style={{ ...label, marginTop: 4, letterSpacing: '.14em' }}>Sistema de Gestão Aduaneira</div>
        </div>

        <div style={{
          background: 'var(--ae-glass)', backdropFilter: 'blur(16px)',
          border: '1px solid var(--ae-glass-border)', borderRadius: 16, padding: 22,
          boxShadow: 'var(--ae-shadow-card, 0 10px 28px -20px rgba(0,0,0,.6))',
        }}>
          <div style={{ ...label }}>Acesso Restrito</div>

          <div style={{ marginTop: 14 }}>
            <label style={label}>CNPJ</label>
            <input style={input} value={cnpj} onChange={(e) => setCnpj(maskCnpj(e.target.value))}
              placeholder="00.000.000/0000-00" inputMode="numeric" autoComplete="off" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}>
            <div>
              <label style={label}>Nome</label>
              <input style={input} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" />
            </div>
            <div>
              <label style={label}>Sobrenome</label>
              <input style={input} value={sobrenome} onChange={(e) => setSobrenome(e.target.value)} autoComplete="off" />
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            <label style={label}>Senha</label>
            <div style={{ position: 'relative' }}>
              <input style={input} type={showSenha ? 'text' : 'password'} value={senha}
                onChange={(e) => setSenha(e.target.value)} autoComplete="off" />
              <button type="button" onClick={() => setShowSenha((s) => !s)}
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', color: 'var(--ae-text-subtle)', cursor: 'pointer', fontSize: 11 }}>
                {showSenha ? 'ocultar' : 'ver'}
              </button>
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, color: 'var(--ae-text-muted)', fontSize: 'var(--ae-fs-12)', cursor: 'pointer' }}>
            <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
            Lembrar credenciais
          </label>

          {erro && <div style={{ marginTop: 12, color: 'var(--ae-warning)', fontSize: 'var(--ae-fs-12)' }}>{erro}</div>}

          <button type="submit" disabled={busy}
            style={{ width: '100%', marginTop: 16, padding: '12px', borderRadius: 999, border: 'none',
              background: 'var(--ae-grad-brand, #19B682)', color: '#fff', fontWeight: 600,
              fontSize: 'var(--ae-fs-13)', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
            {busy ? 'Autenticando…' : 'Autenticar Acesso'}
          </button>
        </div>

        <div style={{ textAlign: 'center', marginTop: 16, ...label }}>Conexão criptografada SSL ativa</div>
      </form>
    </div>
  );
}
