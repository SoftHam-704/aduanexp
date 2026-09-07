/**
 * Tabela de Classificação Tributária do IBS/CBS — faixa do CST 410
 * (imunidade e não-incidência). Fonte: Portal da Conformidade Fácil / SVRS,
 * `dfe-portal.svrs.rs.gov.br/DFE/ClassificacaoTributaria` — lida em 03/08/2026.
 *
 * Só a faixa 410: a exportação é IMUNE (EC 132/2023, LC 214/2025 art. 81), então o
 * CST da NF-e da exportadora é sempre 410. Se algum dia o perfil mudar, é aqui que
 * entram as outras faixas.
 *
 * ⚠️ O código da exportação é o `410004`. Os demais estão na lista porque a SEFAZ
 *    muda a tabela dela sem aviso (em 03/08/2026 a homologação passou a recusar o
 *    410004 como inexistente) — e é melhor o usuário poder trocar do que esperar
 *    deploy. Trocar por conveniência, porém, faz a nota MENTIR: `410001` é
 *    bonificação, não exportação.
 */
export const CCLASSTRIB_410: { codigo: string; descricao: string }[] = [
  { codigo: '410001', descricao: 'Bonificações constantes em documento fiscal' },
  { codigo: '410002', descricao: 'Transferências entre estabelecimentos do mesmo contribuinte' },
  { codigo: '410003', descricao: 'Doações sem contraprestação' },
  { codigo: '410004', descricao: 'Exportações de bens e serviços' },
  { codigo: '410005', descricao: 'Fornecimentos pela União, Estados, DF e Municípios' },
  { codigo: '410006', descricao: 'Fornecimentos por entidades religiosas' },
  { codigo: '410007', descricao: 'Fornecimentos por partidos, sindicatos e instituições de educação/assistência' },
  { codigo: '410008', descricao: 'Livros, jornais e papel para impressão' },
  { codigo: '410009', descricao: 'Fonogramas e videofonogramas musicais brasileiros' },
  { codigo: '410010', descricao: 'Serviços de radiodifusão sonora de recepção livre' },
  { codigo: '410011', descricao: 'Ouro como ativo financeiro' },
  { codigo: '410012', descricao: 'Condomínio edilício não optante por regime regular' },
  { codigo: '410013', descricao: 'Exportações de combustíveis' },
  { codigo: '410014', descricao: 'Fornecimento de produtor rural não contribuinte' },
  { codigo: '410015', descricao: 'Fornecimento por transportador autônomo não contribuinte' },
  { codigo: '410016', descricao: 'Aquisição de resíduos sólidos' },
  { codigo: '410017', descricao: 'Aquisição de bem móvel com crédito presumido' },
  { codigo: '410018', descricao: 'Operações relacionadas a fundos de políticas públicas' },
  { codigo: '410019', descricao: 'Exclusão de gorjeta na base de cálculo' },
  { codigo: '410020', descricao: 'Exclusão de valor de intermediação' },
  { codigo: '410021', descricao: 'Contribuição art. 149-A da Constituição Federal' },
  { codigo: '410022', descricao: 'Consolidação de propriedade pelo credor' },
  { codigo: '410023', descricao: 'Alienação de bens com garantia' },
  { codigo: '410024', descricao: 'Consolidação de propriedade pelo grupo de consórcio' },
  { codigo: '410025', descricao: 'Alienação de bem objeto de garantia' },
  { codigo: '410026', descricao: 'Doação com anulação de crédito' },
  { codigo: '410027', descricao: 'Exportação de serviço ou bem imaterial' },
  { codigo: '410028', descricao: 'Operações imobiliárias por pessoas físicas não contribuintes' },
  { codigo: '410029', descricao: 'Operações acobertadas somente pelo ICMS' },
  { codigo: '410030', descricao: 'Estorno por perecimento, roubo ou extravio' },
  { codigo: '410031', descricao: 'Fornecimento anterior ao início de vigência' },
  { codigo: '410032', descricao: 'Tributos que não integram a base de cálculo' },
  { codigo: '410033', descricao: 'Operações de FII e Fiagro' },
  { codigo: '410034', descricao: 'Operações de fundos de investimento' },
  { codigo: '410035', descricao: 'Fornecimento por nanoempreendedor' },
  { codigo: '410036', descricao: 'Descontos incondicionais' },
  { codigo: '410037', descricao: 'Importação de bens sem incidência' },
  { codigo: '410999', descricao: 'Operações não onerosas não especificadas' },
];

/** O par correto para a NF-e de exportação — usado como padrão e como referência da tela. */
export const IBSCBS_EXPORTACAO = { cst: '410', cClassTrib: '410004' };
