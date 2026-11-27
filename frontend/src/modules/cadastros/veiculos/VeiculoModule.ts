import { CrudModule } from '@/shared/crud/CrudModule';
import type { CrudField, CrudColumn, CrudOption } from '@/shared/crud/CrudModule';

// ── Silhuetas (viewBox 0 0 64 32, traço em currentColor) — 27/11, benchmark SimplesCTe: o operador reconhece o
// veículo pela FORMA; o código da SEFAZ (tpRod/tpCar) é tradução do sistema, não pergunta para ele.
const roda = (cx: number) => `<circle cx="${cx}" cy="25" r="3.6"/>`;
const cabine = (x: number) => `<path d="M${x} 22V11a2 2 0 0 1 2-2h7l5 5v8"/><path d="M${x + 3} 12h5l2.5 2.5H${x + 3}z"/>`;
const SVG = {
  cavalo: `${cabine(36)}<path d="M6 22h46"/><path d="M12 19h12"/>${roda(14)}${roda(23)}${roda(46)}`,
  truck: `${cabine(46)}<rect x="6" y="6" width="38" height="16" rx="1"/>${roda(14)}${roda(23)}${roda(54)}`,
  toco: `${cabine(46)}<rect x="14" y="8" width="30" height="14" rx="1"/>${roda(24)}${roda(54)}`,
  van: `<path d="M8 22V12l6-5h28l12 8v7z"/><path d="M42 8v7h12"/>${roda(17)}${roda(46)}`,
  utilitario: `<path d="M8 22v-8h22V9h11l7 6h6v7z"/><path d="M32 11v4h11"/>${roda(17)}${roda(46)}`,
  reboque: `<rect x="16" y="6" width="42" height="16" rx="1"/><path d="M4 21h12"/>${roda(26)}${roda(48)}`,
  semi: `<rect x="4" y="6" width="56" height="15" rx="1"/><path d="M14 21v6M11 27h6"/>${roda(44)}${roda(53)}`,
  outros: `<circle cx="32" cy="16" r="11"/><path d="M28 13a4 4 0 1 1 5.5 3.7c-1 .5-1.5 1.2-1.5 2.3"/><path d="M32 23v.5"/>`,
  // carrocerias (vistas como implemento)
  aberta: `<path d="M4 18h50v4H4z"/><path d="M4 18v-5M17 18v-5M30 18v-5M43 18v-5M54 18v-5M4 13h50"/>${roda(14)}${roda(44)}`,
  bau: `<rect x="4" y="5" width="50" height="17" rx="1"/><path d="M48 9v9"/>${roda(14)}${roda(44)}`,
  granel: `<path d="M4 9h50l-4 13H8z"/><path d="M12 9c3-4 8-4 11 0M27 9c3-4 8-4 11 0M41 9c3-3 7-3 9 0"/>${roda(14)}${roda(44)}`,
  container: `<path d="M4 20h50"/><rect x="6" y="6" width="46" height="14"/><path d="M12 6v14M18 6v14M24 6v14M30 6v14M36 6v14M42 6v14M48 6v14"/>${roda(14)}${roda(44)}`,
  sider: `<rect x="4" y="5" width="50" height="17" rx="1"/><path d="M10 5c2 6-2 11 0 17M20 5c2 6-2 11 0 17M30 5c2 6-2 11 0 17M40 5c2 6-2 11 0 17"/>${roda(14)}${roda(44)}`,
};

const TIPO: CrudOption[] = [
  { value: 'Cavalo', label: 'Cavalo', help: 'Puxa reboque/semi', icon: SVG.cavalo },
  { value: 'Reboque', label: 'Reboque', help: 'Com eixo dianteiro e lança', icon: SVG.reboque },
  { value: 'Semi-reboque', label: 'Semi-reboque', help: 'Apoia no cavalo', icon: SVG.semi },
  { value: 'Truck', label: 'Truck / VUC', help: 'Caminhão com carroceria própria', icon: SVG.truck },
];
// Valores gravados = texto que `codigoRodado`/`codigoCarroceria` (backend, mdfe-payload.ts) traduzem — com teste.
const RODADO: CrudOption[] = [
  { value: 'Cavalo mecânico', label: 'Cavalo mecânico', help: '2 a 4 eixos, acopla carroceria', icon: SVG.cavalo },
  { value: 'Truck', label: 'Truck', help: '3 ou 4 eixos', icon: SVG.truck },
  { value: 'Toco', label: 'Toco', help: '2 eixos', icon: SVG.toco },
  { value: 'VAN', label: 'VAN', help: '2 eixos', icon: SVG.van },
  { value: 'Utilitário', label: 'Utilitário', help: 'Carga leve, 2 eixos', icon: SVG.utilitario },
  { value: 'Outros', label: 'Outros', help: 'Nenhum dos anteriores', icon: SVG.outros },
];
const CARROCERIA: CrudOption[] = [
  { value: 'Não aplicável', label: 'Não aplicável', help: 'Cavalo mecânico (sem carroceria)', icon: SVG.cavalo },
  { value: 'Aberta', label: 'Aberta', help: 'Grade baixa', icon: SVG.aberta },
  { value: 'Fechada/Baú', label: 'Fechada / Baú', icon: SVG.bau },
  { value: 'Granelera', label: 'Graneleira', help: 'Grãos a granel', icon: SVG.granel },
  { value: 'Porta-contêiner', label: 'Porta-contêiner', icon: SVG.container },
  { value: 'Sider', label: 'Sider', help: 'Lona lateral', icon: SVG.sider },
];
const emT = (kg: any) => {
  const n = Number(kg);
  return n > 0 ? ` Equivale a ${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t.` : '';
};
// 27/11/2026 — o MDF-e exige saber se o TAC é AGREGADO ou INDEPENDENTE (tpProp 0/1); "TAC" sozinho não diz,
// e o sistema não escolhe por palpite. Empresa (ETC) e cooperativa (CTC) são "outros" (tpProp 2).
const PROP_TIPO = [
  { value: 'TAC', label: 'TAC (não diz se agregado ou independente — o MDF-e recusa)' },
  { value: 'TAC-Agregado', label: 'TAC-Agregado' },
  { value: 'TAC-Independente', label: 'TAC-Independente' },
  { value: 'ETC', label: 'ETC (empresa)' },
  { value: 'CTC', label: 'CTC (cooperativa)' },
  // 27/11 — vindo de XML de MDF-e importado: tpProp 2 diz só "outros" (empresa OU cooperativa). Gravar isso é exato;
  // escolher ETC/CTC seria palpite. Para o MDF-e é o mesmo código 2.
  { value: 'Outros', label: 'Outros — ETC ou cooperativa (do XML)' },
];

export class VeiculoModule extends CrudModule {
  endpoint = 'cadastros/veiculos';
  title = 'Veículos';
  descricao = 'Cavalos, reboques e semirreboques que montam o caminhão do MIC.';
  heroImg = 'veiculos.webp';
  singular = 'Veículo';

  fields: CrudField[] = [
    // Identificação
    { name: 'tipo', label: 'Tipo', type: 'cards', span: 12, section: 'Identificação', required: true, options: TIPO },
    { name: 'placa', label: 'Placa', span: 3, section: 'Identificação', required: true, mono: true, maxLength: 8 },
    { name: 'uf', label: 'UF', span: 2, section: 'Identificação', maxLength: 2 },
    { name: 'proprio', label: 'Próprio', type: 'switch', span: 2, section: 'Identificação' },
    { name: 'ativo', label: 'Situação', type: 'switch', span: 2, section: 'Identificação' },
    { name: 'transportadora_id', label: 'Transportadora Habilitada', type: 'select', span: 6, section: 'Identificação', optionsUrl: '/cadastros/transportadoras', optionValueKey: 'id', optionLabelKey: 'nome' },
    { name: 'motorista_id', label: 'Motorista', type: 'select', span: 6, section: 'Identificação', showWhen: { field: 'tipo', in: ['Cavalo', 'Truck'] }, optionsUrl: '/cadastros/motoristas', optionValueKey: 'id', optionLabelKey: 'nome' },
    { name: 'marca', label: 'Marca', span: 4, section: 'Identificação', maxLength: 80 },
    { name: 'ano', label: 'Ano', type: 'number', span: 2, section: 'Identificação' },
    { name: 'renavam', label: 'Renavam', span: 3, section: 'Identificação', mono: true, maxLength: 15 },
    { name: 'tipo_rodado', label: 'Tipo de rodado (MDF-e)', type: 'cards', span: 12, section: 'Identificação', options: RODADO, showWhen: { field: 'tipo', in: ['Cavalo', 'Truck'] },
      hint: 'Pela forma do veículo e o número de eixos (estão no CRLV). O código da SEFAZ o sistema preenche sozinho.' },
    { name: 'tipo_carroceria', label: 'Tipo de carroceria (MDF-e)', type: 'cards', span: 12, section: 'Identificação', options: CARROCERIA,
      hint: 'No cavalo mecânico é “Não aplicável” — a carroceria é a do reboque/semi.' },
    { name: 'capacidade', label: 'Capacidade (kg)', type: 'number', span: 3, section: 'Identificação' },
    { name: 'tara', label: 'Tara (kg)', type: 'number', span: 3, section: 'Identificação' },
    { name: 'frete', label: 'Frete', type: 'number', span: 2, section: 'Identificação' },
    // vínculos (só p/ Cavalo) — FK a outros veículos cadastrados
    { name: 'reboque_id', label: 'Reboque vinculado', type: 'select', span: 6, section: 'Identificação', showWhen: { field: 'tipo', in: ['Cavalo'] }, optionsUrl: '/cadastros/veiculos', optionValueKey: 'id', optionLabelKey: 'placa', optionsWhere: { tipo: 'Reboque' } },
    { name: 'semi_reboque_id', label: 'Semi-reboque vinculado', type: 'select', span: 6, section: 'Identificação', showWhen: { field: 'tipo', in: ['Cavalo'] }, optionsUrl: '/cadastros/veiculos', optionValueKey: 'id', optionLabelKey: 'placa', optionsWhere: { tipo: 'Semi-reboque' } },
    { name: 'descricao', label: 'Descrição', span: 12, section: 'Identificação', maxLength: 120 },
    // CCT — Portal Único (26/11/2026): dados que a manifestação de carga exige. Unidade no nome da coluna,
    // porque `tara`/`capacidade` acima são legado com kg e t misturados (ficam para o MDF-e/impressão).
    { name: 'chassi', label: 'Chassi', span: 4, section: 'CCT / MDF-e — Portal Único e SEFAZ', mono: true, maxLength: 20, placeholder: 'Do documento do veículo', hint: 'Está no CRLV (17 caracteres).' },
    { name: 'tara_kg', label: 'Tara (kg)', type: 'number', span: 3, section: 'CCT / MDF-e — Portal Único e SEFAZ', placeholder: 'Ex.: 7900',
      hint: (v) => `Peso do veículo vazio = PBT menos a capacidade; os dois estão no CRLV.${emT(v)}` },
    { name: 'capacidade_tracao_t', label: 'Capacidade de tração (t)', type: 'number', span: 3, section: 'CCT / MDF-e — Portal Único e SEFAZ', showWhen: { field: 'tipo', in: ['Cavalo', 'Truck'] }, placeholder: 'Ex.: 40', hint: 'É a CMT do CRLV.' },
    // MDF-e (27/11/2026): o reboque exige a capacidade de CARGA em kg — campo próprio, porque `capacidade` mistura t e kg.
    { name: 'capacidade_kg', label: 'Capacidade de carga (kg)', type: 'number', span: 3, section: 'CCT / MDF-e — Portal Único e SEFAZ', placeholder: 'Ex.: 33000',
      hint: (v) => `Quanto o veículo carrega (capacidade do CRLV). Obrigatória no reboque do MDF-e.${emT(v)}` },
    { name: 'proprietario_pais_id', label: 'País do proprietário (se estrangeiro)', type: 'select', span: 4, section: 'CCT / MDF-e — Portal Único e SEFAZ', optionsUrl: '/ref/paises' },
    { name: 'proprietario_endereco', label: 'Endereço do proprietário (se estrangeiro)', span: 8, section: 'CCT / MDF-e — Portal Único e SEFAZ', maxLength: 120 },
    // Proprietário
    { name: 'proprietario_nome', label: 'Nome / Razão Social', span: 6, section: 'Proprietário', maxLength: 120 },
    { name: 'proprietario_cpf_cnpj', label: 'CPF / CNPJ', span: 6, section: 'Proprietário', mono: true, maxLength: 18 },
    { name: 'proprietario_ie', label: 'Inscrição Estadual', span: 3, section: 'Proprietário', maxLength: 14, hint: 'Não sabe a IE?', hintLink: { label: 'Consultar no SINTEGRA', href: 'http://www.sintegra.gov.br/' } },
    { name: 'proprietario_rntrc', label: 'RNTRC', span: 3, section: 'Proprietário', mono: true, maxLength: 10, hint: '8 dígitos, registro na ANTT. Não sabe?', hintLink: { label: 'Consultar na ANTT', href: 'https://consultapublica.antt.gov.br/Site/ConsultaRNTRC.aspx' } },
    { name: 'proprietario_tipo', label: 'Tipo', type: 'select', span: 3, section: 'Proprietário', options: PROP_TIPO, optionHelp: {
      'TAC-Agregado': 'Caminhoneiro autônomo que roda com exclusividade para um transportador.',
      'TAC-Independente': 'Caminhoneiro autônomo que faz frete avulso, para quem contratar.',
      ETC: 'Empresa de transporte (CNPJ). Com até 3 veículos é equiparada a TAC para o CIOT.',
      CTC: 'Cooperativa de transporte.',
      TAC: 'Escolha se é agregado ou independente — o MDF-e não aceita “TAC” sozinho.',
    } },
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
