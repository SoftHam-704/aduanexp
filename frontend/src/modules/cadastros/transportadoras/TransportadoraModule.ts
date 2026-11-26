import { CrudModule } from '@/shared/crud/CrudModule';
import type { CrudField, CrudColumn } from '@/shared/crud/CrudModule';

export class TransportadoraModule extends CrudModule {
  endpoint = 'cadastros/transportadoras';
  title = 'Transportadoras';
  descricao = 'Quem leva a carga até a fronteira — consta no MIC e no CRT.';
  heroImg = 'transportadoras.webp';
  singular = 'Transportadora';

  fields: CrudField[] = [
    // Identificação
    { name: 'cnpj', label: 'CNPJ', span: 4, section: 'Identificação', mono: true, mask: 'cnpj', placeholder: '00.000.000/0000-00' },
    { name: 'inscricao_estadual', label: 'Inscrição Estadual', span: 3, section: 'Identificação', mono: true },
    { name: 'rntrc', label: 'RNTRC (ANTT)', span: 3, section: 'Identificação', mono: true },
    { name: 'ativo', label: 'Situação', type: 'switch', span: 2, section: 'Identificação' },
    { name: 'nome', label: 'Razão Social', span: 12, section: 'Identificação', required: true },
    { name: 'nome_fantasia', label: 'Nome Fantasia', span: 12, section: 'Identificação' },
    // Endereço
    { name: 'cep', label: 'CEP', span: 3, section: 'Endereço', mono: true, mask: 'cep', placeholder: '00000-000' },
    { name: 'endereco', label: 'Endereço', span: 7, section: 'Endereço' },
    { name: 'numero', label: 'Número', span: 2, section: 'Endereço' },
    { name: 'bairro', label: 'Bairro', span: 10, section: 'Endereço' },
    { name: 'uf', label: 'UF', span: 2, section: 'Endereço', maxLength: 2 },
    // Contato
    { name: 'contato', label: 'Contato', span: 4, section: 'Contato', placeholder: 'Pessoa de contato' },
    { name: 'email', label: 'E-mail', type: 'email', span: 4, section: 'Contato' },
    { name: 'telefone', label: 'Telefone', span: 4, section: 'Contato', placeholder: '(00) 0000-0000' },
    { name: 'telefone2', label: 'Telefone 2', span: 4, section: 'Contato' },
    { name: 'fax', label: 'Fax', span: 4, section: 'Contato' },
    { name: 'observacoes', label: 'Observações', type: 'textarea', span: 12, section: 'Contato' },
  ];

  columns: CrudColumn[] = [
    { key: 'nome', label: 'Transportadora', render: (r) => (r.nome_fantasia ? `${r.nome} · ${r.nome_fantasia}` : r.nome) },
    { key: 'cnpj', label: 'CNPJ' },
    { key: 'rntrc', label: 'RNTRC' },
    { key: 'uf', label: 'UF' },
    { key: 'telefone', label: 'Telefone' },
    { key: 'ativo', label: 'Situação', render: (r) => (r.ativo ? 'Ativo' : 'Inativo') },
  ];
}
