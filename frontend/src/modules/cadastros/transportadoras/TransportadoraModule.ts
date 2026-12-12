import { CrudModule } from '@/shared/crud/CrudModule';
import type { CrudField, CrudColumn, CrudCompletude } from '@/shared/crud/CrudModule';

export class TransportadoraModule extends CrudModule {
  endpoint = 'cadastros/transportadoras';
  title = 'Transportadoras';
  descricao = 'Quem leva a carga até a fronteira — consta no MIC e no CRT.';
  heroImg = 'transportadoras.webp';
  singular = 'Transportadora';
  feminino = true;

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
    // CCT — Portal Único (26/11/2026): dados do transportador na manifestação do MIC. A chave de acesso do
    // Portal NÃO fica aqui — fica em Exportação → CCT → Chaves de acesso (cifrada, nunca volta para a tela).
    { name: 'tipo_transporte', label: 'Tipo de transporte', type: 'select', span: 4, section: 'CCT — Portal Único', options: [
      { value: 'REGULAR', label: 'Regular' }, { value: 'PROPRIO', label: 'Próprio' }, { value: 'OCASIONAL', label: 'Ocasional' },
    ] },
    { name: 'licenca_internacional', label: 'Licença TNTI / TETI (ANTT)', span: 4, section: 'CCT — Portal Único', mono: true, maxLength: 7, placeholder: 'NNNN/NN' },
    { name: 'licenca_internacional_vencimento', label: 'Vencimento da licença', type: 'date', span: 4, section: 'CCT — Portal Único' },
    { name: 'autorizacao_ocasional', label: 'Autorização ocasional', span: 4, section: 'CCT — Portal Único', mono: true, maxLength: 20, showWhen: { field: 'tipo_transporte', in: ['OCASIONAL'] } },
    { name: 'autorizacao_ocasional_vencimento', label: 'Vencimento da autorização', type: 'date', span: 4, section: 'CCT — Portal Único', showWhen: { field: 'tipo_transporte', in: ['OCASIONAL'] } },
    { name: 'apolice_seguro', label: 'Apólice de seguro (opcional)', span: 4, section: 'CCT — Portal Único', mono: true, maxLength: 20 },
    { name: 'apolice_vencimento', label: 'Vencimento da apólice', type: 'date', span: 4, section: 'CCT — Portal Único' },
  ];

  completude: CrudCompletude[] = [
    { rotulo: 'CNPJ', campo: 'cnpj', ok: (f) => String(f.cnpj || '').replace(/\D/g, '').length === 14 },
    { rotulo: 'Razão social', campo: 'nome' },
    { rotulo: 'RNTRC', campo: 'rntrc' },
    { rotulo: 'Tipo de transporte', campo: 'tipo_transporte' },
    { rotulo: 'Licença TNTI/TETI em dia', ok: (f) => !!f.licenca_internacional && !(f.licenca_internacional_vencimento && String(f.licenca_internacional_vencimento).slice(0, 10) < new Date().toISOString().slice(0, 10)) },
    { rotulo: 'CEP e endereço', ok: (f) => String(f.cep || '').replace(/\D/g, '').length === 8 && !!f.endereco },
    { rotulo: 'Telefone ou e-mail', ok: (f) => !!(f.telefone || f.email) },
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
