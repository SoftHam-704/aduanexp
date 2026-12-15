/**
 * Pré-checagem do MDF-e antes de transmitir.
 *
 * Portado de `MeuDFe/backend/src/lib/mdfe-validator.ts` e ESTENDIDO. O princípio é o mesmo já
 * praticado na NF-e 7501 deste projeto: **não transmitir o que a SEFAZ vai recusar**. Rejeição
 * consome crédito da ACBr, queima número e devolve mensagem que o operador não entende.
 *
 * As duas travas novas (07/08/2026) atacam a dúvida que ficou aberta no desenho — *"a frota é
 * própria ou contratam transportadora?"*. Em vez de esperar a resposta, o módulo suporta os dois
 * `tpEmit` e barra a combinação inválida com mensagem que diz o que fazer:
 *   · tpEmit = 1 (prestador de serviço) exige RNTRC — e os veículos paraguaios da frota estão
 *     com RNTRC vazio, o que rejeitaria na SEFAZ (achado no MIC em 06/08).
 *   · tpEmit = 1 aceita CT-e, não NF-e; carga própria (2) é o inverso.
 */
import type { MdfeInput, MdfeVeiculo } from './mdfe-payload';
import { ufsPercurso, codigoRodado, codigoCarroceria, descargaDo, normalizarCiot, tpProp } from './mdfe-payload';

/** CNPJ com dígito verificador (a SEFAZ confere o DV — inclusive o da seguradora). */
export function cnpjValido(v: unknown): boolean {
  const c = String(v ?? '').replace(/\D/g, '');
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = base.split('').reduce((s, d, i) => s + Number(d) * pesos[i], 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(c.slice(0, 12)) === Number(c[12]) && dv(c.slice(0, 13)) === Number(c[13]);
}
const docValido = (v: unknown) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length === 11 ? cpfValido(d) : d.length === 14 ? cnpjValido(d) : false; };

export interface MdfeErro { campo: string; mensagem: string }

/**
 * CPF com dígito verificador — não só 11 dígitos.
 *
 * 🔴 A primeira transmissão de teste passou pela minha validação e MORREU na ACBr:
 *   "O campo 'infMDFe.infModal.rodo.veicTracao.condutor[0].CPF' deve ser um CPF válido"
 * Eu checava apenas o comprimento. Pré-checagem que aprova o que o destino recusa não serve
 * para nada — é o mesmo princípio que já vale na NF-e aqui: não transmitir o que será rejeitado.
 */
/**
 * Chave de acesso de 44 dígitos com DV — módulo 11, pesos 2..9 cíclicos da direita para a
 * esquerda sobre os 43 primeiros dígitos. Vale para NF-e, CT-e e MDF-e (a regra é a mesma).
 */
export function chaveValida(v: unknown): boolean {
  const c = String(v ?? '').replace(/\D/g, '');
  if (c.length !== 44) return false;
  let soma = 0; let peso = 2;
  for (let i = 42; i >= 0; i--) { soma += Number(c[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const resto = soma % 11;
  const dv = resto === 0 || resto === 1 ? 0 : 11 - resto;
  return dv === Number(c[43]);
}

export function cpfValido(v: unknown): boolean {
  const c = String(v ?? '').replace(/\D/g, '');
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;   // 000…, 111… são inválidos
  const dv = (base: string, pesoInicial: number) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (pesoInicial - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(c.slice(0, 9), 10) === Number(c[9]) && dv(c.slice(0, 10), 11) === Number(c[10]);
}

export function validarMdfe(input: MdfeInput): MdfeErro[] {
  const e: MdfeErro[] = [];
  const { cab, emitente, veiculo, reboques = [], condutores, documentos } = input;
  const exige = (v: unknown, campo: string, rotulo: string) => {
    if (v === null || v === undefined || String(v).trim() === '') e.push({ campo, mensagem: `${rotulo} é obrigatório.` });
  };
  const so = (v: unknown) => String(v ?? '').replace(/\D/g, '');

  // ── Emitente (27/11/2026: nada de "NAO INFORMADO" nem IE "ISENTO" inventados) ──
  exige(emitente.razao_social, 'emitente.razao_social', 'Razão social do emitente');
  if (so(emitente.cnpj).length !== 14) {
    e.push({ campo: 'emitente.cnpj', mensagem: 'CNPJ do emitente inválido — confira em Configurações → Dados gerais.' });
  }
  exige(emitente.uf, 'emitente.uf', 'UF do emitente');
  if (!so(emitente.inscricao_estadual)) e.push({ campo: 'emitente.inscricao_estadual', mensagem: 'Inscrição estadual do emitente não cadastrada — preencha em Configurações → Dados gerais.' });
  if (!String(emitente.endereco || '').trim()) e.push({ campo: 'emitente.endereco', mensagem: 'Endereço (logradouro) do emitente não cadastrado — Configurações → Dados gerais.' });
  if (!String(emitente.bairro || '').trim()) e.push({ campo: 'emitente.bairro', mensagem: 'Bairro do emitente não cadastrado — Configurações → Dados gerais.' });
  if (!emitente.cidade_ibge) {
    e.push({ campo: 'emitente.cidade_ibge', mensagem: 'Município do emitente sem código IBGE. Selecione a cidade em Configurações → Dados gerais (rejeição 407 da SEFAZ).' });
  }

  // ── Percurso ──
  exige(cab.uf_inicio, 'uf_inicio', 'UF de início do percurso');
  exige(cab.uf_fim, 'uf_fim', 'UF de fim do percurso');
  if (!cab.municipio_carga_ibge) e.push({ campo: 'municipio_carga_id', mensagem: 'Informe o município de carregamento.' });
  // UFs de percurso (infPercurso): só siglas válidas, sem repetir e sem incluir início/fim (rejeição 663 se faltar entre UFs não vizinhas).
  {
    const lista = ufsPercurso(cab.ufs_percurso);
    const invalidas = lista.filter((u) => !/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(u));
    if (invalidas.length) e.push({ campo: 'ufs_percurso', mensagem: 'UF de percurso inválida: ' + invalidas.join(', ') + '.' });
    else if (new Set(lista).size !== lista.length) e.push({ campo: 'ufs_percurso', mensagem: 'UF de percurso repetida.' });
    else if (lista.some((u) => u === String(cab.uf_inicio).toUpperCase() || u === String(cab.uf_fim).toUpperCase())) e.push({ campo: 'ufs_percurso', mensagem: 'As UFs de início e de fim não entram no percurso; informe só as intermediárias.' });
  }
  // Revisão 27/11: município tem de ser da UF declarada (trocar a UF na tela não limpava o município).
  if (cab.municipio_carga_uf && cab.uf_inicio && cab.municipio_carga_uf.toUpperCase() !== cab.uf_inicio.toUpperCase()) {
    e.push({ campo: 'municipio_carga_id', mensagem: `Município de carregamento (${cab.municipio_carga_nome}/${cab.municipio_carga_uf}) não é da UF de início ${cab.uf_inicio}.` });
  }
  if (cab.municipio_descarga_uf && cab.uf_fim && cab.municipio_descarga_uf.toUpperCase() !== cab.uf_fim.toUpperCase()) {
    e.push({ campo: 'municipio_descarga_id', mensagem: `Município de descarregamento (${cab.municipio_descarga_nome}/${cab.municipio_descarga_uf}) não é da UF de fim ${cab.uf_fim}.` });
  }

  // ── Veículos (tração + reboques): tudo do cadastro, nada presumido ──
  exige(veiculo?.placa, 'veiculo_id', 'Veículo de tração');
  const cnpjEmit = so(emitente.cnpj);
  const checarVeiculo = (v: MdfeVeiculo, papel: 'tração' | 'reboque') => {
    const placa = v?.placa || '—';
    if (!(Number(v?.tara_kg) >= 500)) e.push({ campo: 'veiculo_id', mensagem: `Veículo ${placa} (${papel}): falta a TARA em kg (peso vazio, ex.: 7900) — Cadastros → Veículos, seção CCT / Portal Único.` });
    if (papel === 'tração') {
      const rod = codigoRodado(v?.tipo_rodado);
      if (!rod) e.push({ campo: 'veiculo_id', mensagem: `Veículo ${placa}: tipo de rodado "${v?.tipo_rodado ?? ''}" não reconhecido — use Truck, Toco, Cavalo mecânico, VAN ou Utilitário (Cadastros → Veículos).` });
      else if (!codigoCarroceria(v?.tipo_carroceria, rod)) e.push({ campo: 'veiculo_id', mensagem: `Veículo ${placa}: tipo de carroceria "${v?.tipo_carroceria ?? ''}" não reconhecido — use Aberta, Fechada/Baú, Graneleira, Porta-contêiner ou Sider (Cadastros → Veículos).` });
    } else {
      if (!codigoCarroceria(v?.tipo_carroceria)) e.push({ campo: 'reboques', mensagem: `Reboque ${placa}: tipo de carroceria "${v?.tipo_carroceria ?? ''}" não reconhecido ou vazio — use Aberta, Fechada/Baú, Graneleira, Porta-contêiner ou Sider (Cadastros → Veículos).` });
      if (!(Number(v?.capacidade_kg) >= 500)) e.push({ campo: 'reboques', mensagem: `Reboque ${placa}: falta a CAPACIDADE de carga em kg (o MDF-e exige no reboque) — Cadastros → Veículos.` });
    }
    // Proprietário: vazio não pode virar "é da empresa" por omissão (regras 740/745).
    const doc = so(v?.proprietario_doc);
    if (!doc) {
      e.push({ campo: 'veiculo_id', mensagem: `Veículo ${placa}: sem proprietário vinculado. Em Cadastros → Veículos, escolha o proprietário (Cadastros → Proprietários) — se for da própria empresa, o proprietário é ela mesma (rejeições 740/745).` });
    } else if (doc !== cnpjEmit) {
      if (doc.length !== 11 && doc.length !== 14) {
        e.push({ campo: 'veiculo_id', mensagem: `Veículo ${placa}: proprietário (${v?.proprietario_nome || '—'}) com documento de ${doc.length} dígitos. O MDF-e aceita só CPF ou CNPJ no grupo do proprietário — veículo com dono estrangeiro não pode ser manifestado no trecho brasileiro.` });
      } else if (!docValido(doc)) {
        e.push({ campo: 'veiculo_id', mensagem: `Veículo ${placa}: CPF/CNPJ do proprietário ${v?.proprietario_doc} é inválido (dígito verificador).` });
      }
      if (!so(v?.proprietario_rntrc)) e.push({ campo: 'veiculo_id', mensagem: `Veículo ${placa} é de terceiro (${v?.proprietario_nome || '—'}): falta o RNTRC do proprietário — Cadastros → Proprietários (vale para todos os veículos dele).` });
      else if (so(v?.proprietario_rntrc).length !== 8) e.push({ campo: 'veiculo_id', mensagem: `Veículo ${placa}: RNTRC do proprietário deve ter 8 dígitos (tem ${so(v?.proprietario_rntrc).length}).` });
      if (tpProp(v?.proprietario_tipo) === null) e.push({ campo: 'veiculo_id', mensagem: `Veículo ${placa}: tipo do proprietário "${v?.proprietario_tipo || '—'}" não diz se é TAC agregado, TAC independente ou empresa/outros — corrija em Cadastros → Proprietários (o MDF-e exige).` });
      if (!String(v?.proprietario_nome || '').trim()) e.push({ campo: 'veiculo_id', mensagem: `Veículo ${placa} é de terceiro: falta o nome do proprietário — Cadastros → Proprietários.` });
    }
  };
  if (veiculo?.placa) checarVeiculo(veiculo, 'tração');
  if (reboques.length > 3) e.push({ campo: 'reboques', mensagem: 'O MDF-e aceita no máximo 3 reboques.' });
  for (const r of reboques) checarVeiculo(r, 'reboque');

  if (!condutores?.length) {
    e.push({ campo: 'condutores', mensagem: 'Adicione ao menos um condutor.' });
  } else {
    condutores.forEach((c, i) => {
      if (!String(c.nome || '').trim()) e.push({ campo: `condutores[${i}].nome`, mensagem: `Condutor ${i + 1}: nome obrigatório.` });
      // O MDF-e exige CPF com DV válido — motorista estrangeiro só com Cédula não atende.
      if (!cpfValido(c.cpf)) {
        const bruto = so(c.cpf);
        e.push({
          campo: `condutores[${i}].cpf`,
          mensagem: bruto.length === 11
            ? `Condutor ${i + 1} (${c.nome}): CPF ${c.cpf} é inválido (dígito verificador não confere). Corrija em Cadastros → Motoristas.`
            : `Condutor ${i + 1} (${c.nome}): o MDF-e exige CPF válido de 11 dígitos. Motorista estrangeiro sem CPF não pode conduzir o trecho brasileiro manifestado.`,
        });
      }
    });
  }

  // ── Carga ──
  exige(cab.produto_predominante, 'produto_predominante', 'Produto predominante');
  if (!/^(0[1-9]|1[0-2])$/.test(String(cab.tipo_carga || ''))) e.push({ campo: 'tipo_carga', mensagem: 'Escolha o tipo de carga (granel, carga geral, conteinerizada…) — vai no produto predominante do MDF-e.' });
  if (cab.ncm_predominante && !/^\d{2,8}$/.test(so(cab.ncm_predominante))) e.push({ campo: 'ncm_predominante', mensagem: 'NCM do produto predominante: de 2 a 8 dígitos.' });
  if (documentos?.length === 1) {
    if (so(cab.cep_carrega).length !== 8) e.push({ campo: 'cep_carrega', mensagem: 'MDF-e com 1 documento (lotação) exige o CEP do local de CARREGAMENTO.' });
    if (so(cab.cep_descarrega).length !== 8) e.push({ campo: 'cep_descarrega', mensagem: 'MDF-e com 1 documento (lotação) exige o CEP do local de DESCARREGAMENTO.' });
  }
  if (cab.rntrc && so(cab.rntrc).length !== 8) e.push({ campo: 'rntrc', mensagem: `RNTRC do emitente deve ter 8 dígitos (tem ${so(cab.rntrc).length}).` });
  if (!(Number(cab.valor_carga) > 0)) e.push({ campo: 'valor_carga', mensagem: 'Valor total da carga deve ser maior que zero.' });
  if (!(Number(cab.peso_carga) > 0)) e.push({ campo: 'peso_carga', mensagem: 'Peso da carga deve ser maior que zero.' });

  // ── Documentos (cada um com município de DESCARGA real — nunca o de carga) ──
  if (!documentos?.length) {
    e.push({ campo: 'documentos', mensagem: 'Vincule ao menos um documento ao manifesto.' });
  } else {
    documentos.forEach((d, i) => {
      const ch = so(d.chave);
      if (ch.length !== 44) {
        e.push({ campo: `documentos[${i}].chave`, mensagem: `Documento ${i + 1}: chave deve ter 44 dígitos (tem ${ch.length}).` });
      } else if (!chaveValida(ch)) {
        e.push({ campo: `documentos[${i}].chave`, mensagem: `Documento ${i + 1}: a chave ${ch.slice(0, 8)}…${ch.slice(-6)} tem dígito verificador inválido (rejeição 604 da SEFAZ).` });
      }
    });
    // Revisão 27/11: documento sem peso somava como zero e o manifesto declarava peso a menos.
    const semPeso = documentos.filter((d) => !(Number(d.peso) > 0));
    if (semPeso.length) e.push({ campo: 'documentos', mensagem: `${semPeso.length} documento(s) sem peso bruto (ex.: …${so(semPeso[0].chave).slice(-8)}) — o peso da carga sairia menor que o real. Confira a nota.` });
    if (documentos.some((d) => !descargaDo(d, cab).ibge)) {
      e.push({ campo: 'municipio_descarga_id', mensagem: 'Informe o município de DESCARREGAMENTO (onde a carga será entregue) — não é o de carregamento.' });
    }
  }

  // ── Seguro (real ou nenhum) ──
  const s = cab.seguro;
  if (s) {
    if (![1, 2].includes(Number(s.resp))) e.push({ campo: 'seg_resp', mensagem: 'Seguro: informe quem é o responsável (emitente ou contratante).' });
    if (Number(s.resp) === 2 && !docValido(s.resp_doc)) e.push({ campo: 'seg_resp_doc', mensagem: 'Seguro: responsável "contratante" exige o CPF/CNPJ válido dele.' });
    const nome = String(s.seguradora_nome || '').trim();
    if (nome || s.seguradora_cnpj) {
      if (!nome) e.push({ campo: 'seg_nome', mensagem: 'Seguro: falta o nome da seguradora.' });
      else if (nome.length > 30) e.push({ campo: 'seg_nome', mensagem: `Seguro: nome da seguradora com ${nome.length} caracteres — o MDF-e aceita até 30. Abrevie (ex.: "SEGUROS SURA S/A").` });
      if (!cnpjValido(s.seguradora_cnpj)) e.push({ campo: 'seg_cnpj', mensagem: 'Seguro: CNPJ da seguradora ausente ou inválido.' });
    }
    if ((s.averbacoes || []).some((a) => String(a || '').trim().length > 40)) e.push({ campo: 'seg_averbacoes', mensagem: 'Seguro: número de averbação com mais de 40 caracteres.' });
  }

  // ── CIOT (se informado, completo) ──
  if (cab.ciot?.numero || cab.ciot?.doc) {
    if (normalizarCiot(cab.ciot?.numero).length !== 12) e.push({ campo: 'ciot', mensagem: 'CIOT deve ter 12 dígitos (os 4 depois da barra são de verificação e não vão no MDF-e).' });
    if (!docValido(cab.ciot?.doc)) e.push({ campo: 'ciot_doc', mensagem: 'CIOT: informe o CPF/CNPJ válido do responsável pela geração do CIOT.' });
  }
  if (cab.contratante?.doc && !docValido(cab.contratante.doc)) e.push({ campo: 'contratante_doc', mensagem: 'Contratante: CPF/CNPJ inválido.' });

  // ── Pagamento do frete (infPag) — NT 2025.001: obrigatório na carga LOTAÇÃO (1 documento) com emitente prestador
  //    ou transportador próprio com tpTransp (veículo de terceiro). Rejeições 301 (NCM) e 302 (infPag). ──
  const donoTerceiro = !!so(veiculo?.proprietario_doc) && so(veiculo?.proprietario_doc) !== so(emitente.cnpj);
  const lotacao = documentos?.length === 1 && (cab.tipo_emitente === 1 || donoTerceiro);
  const pg = cab.pagamento;
  const pgTem = !!(pg && (so(pg.doc) || Number(pg.valor_contrato) > 0 || Number(pg.valor_frete) > 0 || pg.banco || pg.agencia || pg.cnpj_ipef || pg.pix));
  if (lotacao && !so(cab.ncm_predominante)) e.push({ campo: 'ncm_predominante', mensagem: 'Carga lotação (1 documento) exige o NCM do produto predominante (rejeição 301).' });
  if (lotacao || pgTem) {
    const motivo = lotacao ? ' (carga lotação, rejeição 302)' : '';
    if (!docValido(pg?.doc)) e.push({ campo: 'pag_doc', mensagem: `Pagamento do frete: informe o CPF/CNPJ válido de quem paga${motivo}.` });
    if (!(Number(pg?.valor_frete) > 0)) e.push({ campo: 'pag_valor_frete', mensagem: `Pagamento do frete: informe o valor do frete${motivo}.` });
    if (!(Number(pg?.valor_contrato) > 0)) e.push({ campo: 'pag_valor_contrato', mensagem: `Pagamento do frete: informe o valor total do contrato${motivo}.` });
    if (pg?.ind !== 0 && pg?.ind !== 1) e.push({ campo: 'pag_ind', mensagem: `Pagamento do frete: diga se é à vista ou a prazo${motivo}.` });
    const modos = [!!String(pg?.pix || '').trim(), !!so(pg?.cnpj_ipef), !!(so(pg?.banco) || String(pg?.agencia || '').trim())].filter(Boolean).length;
    if (modos > 1) e.push({ campo: 'pag_pix', mensagem: 'Dados bancários: use só UMA forma (PIX, CNPJ da instituição de pagamento ou banco + agência).' });
    if (String(pg?.pix || '').trim() && (String(pg?.pix).trim().length < 2 || String(pg?.pix).trim().length > 60)) e.push({ campo: 'pag_pix', mensagem: 'Chave PIX: de 2 a 60 caracteres.' });
    if (so(pg?.cnpj_ipef) && so(pg?.cnpj_ipef).length !== 14) e.push({ campo: 'pag_cnpj_ipef', mensagem: 'CNPJ da instituição de pagamento (IPEF) deve ter 14 dígitos.' });
    if ((so(pg?.banco) && !String(pg?.agencia || '').trim()) || (!so(pg?.banco) && String(pg?.agencia || '').trim())) e.push({ campo: 'pag_banco', mensagem: 'Dados bancários: informe banco E agência.' });
  }

  // ── tpEmit: a natureza da operação ──
  if (cab.tipo_emitente === 1) {
    if (!so(cab.rntrc)) e.push({ campo: 'rntrc', mensagem: 'Emitente "Prestador de serviço de transporte" exige RNTRC (registro ANTT). Se a carga é da própria empresa, use "Carga própria".' });
    if (documentos?.some((d) => d.tipo === 'NFE')) e.push({ campo: 'documentos', mensagem: 'Emitente "Prestador de serviço" manifesta CT-e, não NF-e (rejeição 638). Para manifestar NF-e diretamente, use "Carga própria".' });
    if (!docValido(cab.contratante?.doc)) e.push({ campo: 'contratante_doc', mensagem: 'Prestador de serviço exige o CONTRATANTE real do transporte (rejeição 578) — não se usa a própria empresa no lugar dele.' });
    if (!s) e.push({ campo: 'seg_resp', mensagem: 'Prestador de serviço exige o seguro da carga (rejeição 698).' });
    else {
      if (!String(s.seguradora_nome || '').trim() || !cnpjValido(s.seguradora_cnpj)) e.push({ campo: 'seg_nome', mensagem: 'Prestador de serviço: informe seguradora e CNPJ dela (rejeição 699).' });
      if (!String(s.apolice || '').trim()) e.push({ campo: 'seg_apolice', mensagem: 'Prestador de serviço: informe o número da apólice (rejeição 699).' });
      if (!(s.averbacoes || []).some((a) => String(a || '').trim())) e.push({ campo: 'seg_averbacoes', mensagem: 'Prestador de serviço: informe ao menos uma averbação (rejeição 699).' });
    }
  } else if (documentos?.some((d) => d.tipo === 'CTE')) {
    e.push({ campo: 'documentos', mensagem: 'Em "Carga própria" o manifesto leva NF-es. CT-e vinculado exige emitente "Prestador de serviço".' });
  }

  return e;
}
