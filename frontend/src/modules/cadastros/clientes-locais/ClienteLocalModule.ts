import { CrudModule } from '@/shared/crud/CrudModule';
import type { CrudField, CrudColumn, CrudCompletude } from '@/shared/crud/CrudModule';

export class ClienteLocalModule extends CrudModule {
  endpoint = 'cadastros/clientes-locais';
  title = 'Clientes Locais';
  descricao = 'Mercado interno — quem compra o saldo que não coube na exportação.';
  heroImg = 'clientes-locais.webp';
  singular = 'Cliente Local';

  fields: CrudField[] = [
    // Identificação
    { name: 'tipo', label: 'Tipo', type: 'select', span: 2, section: 'Identificação', options: [{ value: 'J', label: 'Jurídica' }, { value: 'F', label: 'Física' }] },
    { name: 'cpf_cnpj', label: 'CNPJ / CPF', span: 5, section: 'Identificação', mono: true, mask: 'cnpj', placeholder: '00.000.000/0000-00' },
    { name: 'inscricao_estadual', label: 'Inscrição Estadual', span: 3, section: 'Identificação', mono: true },
    { name: 'ativo', label: 'Situação', type: 'switch', span: 2, section: 'Identificação' },
    { name: 'nome', label: 'Razão Social / Nome', span: 12, section: 'Identificação', required: true },
    { name: 'nome_fantasia', label: 'Nome Fantasia', span: 12, section: 'Identificação' },
    // Endereço
    { name: 'cep', label: 'CEP', span: 3, section: 'Endereço', mono: true, mask: 'cep', placeholder: '00000-000' },
    { name: 'endereco', label: 'Endereço', span: 7, section: 'Endereço' },
    { name: 'numero', label: 'Número', span: 2, section: 'Endereço' },
    { name: 'bairro', label: 'Bairro', span: 10, section: 'Endereço' },
    { name: 'uf', label: 'UF', span: 2, section: 'Endereço', maxLength: 2 },
    // Contato
    { name: 'telefone', label: 'Telefone', span: 4, section: 'Contato', placeholder: '(00) 0000-0000' },
    { name: 'celular', label: 'Celular', span: 4, section: 'Contato', placeholder: '(00) 00000-0000' },
    { name: 'email', label: 'E-mail', type: 'email', span: 4, section: 'Contato' },
    { name: 'observacoes', label: 'Observações', type: 'textarea', span: 12, section: 'Contato' },
    // Comercial
    { name: 'percentual_acrescimo', label: '% Acréscimo (s/ base exportação)', type: 'number', span: 4, section: 'Comercial' },
  ];

  completude: CrudCompletude[] = [
    { rotulo: 'CNPJ/CPF', campo: 'cpf_cnpj', ok: (f) => String(f.cpf_cnpj || '').replace(/\D/g, '').length >= 11 },
    { rotulo: 'Razão social', campo: 'nome' },
    { rotulo: 'Inscrição estadual', campo: 'inscricao_estadual' },
    { rotulo: 'CEP e endereço', ok: (f) => String(f.cep || '').replace(/\D/g, '').length === 8 && !!f.endereco },
    { rotulo: 'UF', campo: 'uf' },
    { rotulo: 'Telefone ou e-mail', ok: (f) => !!(f.telefone || f.celular || f.email) },
  ];

  columns: CrudColumn[] = [
    { key: 'nome', label: 'Cliente', render: (r) => (r.nome_fantasia ? `${r.nome} · ${r.nome_fantasia}` : r.nome) },
    { key: 'cpf_cnpj', label: 'CNPJ / CPF' },
    { key: 'uf', label: 'UF' },
    { key: 'telefone', label: 'Telefone' },
    { key: 'ativo', label: 'Situação', render: (r) => (r.ativo ? 'Ativo' : 'Inativo') },
  ];
}
