import { CrudModule } from '@/shared/crud/CrudModule';
import type { CrudField, CrudColumn } from '@/shared/crud/CrudModule';

const TIPO = [
  { value: 'Cavalo', label: 'Cavalo' },
  { value: 'Reboque', label: 'Reboque' },
  { value: 'Semi-reboque', label: 'Semi-reboque' },
  { value: 'Truck', label: 'Truck / VUC' },
];
// 27/11/2026 — o MDF-e exige saber se o TAC é AGREGADO ou INDEPENDENTE (tpProp 0/1); "TAC" sozinho não diz,
// e o sistema não escolhe por palpite. Empresa (ETC) e cooperativa (CTC) são "outros" (tpProp 2).
const PROP_TIPO = [
  { value: 'TAC', label: 'TAC (não diz se agregado ou independente — o MDF-e recusa)' },
  { value: 'TAC-Agregado', label: 'TAC-Agregado' },
  { value: 'TAC-Independente', label: 'TAC-Independente' },
  { value: 'ETC', label: 'ETC (empresa)' },
  { value: 'CTC', label: 'CTC (cooperativa)' },
];

export class VeiculoModule extends CrudModule {
  endpoint = 'cadastros/veiculos';
  title = 'Veículos';
  descricao = 'Cavalos, reboques e semirreboques que montam o caminhão do MIC.';
  heroImg = 'veiculos.webp';
  singular = 'Veículo';

  fields: CrudField[] = [
    // Identificação
    { name: 'tipo', label: 'Tipo', type: 'select', span: 3, section: 'Identificação', required: true, options: TIPO },
    { name: 'placa', label: 'Placa', span: 3, section: 'Identificação', required: true, mono: true, maxLength: 8 },
    { name: 'uf', label: 'UF', span: 2, section: 'Identificação', maxLength: 2 },
    { name: 'proprio', label: 'Próprio', type: 'switch', span: 2, section: 'Identificação' },
    { name: 'ativo', label: 'Situação', type: 'switch', span: 2, section: 'Identificação' },
    { name: 'transportadora_id', label: 'Transportadora Habilitada', type: 'select', span: 6, section: 'Identificação', optionsUrl: '/cadastros/transportadoras', optionValueKey: 'id', optionLabelKey: 'nome' },
    { name: 'motorista_id', label: 'Motorista', type: 'select', span: 6, section: 'Identificação', showWhen: { field: 'tipo', in: ['Cavalo', 'Truck'] }, optionsUrl: '/cadastros/motoristas', optionValueKey: 'id', optionLabelKey: 'nome' },
    { name: 'marca', label: 'Marca', span: 4, section: 'Identificação', maxLength: 80 },
    { name: 'ano', label: 'Ano', type: 'number', span: 2, section: 'Identificação' },
    { name: 'renavam', label: 'Renavam', span: 3, section: 'Identificação', mono: true, maxLength: 15 },
    { name: 'tipo_rodado', label: 'Tipo de Rodado', span: 3, section: 'Identificação', maxLength: 30 },
    { name: 'tipo_carroceria', label: 'Tipo de Carroceria', span: 4, section: 'Identificação', maxLength: 30 },
    { name: 'capacidade', label: 'Capacidade (kg)', type: 'number', span: 3, section: 'Identificação' },
    { name: 'tara', label: 'Tara (kg)', type: 'number', span: 3, section: 'Identificação' },
    { name: 'frete', label: 'Frete', type: 'number', span: 2, section: 'Identificação' },
    // vínculos (só p/ Cavalo) — FK a outros veículos cadastrados
    { name: 'reboque_id', label: 'Reboque vinculado', type: 'select', span: 6, section: 'Identificação', showWhen: { field: 'tipo', in: ['Cavalo'] }, optionsUrl: '/cadastros/veiculos', optionValueKey: 'id', optionLabelKey: 'placa', optionsWhere: { tipo: 'Reboque' } },
    { name: 'semi_reboque_id', label: 'Semi-reboque vinculado', type: 'select', span: 6, section: 'Identificação', showWhen: { field: 'tipo', in: ['Cavalo'] }, optionsUrl: '/cadastros/veiculos', optionValueKey: 'id', optionLabelKey: 'placa', optionsWhere: { tipo: 'Semi-reboque' } },
    { name: 'descricao', label: 'Descrição', span: 12, section: 'Identificação', maxLength: 120 },
    // CCT — Portal Único (26/11/2026): dados que a manifestação de carga exige. Unidade no nome da coluna,
    // porque `tara`/`capacidade` acima são legado com kg e t misturados (ficam para o MDF-e/impressão).
    { name: 'chassi', label: 'Chassi', span: 4, section: 'CCT / MDF-e — Portal Único e SEFAZ', mono: true, maxLength: 20, placeholder: 'Do documento do veículo' },
    { name: 'tara_kg', label: 'Tara (kg)', type: 'number', span: 3, section: 'CCT / MDF-e — Portal Único e SEFAZ', placeholder: 'Ex.: 7900' },
    { name: 'capacidade_tracao_t', label: 'Capacidade de tração (t)', type: 'number', span: 3, section: 'CCT / MDF-e — Portal Único e SEFAZ', showWhen: { field: 'tipo', in: ['Cavalo', 'Truck'] }, placeholder: 'Ex.: 40' },
    // MDF-e (27/11/2026): o reboque exige a capacidade de CARGA em kg — campo próprio, porque `capacidade` mistura t e kg.
    { name: 'capacidade_kg', label: 'Capacidade de carga (kg)', type: 'number', span: 3, section: 'CCT / MDF-e — Portal Único e SEFAZ', placeholder: 'Ex.: 33000' },
    { name: 'proprietario_pais_id', label: 'País do proprietário (se estrangeiro)', type: 'select', span: 4, section: 'CCT / MDF-e — Portal Único e SEFAZ', optionsUrl: '/ref/paises' },
    { name: 'proprietario_endereco', label: 'Endereço do proprietário (se estrangeiro)', span: 8, section: 'CCT / MDF-e — Portal Único e SEFAZ', maxLength: 120 },
    // Proprietário
    { name: 'proprietario_nome', label: 'Nome / Razão Social', span: 6, section: 'Proprietário', maxLength: 120 },
    { name: 'proprietario_cpf_cnpj', label: 'CPF / CNPJ', span: 6, section: 'Proprietário', mono: true, maxLength: 18 },
    { name: 'proprietario_ie', label: 'Inscrição Estadual', span: 3, section: 'Proprietário', maxLength: 14 },
    { name: 'proprietario_rntrc', label: 'RNTRC', span: 3, section: 'Proprietário', mono: true, maxLength: 10 },
    { name: 'proprietario_tipo', label: 'Tipo', type: 'select', span: 3, section: 'Proprietário', options: PROP_TIPO },
    { name: 'proprietario_uf', label: 'UF', span: 3, section: 'Proprietário', maxLength: 2 },
    { name: 'proprietario_cidade', label: 'Cidade', span: 4, section: 'Proprietário', maxLength: 60 },
    { name: 'proprietario_pais', label: 'País', span: 4, section: 'Proprietário', maxLength: 40 },
    { name: 'proprietario_responsavel', label: 'Responsável pelo Veículo', span: 4, section: 'Proprietário', maxLength: 120 },
  ];

  columns: CrudColumn[] = [
    { key: 'placa', label: 'Placa' },
    { key: 'tipo', label: 'Tipo' },
    { key: 'marca', label: 'Marca' },
    { key: 'capacidade', label: 'Capac. (kg)', align: 'right' },
    { key: 'proprietario_nome', label: 'Proprietário' },
    { key: 'ativo', label: 'Situação', render: (r) => (r.ativo ? 'Ativo' : 'Inativo') },
  ];
}
