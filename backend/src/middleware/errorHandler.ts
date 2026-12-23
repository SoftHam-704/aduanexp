import { Request, Response, NextFunction } from 'express';

interface AppError extends Error {
  status?: number;
  code?: string;
  constraint?: string;
  detail?: string;
  table?: string;
}

// ── Erros do Postgres que o USUÁRIO provoca ─────────────────────────────────────
//
// Lição paga em 01/08/2026: um `23505` subindo cru derrubou o formulário do MIC
// inteiro — cabeçalho, veículos, motoristas e notas — com a mensagem do Postgres na
// tela. Não é cosmético: em formulário longo, erro incompreensível custa o trabalho
// todo. Em 03/08 foram criados 5 índices únicos nos cadastros, o que multiplicou os
// lugares onde isso pode acontecer.
//
// Por que AQUI e não em cada controller: os controllers de cadastro terminam em
// `catch (e) { next(e); }` e caem todos neste handler. Traduzir aqui cobre os oito de
// uma vez e vale para os que ainda nem existem. Controller que precisa de mensagem
// específica continua tratando antes de chamar `next` — este é o piso, não o teto.

const UNICIDADE: Record<string, string> = {
  uq_nfes_saida_numero_export_vivo: 'Este número de NF-e já está em uso na série de exportação (por uma nota de exportação ou de devolução).',
  uq_nfes_saida_entrada_dev_ativa: 'Esta nota já tem uma entrada de devolução em andamento ou autorizada.',
  uq_clientes_documento:      'Já existe um cliente cadastrado com este documento (CNPJ/RUC).',
  uq_fornecedores_cnpj:       'Já existe um fornecedor cadastrado com este CNPJ.',
  uq_transportadoras_cnpj:    'Já existe uma transportadora cadastrada com este CNPJ.',
  uq_veiculos_placa:          'Já existe um veículo cadastrado com esta placa.',
  uq_motoristas_cpf:          'Já existe um motorista cadastrado com este CPF.',
  // 27/11/2026 — comparam o valor NORMALIZADO (placa sem hífen/espaço; CPF só dígitos): "ABC-1234" e "ABC1234" são o mesmo.
  uq_veiculos_placa_norm:     'Já existe um veículo cadastrado com esta placa (com ou sem hífen, é a mesma placa).',
  uq_motoristas_cpf_norm:     'Já existe um motorista cadastrado com este CPF (com ou sem pontuação, é o mesmo CPF).',
  uq_propv_doc_chave:         'Já existe um proprietário com este documento (com ou sem pontuação, é o mesmo) — procure-o na lista e vincule o veículo a ele.',
  unq_processos_numero:       'Já existe um processo com este número.',
  unq_processos_numero_nota:  'Já existe um processo com este número de nota.',
  uq_mic_numero:              'Já existe um MIC com o número informado. Ajuste "Próximo nº do MIC" em Configurações → Transporte.',
  uq_crt_numero:              'Já existe um CRT com o número informado. Ajuste "Próximo nº do CRT" em Configurações → Transporte.',
  unq_fatura_agregada_numero: 'Já existe uma fatura com este número.',
  unq_chaveamento_numero:     'Já existe um chaveamento com este número.',
  unq_chaveamento_processo:   'Uma das notas selecionadas já pertence a outro chaveamento.',

  // Os que o operador esbarra no dia a dia (levantados do catálogo em 03/08, não de memória)
  unq_notas_entrada_chave:      'Esta NF-e já foi importada — procure pela chave de acesso antes de importar de novo.',
  idx_mic_nfes_saida_nfe:       'Esta NF-e já está em outro MIC. Uma nota acompanha um único caminhão.',
  unq_memorando_numero_ano:     'Já existe um memorando com este número neste exercício.',
  usuarios_usuario_key:         'Já existe um usuário com este login.',
  unq_produto_cod_forn:         'Já existe um produto com este código para o mesmo fornecedor.',
  unq_consumo_entrada_export:   'Este item da nota de entrada já está vinculado a este processo.',
  unq_consumo_entrada_interno:  'Este item da nota de entrada já está vinculado a esta venda local.',
  unq_processo_volumes_processo:'Este processo já tem volumes registrados.',
  unq_processo_documento:       'Este documento já foi marcado para o processo.',
  unq_numeracao_tipo_serie:     'Já existe numeração cadastrada para este tipo de documento e série.',
  fin_plano_contas_codigo_key:  'Já existe uma conta com este código no plano de contas.',
  fin_centro_custo_codigo_key:  'Já existe um centro de custo com este código.',
  unq_due_numero:               'Já existe uma DU-E com este número.',
  unq_due_processo_viva:        'Este processo já tem uma DU-E ativa.',
};

// Quem aponta para quem — para a mensagem de exclusão dizer O QUE está segurando.
const EM_USO: Record<string, string> = {
  clientes:        'Este cliente está em uso por processos, MIC, CRT ou faturas.',
  fornecedores:    'Este fornecedor está em uso por notas de entrada, memorandos ou produtos.',
  transportadoras: 'Esta transportadora está em uso por processos, MIC, CRT ou veículos.',
  veiculos:        'Este veículo está em uso por processos ou MICs.',
  motoristas:      'Este motorista está vinculado a veículos ou MICs.',
  produtos:        'Este produto está em uso em itens de processo ou notas.',
};

export function errorHandler(err: AppError, req: Request, res: Response, _next: NextFunction): void {
  // 23505 — violação de índice único
  if (err.code === '23505') {
    const msg = (err.constraint && UNICIDADE[err.constraint])
      || 'Já existe um registro com este valor — o campo não aceita duplicidade.';
    res.status(409).json({ success: false, error: 'DUPLICIDADE', message: msg, constraint: err.constraint });
    return;
  }

  // 23503 — violação de chave estrangeira. Na EXCLUSÃO significa "está em uso";
  // na INSERÇÃO significa que o registro apontado não existe.
  if (err.code === '23503') {
    const excluindo = req.method === 'DELETE';
    const alvo = String(req.path.split('/').filter(Boolean)[0] || '');
    const msg = excluindo
      ? (EM_USO[alvo] || 'Este registro está em uso em outro lugar e não pode ser excluído.')
      : 'O registro relacionado informado não existe (ou foi removido).';
    res.status(409).json({ success: false, error: excluindo ? 'EM_USO' : 'RELACAO_INVALIDA', message: msg });
    return;
  }

  // 23502 — NOT NULL. A mensagem crua cita o nome da coluna, que é jargão de banco.
  if (err.code === '23502') {
    res.status(400).json({ success: false, error: 'CAMPO_OBRIGATORIO',
      message: 'Um campo obrigatório não foi preenchido.' });
    return;
  }

  // 22001 — texto maior que a coluna (19/11/2026: cadastro de veículo falhou 3x em produção com a
  // mensagem crua do Postgres). Diz o limite e o que fazer; o detalhe técnico fica no log.
  if (err.code === '22001') {
    const lim = /\((\d+)\)/.exec(err.message || '')?.[1];
    console.error(`[22001] ${req.method} ${req.path}: ${err.message}`);
    res.status(400).json({ success: false, error: 'TEXTO_LONGO',
      message: `Um dos campos passou do tamanho máximo${lim ? ` (${lim} caracteres)` : ''}. Abrevie o texto e salve de novo.` });
    return;
  }

  // 23514 — regra (CHECK) violada. Os campos do CCT (26/11/2026) têm regras de formato/unidade que o operador
  // esbarra no cadastro (ex.: tara "17" quando o campo é em kg). Mensagem de negócio; o técnico vai para o log.
  if (err.code === '23514') {
    const REGRAS: Record<string, string> = {
      chk_veiculos_tara_kg: 'Tara em QUILOS: informe o peso do veículo vazio em kg (ex.: 7900), não em toneladas.',
      chk_veiculos_capacidade_tracao_t: 'Capacidade de tração em TONELADAS, com até 1 casa (ex.: 40 ou 40,5) — não em kg.',
      chk_veiculos_chassi: 'Chassi inválido: de 2 a 20 letras e números.',
      // Proprietários de veículo (27/11/2026)
      chk_propv_doc: 'Documento do proprietário inválido: informe o CPF/CNPJ (ou o documento estrangeiro) com letras ou números.',
      chk_propv_nome: 'Informe o nome do proprietário.',
      chk_propv_rntrc: 'RNTRC do proprietário deve ter exatamente 8 dígitos (consulte na ANTT).',
      chk_propv_tpprop: 'Tipo do proprietário: TAC agregado, TAC independente ou empresa/cooperativa.',
      chk_transportadoras_licenca_internacional: 'Licença TNTI/TETI no formato NNNN/NN (ex.: 6300/19).',
      chk_transportadoras_tipo_transporte: 'Tipo de transporte: Regular, Próprio ou Ocasional.',
      chk_transportadoras_autorizacao_ocasional: 'Autorização ocasional inválida (até 20 letras e números).',
      chk_motoristas_documento_tipo: 'Tipo do documento do motorista: até 3 letras (RG, CI, PAS, DNI, CPF).',
      chk_mic_motoristas_documento_tipo: 'Tipo do documento do motorista: até 3 letras (RG, CI, PAS, DNI, CPF).',
      chk_mic_veiculos_lacres: 'Lacres: de 1 a 4 por placa, só letras e números (até 15).',
      chk_mic_frete_usd: 'Frete em dólar não pode ser negativo.',
      chk_crt_frete_forma_pagamento: 'Forma de pagamento do frete: Prepaid ou Collect.',
    };
    console.error(`[23514] ${req.method} ${req.path}: ${err.constraint} ${err.message}`);
    res.status(400).json({ success: false, error: 'REGRA_DO_CAMPO',
      message: (err.constraint && REGRAS[err.constraint]) || 'Um dos valores informados não segue a regra do campo. Confira e salve de novo.' });
    return;
  }
  // 22003 — número grande demais para a coluna (ex.: capacidade 40000 num campo em toneladas).
  if (err.code === '22003') {
    console.error(`[22003] ${req.method} ${req.path}: ${err.message}`);
    res.status(400).json({ success: false, error: 'NUMERO_GRANDE',
      message: 'Um número passou do tamanho do campo — confira a unidade (kg × toneladas) e salve de novo.' });
    return;
  }

  const status = err.status || 500;
  const code = err.code || 'INTERNAL_ERROR';
  if (process.env.NODE_ENV !== 'production') {
    console.error(`[ERROR] ${req.method} ${req.path}:`, err.message);
    if (err.stack) console.error(err.stack);
  }
  res.status(status).json({ success: false, error: code, message: err.message || 'Erro interno do servidor' });
}
