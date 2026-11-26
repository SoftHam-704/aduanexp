import { CrudModule } from '@/shared/crud/CrudModule';
import type { CrudField, CrudColumn } from '@/shared/crud/CrudModule';

// 3 níveis (valor = perfil gravado no banco · rótulo amigável)
const NIVEL = [
  { value: 'OPERADOR', label: 'Operador' },
  { value: 'GERENCIA', label: 'Gerência' },
  { value: 'ADMIN', label: 'Master' },
];
const NIVEL_HELP: Record<string, string> = {
  OPERADOR: 'Acesso operacional — cadastros e lançamentos do dia a dia.',
  GERENCIA: 'Acesso gerencial — relatórios e supervisão das operações.',
  ADMIN: 'Acesso total, inclusive gestão de usuários e configurações.',
};
const NIVEL_LABEL: Record<string, string> = { OPERADOR: 'Operador', GERENCIA: 'Gerência', ADMIN: 'Master' };

export class UsuarioModule extends CrudModule {
  endpoint = 'cadastros/usuarios';
  title = 'Usuários';
  descricao = 'Quem acessa o sistema e com qual papel.';
  heroImg = 'usuarios.webp';
  singular = 'Usuário';

  fields: CrudField[] = [
    { name: 'nome', label: 'Nome', span: 6, section: 'Dados', required: true },
    { name: 'sobrenome', label: 'Sobrenome', span: 6, section: 'Dados', required: true },
    { name: 'usuario', label: 'Login (usuário)', span: 6, section: 'Dados', mono: true, placeholder: 'opcional' },
    { name: 'ativo', label: 'Situação', type: 'switch', span: 6, section: 'Dados' },
    { name: 'perfil', label: 'Nível de Permissão', type: 'select', span: 12, section: 'Dados', required: true, options: NIVEL, optionHelp: NIVEL_HELP },
    { name: 'senha', label: 'Senha', type: 'password', span: 12, section: 'Dados', required: true, confirm: true },
  ];

  columns: CrudColumn[] = [
    { key: 'usuario', label: 'Login', render: (r) => r.usuario || '—' },
    { key: 'nome', label: 'Nome', render: (r) => `${r.nome} ${r.sobrenome}` },
    { key: 'perfil', label: 'Nível', render: (r) => NIVEL_LABEL[r.perfil] || r.perfil },
    { key: 'ativo', label: 'Situação', render: (r) => (r.ativo ? 'Ativo' : 'Inativo') },
  ];

  emptyForm() {
    return { ...super.emptyForm(), perfil: 'OPERADOR' };
  }
}
