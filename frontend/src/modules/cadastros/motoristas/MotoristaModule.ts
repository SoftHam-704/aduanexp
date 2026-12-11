import { CrudModule } from '@/shared/crud/CrudModule';
import type { CrudCompletude, CrudField, CrudColumn } from '@/shared/crud/CrudModule';

export class MotoristaModule extends CrudModule {
  endpoint = 'cadastros/motoristas';
  title = 'Motoristas';
  descricao = 'Condutores do MIC — titular e en-lastre.';
  heroImg = 'motoristas.webp';
  singular = 'Motorista';

  fields: CrudField[] = [
    { name: 'nome', label: 'Nome Completo', span: 12, section: 'Dados', required: true, placeholder: 'Ex.: João da Silva' },
    { name: 'cpf', label: 'CPF', span: 4, section: 'Dados', mono: true, mask: 'cpf', placeholder: '000.000.000-00' },
    // Documento de identidade — RG (Brasil) ou Cédula de Identidad (Paraguai). SEM máscara:
    // `mask: 'cpf'` corta em 11 dígitos e deformaria uma cédula de 7 (06/08/2026).
    // Vai no campo 36 do MIC, que a aduana paraguaia confere.
    { name: 'rg_cedula', label: 'RG / Cédula Identidad', span: 4, section: 'Dados', mono: true, placeholder: 'RG ou Cédula (PY)' },
    // CCT (26/11/2026): tipo do documento acima — condutor estrangeiro vai no XML como nome + documento + tipo.
    { name: 'documento_tipo', label: 'Tipo do documento', type: 'select', span: 4, section: 'Dados', options: [
      { value: 'RG', label: 'RG / Cédula' }, { value: 'CI', label: 'CI (Cédula de Identidad)' },
      { value: 'PAS', label: 'Passaporte' }, { value: 'DNI', label: 'DNI' },
    ] },
    { name: 'telefone', label: 'Telefone', span: 4, section: 'Dados', placeholder: '(00) 00000-0000' },
    { name: 'ativo', label: 'Situação', type: 'switch', span: 12, section: 'Dados' },
    { name: 'cnh', label: 'CNH', span: 5, section: 'Dados', mono: true, placeholder: 'Nº do documento' },
    { name: 'cnh_categoria', label: 'Categoria', span: 3, section: 'Dados', maxLength: 3, placeholder: 'Cat.' },
    { name: 'cnh_vencimento', label: 'Vencimento CNH', type: 'date', span: 4, section: 'Dados' },
    { name: 'email', label: 'E-mail', type: 'email', span: 12, section: 'Dados', placeholder: 'motorista@email.com' },
    { name: 'observacoes', label: 'Observações', type: 'textarea', span: 12, section: 'Dados' },
  ];

  completude: CrudCompletude[] = [
    { rotulo: 'Nome', campo: 'nome' },
    { rotulo: 'CPF ou RG/Cédula', ok: (f) => !!(String(f.cpf || '').replace(/\D/g, '').length === 11 || f.rg_cedula) },
    { rotulo: 'Tipo do documento', ok: (f) => !!f.documento_tipo || String(f.cpf || '').replace(/\D/g, '').length === 11 },
    { rotulo: 'CNH e categoria', ok: (f) => !!(f.cnh && f.cnh_categoria) },
    { rotulo: 'CNH em dia', ok: (f) => !!f.cnh_vencimento && String(f.cnh_vencimento).slice(0, 10) >= new Date().toISOString().slice(0, 10) },
    { rotulo: 'Telefone', campo: 'telefone' },
  ];

  columns: CrudColumn[] = [
    { key: 'nome', label: 'Motorista' },
    { key: 'cpf', label: 'CPF' },
    { key: 'rg_cedula', label: 'RG / Cédula', render: (r) => r.rg_cedula || '—' },
    { key: 'cnh', label: 'CNH', render: (r) => (r.cnh ? `${r.cnh}${r.cnh_categoria ? ' · ' + r.cnh_categoria : ''}` : '—') },
    { key: 'telefone', label: 'Telefone' },
    { key: 'ativo', label: 'Situação', render: (r) => (r.ativo ? 'Ativo' : 'Inativo') },
  ];

  toForm(row: any) {
    return { ...super.toForm(row), cnh_vencimento: row?.cnh_vencimento ? String(row.cnh_vencimento).slice(0, 10) : '' };
  }
}
