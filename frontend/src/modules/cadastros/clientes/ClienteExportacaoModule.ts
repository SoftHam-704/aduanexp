import { CrudModule } from '@/shared/crud/CrudModule';
import type { CrudField, CrudColumn, CrudCompletude } from '@/shared/crud/CrudModule';

export class ClienteExportacaoModule extends CrudModule {
  endpoint = 'cadastros/clientes';
  title = 'Clientes (Exportação)';
  descricao = 'Importadores lá fora — quem recebe a mercadoria e consta no CRT e na fatura.';
  heroImg = 'clientes-exportacao.webp';
  singular = 'Cliente';

  fields: CrudField[] = [
    // Identificação
    { name: 'tipo', label: 'Tipo', type: 'select', span: 3, section: 'Identificação', options: [{ value: 'IMPORTADOR', label: 'Importador' }, { value: 'EXPORTADOR', label: 'Exportador' }] },
    { name: 'documento', label: 'Documento / Tax ID', span: 4, section: 'Identificação', mono: true },
    { name: 'ativo', label: 'Situação', type: 'switch', span: 2, section: 'Identificação' },
    { name: 'razao_social', label: 'Razão Social / Nome', span: 12, section: 'Identificação', required: true },
    // Endereço (exterior — sem busca CEP)
    { name: 'cep', label: 'CEP / Zip', span: 3, section: 'Endereço', mono: true },
    { name: 'endereco', label: 'Endereço', span: 7, section: 'Endereço' },
    { name: 'numero', label: 'Número', span: 2, section: 'Endereço' },
    { name: 'bairro', label: 'Bairro / Distrito', span: 6, section: 'Endereço' },
    { name: 'cidade', label: 'Cidade', span: 4, section: 'Endereço' },
    { name: 'uf', label: 'Estado/Prov.', span: 2, section: 'Endereço' },
    // Comercial
    { name: 'pais_id', label: 'País', type: 'select', span: 4, section: 'Comercial', required: true, optionsUrl: '/ref/paises' },
    { name: 'moeda_padrao_id', label: 'Moeda padrão', type: 'select', span: 4, section: 'Comercial', optionsUrl: '/ref/moedas' },
    { name: 'incoterm_padrao_id', label: 'Incoterm padrão', type: 'select', span: 4, section: 'Comercial', optionsUrl: '/ref/incoterms' },
    // Contato
    { name: 'email', label: 'E-mail', type: 'email', span: 6, section: 'Contato' },
    { name: 'observacoes', label: 'Observações', type: 'textarea', span: 12, section: 'Contato' },
  ];

  completude: CrudCompletude[] = [
    { rotulo: 'Documento / Tax ID', campo: 'documento' },
    { rotulo: 'Razão social', campo: 'razao_social' },
    { rotulo: 'País', campo: 'pais_id' },
    { rotulo: 'Cidade e endereço', ok: (f) => !!(f.cidade && f.endereco) },
    { rotulo: 'Moeda e incoterm', ok: (f) => !!(f.moeda_padrao_id && f.incoterm_padrao_id) },
    { rotulo: 'E-mail', campo: 'email' },
  ];

  columns: CrudColumn[] = [
    { key: 'razao_social', label: 'Cliente' },
    { key: 'tipo', label: 'Tipo' },
    { key: 'documento', label: 'Documento' },
    { key: 'cidade', label: 'Cidade' },
    { key: 'ativo', label: 'Situação', render: (r) => (r.ativo ? 'Ativo' : 'Inativo') },
  ];
}
