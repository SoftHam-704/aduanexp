import { CrudModule } from '@/shared/crud/CrudModule';
import type { CrudField, CrudColumn, CrudCompletude } from '@/shared/crud/CrudModule';

// Proprietários de veículo — cadastro PRÓPRIO (27/11/2026, benchmark SimplesCTe). Antes o dono era repetido dentro de
// cada veículo; agora é uma linha só e todos os veículos dele apontam para ela: corrigiu aqui, vale para todos.
// tp_prop é o código do MDF-e (0/1/2) — vazio quando o legado não dizia (o "0" do Delphi era também "ninguém escolheu").
const TP_PROP = [
  { value: '0', label: 'TAC agregado' },
  { value: '1', label: 'TAC independente' },
  { value: '2', label: 'Empresa (ETC) ou cooperativa (CTC)' },
];
const TP_LABEL: Record<string, string> = { '0': 'TAC agregado', '1': 'TAC independente', '2': 'ETC / CTC' };

export class ProprietarioModule extends CrudModule {
  endpoint = 'cadastros/proprietarios';
  title = 'Proprietários de veículo';
  descricao = 'Donos dos cavalos, reboques e semirreboques — um cadastro por dono, usado por MDF-e, MIC e CCT.';
  heroImg = 'transportadoras.webp';
  singular = 'Proprietário';

  fields: CrudField[] = [
    { name: 'documento', label: 'CPF / CNPJ ou documento estrangeiro', span: 4, section: 'Identificação', required: true, mono: true, maxLength: 18,
      hint: 'Brasileiro: só os números servem (pontuação é ignorada). Estrangeiro: como está no documento (ex.: RUC 80012345-6).' },
    { name: 'nome', label: 'Nome / Razão social', span: 8, section: 'Identificação', required: true, maxLength: 120 },
    { name: 'tp_prop', label: 'Tipo (exigido pelo MDF-e)', type: 'select', span: 4, section: 'Identificação', options: TP_PROP,
      placeholder: '— não informado —',
      optionHelp: {
        '0': 'Caminhoneiro autônomo que roda com exclusividade para um transportador.',
        '1': 'Caminhoneiro autônomo que faz frete avulso, para quem contratar.',
        '2': 'Empresa de transporte (CNPJ) ou cooperativa. Empresa com até 3 veículos é equiparada a TAC para o CIOT.',
      } },
    { name: 'rntrc', label: 'RNTRC', span: 4, section: 'Identificação', mono: true, maxLength: 10,
      hint: '8 dígitos, registro na ANTT. Não sabe?', hintLink: { label: 'Consultar na ANTT', href: 'https://consultapublica.antt.gov.br/Site/ConsultaRNTRC.aspx' } },
    { name: 'ie', label: 'Inscrição Estadual', span: 4, section: 'Identificação', maxLength: 14,
      hint: 'Não sabe a IE?', hintLink: { label: 'Consultar no SINTEGRA', href: 'http://www.sintegra.gov.br/' } },
    { name: 'uf', label: 'UF', span: 2, section: 'Endereço', maxLength: 2 },
    { name: 'cidade', label: 'Cidade', span: 5, section: 'Endereço', maxLength: 60 },
    { name: 'pais_id', label: 'País', type: 'select', span: 5, section: 'Endereço', optionsUrl: '/ref/paises' },
    { name: 'endereco', label: 'Endereço (dono estrangeiro — CCT)', span: 12, section: 'Endereço', maxLength: 120,
      hint: 'Só é exigido quando o dono é estrangeiro (a manifestação de carga no CCT pede).' },
    { name: 'ativo', label: 'Situação', type: 'switch', span: 2, section: 'Identificação' },
  ];

  completude: CrudCompletude[] = [
    { rotulo: 'Documento', campo: 'documento' },
    { rotulo: 'Nome', campo: 'nome' },
    { rotulo: 'Tipo para o MDF-e', campo: 'tp_prop' },
    { rotulo: 'RNTRC', campo: 'rntrc' },
    { rotulo: 'UF e cidade', ok: (f) => !!(f.uf && f.cidade) },
  ];

  columns: CrudColumn[] = [
    { key: 'nome', label: 'Nome' },
    { key: 'documento', label: 'Documento' },
    { key: 'tp_prop', label: 'Tipo', render: (r) => (r.tp_prop == null ? '— não informado' : TP_LABEL[String(r.tp_prop)] || String(r.tp_prop)) },
    { key: 'rntrc', label: 'RNTRC' },
    { key: 'qtd_veiculos', label: 'Veículos', align: 'right' },
    { key: 'ativo', label: 'Situação', render: (r) => (r.ativo ? 'Ativo' : 'Inativo') },
  ];
}
