import { CrudModule } from '@/shared/crud/CrudModule';
import type { CrudCompletude, CrudField, CrudColumn } from '@/shared/crud/CrudModule';

const ORIGEM = [
  { value: '0', label: '0 - Nacional' },
  { value: '1', label: '1 - Estrangeira (importação direta)' },
  { value: '2', label: '2 - Estrangeira (mercado interno)' },
  { value: '3', label: '3 - Nacional (imp. > 40%)' },
  { value: '4', label: '4 - Nacional (PPB)' },
  { value: '5', label: '5 - Nacional (imp. ≤ 40%)' },
  { value: '6', label: '6 - Estrangeira (imp. direta, s/ similar)' },
  { value: '7', label: '7 - Estrangeira (merc. interno, s/ similar)' },
  { value: '8', label: '8 - Nacional (imp. > 70%)' },
];

export class ProdutoModule extends CrudModule {
  endpoint = 'cadastros/produtos';
  title = 'Produtos';
  descricao = 'O que entra pelas notas de compra e sai na NF-e de exportação.';
  heroImg = 'produtos.webp';
  singular = 'Produto';

  fields: CrudField[] = [
    // Identificação
    { name: 'fornecedor_id', label: 'Fornecedor', type: 'select', span: 6, section: 'Identificação', required: true, optionsUrl: '/cadastros/fornecedores', optionValueKey: 'id', optionLabelKey: 'nome' },
    { name: 'codigo_fabrica', label: 'Cód. Fábrica', span: 3, section: 'Identificação', mono: true },
    { name: 'codigo_barras', label: 'GTIN / Cód. Barras', span: 3, section: 'Identificação', mono: true },
    { name: 'nome', label: 'Nome do Produto', span: 8, section: 'Identificação', required: true },
    { name: 'marca', label: 'Marca', span: 2, section: 'Identificação' },
    { name: 'ativo', label: 'Situação', type: 'switch', span: 2, section: 'Identificação' },
    { name: 'descricao', label: 'Descrição (NF-e)', span: 12, section: 'Identificação' },
    // Fiscal
    { name: 'ncm', label: 'NCM', span: 3, section: 'Fiscal', mono: true, mask: 'ncm', maxLength: 8, placeholder: '00000000' },
    { name: 'cest', label: 'CEST', span: 3, section: 'Fiscal', mono: true },
    { name: 'origem', label: 'Origem (ICMS)', type: 'select', span: 6, section: 'Fiscal', options: ORIGEM },
    { name: 'unidade', label: 'Unidade Comercial', span: 3, section: 'Fiscal' },
    { name: 'unidade_tributavel', label: 'Unidade Tributável', span: 3, section: 'Fiscal' },
    // Pesos & Preços
    { name: 'peso_bruto', label: 'Peso Bruto (kg)', type: 'number', span: 3, section: 'Pesos & Preços' },
    { name: 'peso_liquido', label: 'Peso Líquido (kg)', type: 'number', span: 3, section: 'Pesos & Preços' },
    { name: 'preco_venda', label: 'Preço Venda', type: 'number', span: 2, section: 'Pesos & Preços' },
    { name: 'preco_venda2', label: 'Preço Venda 2', type: 'number', span: 2, section: 'Pesos & Preços' },
    { name: 'margem', label: 'Margem (%)', type: 'number', span: 2, section: 'Pesos & Preços' },
  ];

  completude: CrudCompletude[] = [
    { rotulo: 'Fornecedor', campo: 'fornecedor_id' },
    { rotulo: 'Nome', campo: 'nome' },
    { rotulo: 'Código de fábrica', campo: 'codigo_fabrica' },
    { rotulo: 'NCM com 8 dígitos', ok: (f) => String(f.ncm || '').replace(/\D/g, '').length === 8 },
    { rotulo: 'Origem (ICMS)', campo: 'origem' },
    { rotulo: 'Unidade', campo: 'unidade' },
    { rotulo: 'Peso líquido', ok: (f) => Number(f.peso_liquido) > 0 },
    { rotulo: 'Peso bruto', ok: (f) => Number(f.peso_bruto) > 0 },
  ];

  columns: CrudColumn[] = [
    { key: 'codigo_fabrica', label: 'Cód.' },
    { key: 'nome', label: 'Produto', render: (r) => (r.marca ? `${r.nome} · ${r.marca}` : r.nome) },
    { key: 'ncm', label: 'NCM' },
    { key: 'unidade', label: 'Un.' },
    { key: 'preco_venda', label: 'Preço', align: 'right' },
    { key: 'ativo', label: 'Situação', render: (r) => (r.ativo ? 'Ativo' : 'Inativo') },
  ];
}
