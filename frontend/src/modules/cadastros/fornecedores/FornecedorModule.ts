import { CrudModule } from '@/shared/crud/CrudModule';
import type { CrudField, CrudColumn, CrudCompletude } from '@/shared/crud/CrudModule';

export class FornecedorModule extends CrudModule {
  endpoint = 'cadastros/fornecedores';
  title = 'Fornecedores';
  descricao = 'Indústrias das notas de entrada — a origem do estoque que vai para fora.';
  heroImg = 'fornecedores.webp';
  singular = 'Fornecedor';

  fields: CrudField[] = [
    // Identificação
    { name: 'tipo', label: 'Tipo', type: 'select', span: 2, section: 'Identificação', options: [{ value: 'J', label: 'Jurídica' }, { value: 'F', label: 'Física' }] },
    { name: 'cnpj', label: 'CNPJ / CPF', span: 5, section: 'Identificação', mono: true, mask: 'cnpj', placeholder: '00.000.000/0000-00' },
    { name: 'inscricao_estadual', label: 'Inscrição Estadual', span: 3, section: 'Identificação', mono: true },
    { name: 'ativo', label: 'Situação', type: 'switch', span: 2, section: 'Identificação' },
    { name: 'nome', label: 'Razão Social / Nome', span: 12, section: 'Identificação', required: true },
    { name: 'nome_fantasia', label: 'Nome Fantasia', span: 12, section: 'Identificação' },
    { name: 'marca_padrao', label: 'Marca padrão dos produtos', span: 12, section: 'Identificação', maxLength: 60, placeholder: 'ex.: QUARTZOLIT — sai na fatura agregada quando a nota não traz a marca' },
    // Endereço
    { name: 'cep', label: 'CEP', span: 3, section: 'Endereço', mono: true, mask: 'cep', placeholder: '00000-000' },
    { name: 'endereco', label: 'Endereço', span: 7, section: 'Endereço' },
    { name: 'numero', label: 'Número', span: 2, section: 'Endereço' },
    { name: 'bairro', label: 'Bairro', span: 10, section: 'Endereço' },
    { name: 'uf', label: 'UF', span: 2, section: 'Endereço', maxLength: 2 },
    // Contato
    { name: 'telefone', label: 'Telefone', span: 4, section: 'Contato', placeholder: '(00) 0000-0000' },
    { name: 'telefone2', label: 'Telefone 2', span: 4, section: 'Contato' },
    { name: 'email', label: 'E-mail', type: 'email', span: 4, section: 'Contato' },
    { name: 'observacoes', label: 'Observações', type: 'textarea', span: 12, section: 'Contato' },
  ];

  completude: CrudCompletude[] = [
    { rotulo: 'CNPJ', campo: 'cnpj', ok: (f) => String(f.cnpj || '').replace(/\D/g, '').length >= 11 },
    { rotulo: 'Razão social', campo: 'nome' },
    { rotulo: 'Inscrição estadual', campo: 'inscricao_estadual' },
    { rotulo: 'CEP e endereço', ok: (f) => String(f.cep || '').replace(/\D/g, '').length === 8 && !!f.endereco },
    { rotulo: 'UF', campo: 'uf' },
    { rotulo: 'Telefone ou e-mail', ok: (f) => !!(f.telefone || f.email) },
  ];

  columns: CrudColumn[] = [
    { key: 'nome', label: 'Fornecedor', render: (r) => (r.nome_fantasia ? `${r.nome} · ${r.nome_fantasia}` : r.nome) },
    { key: 'cnpj', label: 'CNPJ / CPF' },
    { key: 'uf', label: 'UF' },
    { key: 'telefone', label: 'Telefone' },
    { key: 'ativo', label: 'Situação', render: (r) => (r.ativo ? 'Ativo' : 'Inativo') },
  ];
}
