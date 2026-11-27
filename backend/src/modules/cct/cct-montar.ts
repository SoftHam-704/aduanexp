/**
 * MIC do AduanExp → entrada do builder da manifestação CCT (cct-manifestacao-xml.ts).
 *
 * Lê o MIC e tudo o que ele aponta (transportadora, veículos, condutor, NF-e, CRT, cliente, rota do
 * corredor em public.cct_rotas) e devolve:
 *   · `pendencias` — o que falta, em português, para a tela mostrar ANTES de transmitir;
 *   · `input`/`xml` — só quando não há pendência e o builder aceitou.
 * Mapeamento conferido contra a manifestação real da Colorado Transportes (MIC BR630004126, 24/11/2026):
 * docs/due/CCT_MANIFESTACAO_2026-11-26.md. Não grava nada.
 */
import { TenantDB } from '../../config/database';
import {
  buildCctManifestacaoXml, CctManifestacaoInput, CctCarga, CctTransportadorTipo, CctCondutor, CctXmlError,
} from '../mic/cct-manifestacao-xml';
import { AmbienteDue } from '../due/siscomex.client';

const soDigitos = (s: unknown) => String(s ?? '').replace(/\D/g, '');
const vazio = (v: any) => v == null || String(v).trim() === '';

export interface MontagemCct {
  micId: string;
  micNumero: string | null;
  transportadoraId: string | null;
  transportadoraNome: string | null;
  pendencias: string[];
  input?: CctManifestacaoInput;
  xml?: string;
  /** Resumo para a tela de conferência. */
  resumo?: Record<string, any>;
}

export async function montarManifestacao(db: TenantDB, micId: string, ambiente: AmbienteDue): Promise<MontagemCct> {
  const p: string[] = [];
  const m = (await db.query(`
    SELECT m.*, to_char(m.data, 'YYYY-MM-DD') AS data_iso,
           t.id AS t_id, t.nome AS t_nome, t.cnpj AS t_cnpj, t.uf AS t_uf, t.endereco AS t_endereco,
           t.tipo_transporte, t.licenca_internacional, to_char(t.licenca_internacional_vencimento, 'YYYY-MM-DD') AS licenca_venc,
           t.autorizacao_ocasional, to_char(t.autorizacao_ocasional_vencimento, 'YYYY-MM-DD') AS autorizacao_venc,
           t.apolice_seguro, to_char(t.apolice_vencimento, 'YYYY-MM-DD') AS apolice_venc, tp.codigo_iso AS t_pais,
           cl.razao_social AS cl_nome, cl.endereco AS cl_endereco, cl.numero AS cl_numero, cl.cidade AS cl_cidade, pc.codigo_iso AS cl_pais,
           mo.codigo_num AS moeda_num,
           cr.numero AS cr_numero, to_char(cr.data, 'YYYY-MM-DD') AS cr_data, cr.frete_forma_pagamento, cr.consignado_a_ordem
      FROM mic m
      LEFT JOIN transportadoras t ON t.id = m.transportadora_id
      LEFT JOIN public.cidades tc ON tc.id = t.cidade_id
      LEFT JOIN public.paises tp ON tp.id = tc.pais_id
      LEFT JOIN clientes cl ON cl.id = m.cliente_id
      LEFT JOIN public.paises pc ON pc.id = cl.pais_id
      LEFT JOIN public.moedas mo ON mo.id = m.moeda_id
      LEFT JOIN crt cr ON cr.id = m.crt_id
     WHERE m.id = $1`, [micId])).rows[0];
  if (!m) return { micId, micNumero: null, transportadoraId: null, transportadoraNome: null, pendencias: ['MIC não encontrado.'] };
  const base: MontagemCct = { micId, micNumero: m.numero, transportadoraId: m.t_id || null, transportadoraNome: m.t_nome || null, pendencias: p };

  const cfg = (await db.query(`SELECT tipo_volume_padrao, frete_forma_pagamento_padrao, consignado_a_ordem_padrao FROM config_cct WHERE singleton LIMIT 1`)).rows[0] || {};
  const emit = (await db.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0];

  // ── transportadora ──
  if (!m.t_id) p.push('O MIC não tem transportadora.');
  const brasileira = !m.t_pais ? String(m.t_uf || '').toUpperCase() !== 'EX' : m.t_pais === 'BR';
  let transp: CctTransportadorTipo | null = null;
  if (m.t_id) {
    const tipo = String(m.tipo_transporte || '').toUpperCase();
    if (!tipo) p.push(`Transportadora ${m.t_nome}: falta o tipo de transporte (Regular/Próprio/Ocasional) — Cadastros → Transportadoras, seção CCT.`);
    else if (tipo === 'OCASIONAL') {
      if (vazio(m.autorizacao_ocasional)) p.push(`Transportadora ${m.t_nome}: falta a autorização ocasional.`);
    } else if (vazio(m.licenca_internacional)) p.push(`Transportadora ${m.t_nome}: falta a licença ${brasileira ? 'TNTI' : 'complementar TETI'} (ANTT).`);
    if (tipo && !brasileira) p.push(`Transportadora ${m.t_nome} é estrangeira — a manifestação de transportador estrangeiro ainda não está pronta no AduanExp.`);
    if (tipo && brasileira) {
      if (tipo === 'REGULAR') transp = { tipo: 'brasileiroRegular', licencaTNTI: m.licenca_internacional };
      else if (tipo === 'PROPRIO') transp = { tipo: 'brasileiroProprio', licencaTNTI: m.licenca_internacional, vencimentoLicenca: m.licenca_venc || undefined };
      else transp = { tipo: 'brasileiroOcasional', autorizacaoOcasional: m.autorizacao_ocasional, vencimentoAutorizacao: m.autorizacao_venc || undefined, cnpj: soDigitos(m.t_cnpj) || undefined };
    }
    // Chave da transportadora no ambiente em que vai sair.
    const k = (await db.query(`SELECT 1 FROM transportadora_chaves_portal WHERE transportadora_id = $1 AND ambiente = $2 AND expira_em >= CURRENT_DATE`, [m.t_id, ambiente])).rows[0];
    if (!k) p.push(`Transportadora ${m.t_nome}: sem chave de acesso válida de ${ambiente === 'producao' ? 'produção' : 'validação'} — Exportação → CCT → Chaves de acesso.`);
  }

  // ── veículos ──
  const vs = (await db.query(`
    -- Regra 4 (revisão 27/11, I5): documento, nome do dono e chassi saem da CÓPIA CONGELADA do MIC quando ela existe —
    -- a manifestação tem de dizer o mesmo que o MIC impresso, mesmo que o dono tenha sido corrigido depois no cadastro.
    -- Endereço e país do dono estrangeiro não estão na cópia: continuam vindo do cadastro.
    SELECT mv.papel, upper(mv.placa) AS placa, mv.lacres, v.tipo, v.tara_kg, v.capacidade_tracao_t, v.marca, v.ano,
           CASE WHEN mv.dados_congelados_em IS NOT NULL THEN mv.chassi ELSE v.chassi END AS chassi,
           CASE WHEN mv.dados_congelados_em IS NOT NULL THEN mv.proprietario_cpf_cnpj ELSE v.proprietario_cpf_cnpj END AS proprietario_cpf_cnpj,
           CASE WHEN mv.dados_congelados_em IS NOT NULL THEN mv.proprietario_nome ELSE v.proprietario_nome END AS proprietario_nome,
           v.proprietario_endereco, pp.codigo_iso AS proprietario_pais
      FROM mic_veiculos mv LEFT JOIN veiculos_com_dono v ON v.id = mv.veiculo_id   -- dono pelo cadastro próprio (27/11)
      LEFT JOIN public.paises pp ON pp.id = v.proprietario_pais_id
     WHERE mv.mic_id = $1
     ORDER BY CASE mv.papel WHEN 'cavalo' THEN 0 WHEN 'reboque' THEN 1 WHEN 'semi' THEN 2 ELSE 3 END`, [micId])).rows;
  // Revisão 26/11 (achado 2): só cavalo + reboque/semi viajam. O "substituto" é um cavalo ALTERNATIVO do MIC
  // impresso — não vai no XML (entraria como reboque, ou transformaria um truck em cavalo com reboque).
  const trator = vs.find((v: any) => v.papel === 'cavalo');
  const reboques = vs.filter((v: any) => (v.papel === 'reboque' || v.papel === 'semi') && v.placa);
  if (!trator) p.push('O MIC não tem o cavalo/caminhão.');
  const taraOk = (v: any) => v.tara_kg != null && Number(v.tara_kg) >= 500;
  for (const v of [trator, ...reboques].filter(Boolean)) if (v.placa && !taraOk(v)) p.push(`Veículo ${v.placa}: falta a tara em kg — Cadastros → Veículos, seção CCT.`);
  if (trator) {
    if (vazio(trator.chassi)) p.push(`Veículo ${trator.placa}: falta o chassi — Cadastros → Veículos, seção CCT.`);
    if (trator.capacidade_tracao_t == null) p.push(`Veículo ${trator.placa}: falta a capacidade de tração (t) — Cadastros → Veículos, seção CCT.`);
    if (vazio(trator.marca)) p.push(`Veículo ${trator.placa}: falta a marca.`);
    if (!trator.ano) p.push(`Veículo ${trator.placa}: falta o ano de fabricação.`);
  }
  // Proprietário (revisão 26/11, achado 7): vazio NÃO pode virar "o transportador é o dono" por omissão.
  let proprietario: any = undefined;
  if (trator) {
    const doc = soDigitos(trator.proprietario_cpf_cnpj);
    const docBruto = String(trator.proprietario_cpf_cnpj || '').toUpperCase().replace(/[^0-9A-Z-]/g, '');
    if (!docBruto) p.push(`Veículo ${trator.placa}: falta o CPF/CNPJ do proprietário (se for da própria transportadora, informe o CNPJ dela) — Cadastros → Veículos.`);
    // CPF/CNPJ chega com qualquer pontuação ("015246280001-59", "01.524.628/0001-59"): só dígitos + . - / espaço.
    const ehDocBr = /^[\d.\-/\s]+$/.test(String(trator.proprietario_cpf_cnpj || '').trim()) && (doc.length === 11 || doc.length === 14);
    if (!docBruto) { /* pendência já registrada acima */ }
    else if (doc && doc === soDigitos(m.t_cnpj)) proprietario = undefined;            // é o transportador → omitido
    else if (ehDocBr && doc.length === 11) proprietario = { cpf: doc };
    else if (ehDocBr && doc.length === 14) proprietario = { cnpj: doc };
    else {
      // Documento que não é CPF/CNPJ = proprietário estrangeiro: precisa de nome, endereço e país.
      const falta = [!trator.proprietario_nome && 'nome', !trator.proprietario_endereco && 'endereço', !trator.proprietario_pais && 'país'].filter(Boolean);
      if (falta.length) p.push(`Veículo ${trator.placa}: proprietário estrangeiro (${docBruto}) — falta ${falta.join(', ')} na seção CCT do cadastro.`);
      else if (docBruto.length > 14) p.push(`Veículo ${trator.placa}: documento do proprietário estrangeiro com mais de 14 caracteres.`);
      else proprietario = { idFiscal: docBruto, nome: String(trator.proprietario_nome).slice(0, 60), endereco: String(trator.proprietario_endereco).slice(0, 120), pais: trator.proprietario_pais };
    }
  }
  const eTruck = trator && !reboques.length;
  if (trator && !eTruck && reboques.length > 3) p.push('O CCT aceita no máximo 3 reboques por caminhão.');

  // ── condutor (titular) ──
  const mot = (await db.query(`
    SELECT mm.nome, mm.documento, mm.documento_tipo AS doc_tipo_mic, mt.cpf, mt.rg_cedula, mt.documento_tipo
      FROM mic_motoristas mm LEFT JOIN motoristas mt ON mt.id = mm.motorista_id
     WHERE mm.mic_id = $1 AND mm.papel = 'titular' LIMIT 1`, [micId])).rows[0];
  let condutor: CctCondutor | null = null;
  if (!mot) p.push('O MIC não tem motorista titular.');
  else {
    const tipoDoc = String(mot.doc_tipo_mic || mot.documento_tipo || '').toUpperCase();
    const cpf = soDigitos(mot.cpf);
    if (tipoDoc === 'CPF' || (!tipoDoc && cpf.length === 11)) condutor = { cpf: cpf || soDigitos(mot.documento) };
    else {
      const doc = String(mot.documento || mot.rg_cedula || '').trim();
      if (!doc) p.push(`Motorista ${mot.nome}: falta o documento (RG/Cédula).`);
      if (!tipoDoc) p.push(`Motorista ${mot.nome}: falta o tipo do documento (RG, CI…) — Cadastros → Motoristas.`);
      if (doc && tipoDoc) condutor = { nome: mot.nome, documento: doc, tipoDocumento: tipoDoc };
    }
  }

  // ── NF-e e rota do corredor ──
  const nfes = (await db.query(`
    SELECT ns.numero, ns.chave_acesso, ns.status, p.corredor_codigo
      FROM mic_nfes_saida mn JOIN nfes_saida ns ON ns.id = mn.nfe_saida_id JOIN processos p ON p.id = ns.processo_id
     WHERE mn.mic_id = $1 ORDER BY ns.numero`, [micId])).rows;
  if (!nfes.length) p.push('O MIC não tem NF-e.');
  const naoAut = nfes.filter((n: any) => n.status !== 'AUTORIZADA' || soDigitos(n.chave_acesso).length !== 44);
  if (naoAut.length) p.push(`NF-e sem autorização: ${naoAut.map((n: any) => n.numero).join(', ')} — só nota autorizada vai para o CCT.`);
  const corredores = [...new Set(nfes.map((n: any) => n.corredor_codigo).filter(Boolean))];
  let rota: any = null;
  if (corredores.length > 1) p.push(`As NF-e do MIC são de corredores diferentes (${corredores.join(', ')}).`);
  else if (corredores.length === 1) {
    rota = (await db.query(`SELECT * FROM public.cct_rotas WHERE corredor_codigo = $1 AND ativo`, [corredores[0]])).rows[0];
    if (!rota) p.push(`O corredor ${corredores[0]} ainda não tem a rota do CCT cadastrada (suporte SoftHam).`);
  } else if (nfes.length) p.push('Os processos das NF-e não têm corredor definido.');

  // ── carga / CRT ──
  const temCrt = !vazio(m.cr_numero) || !vazio(m.crt_numero);
  const transportadorEhExportador = soDigitos(m.t_cnpj) && soDigitos(m.t_cnpj) === soDigitos(emit?.cnpj);
  if (!temCrt && !transportadorEhExportador) p.push('O MIC não tem CRT (o transportador não é o exportador, então o CCT exige o conhecimento).');
  const tipoVolume = m.tipo_volume_codigo || cfg.tipo_volume_padrao;
  if (!tipoVolume) p.push('Falta o código do tipo de volume (ex.: 99 = BULTOS) — no MIC ou no padrão da Configuração do CCT.');
  const aOrdem = m.consignado_a_ordem ?? cfg.consignado_a_ordem_padrao;
  if (aOrdem == null) p.push('Falta definir se a carga é consignada à ordem — no CRT ou no padrão da Configuração do CCT.');
  const forma = String(m.frete_forma_pagamento || cfg.frete_forma_pagamento_padrao || '').toUpperCase();
  if (temCrt && !forma) p.push('Falta a forma de pagamento do frete (Prepaid/Collect) — no CRT ou no padrão da Configuração do CCT.');
  if (temCrt && m.frete_usd == null) p.push('Falta o frete em dólar (o CCT só aceita frete em USD).');
  if (!(Number(m.peso_bruto) > 0)) p.push('Falta o peso bruto do MIC.');
  if (!(Number(m.valor) > 0)) p.push('Falta o valor (FOT) do MIC.');
  if (!m.moeda_num) p.push('Falta a moeda do MIC.');
  if (vazio(m.cl_nome)) p.push('O MIC não tem cliente (destinatário).');
  if (!emit?.cnpj) p.push('Falta o CNPJ do emitente em Configurações.');

  if (p.length || !trator || !condutor || !transp || !rota) return base;

  const docsAnexos = [m.registro_exportacao ? `DUE: ${m.registro_exportacao}` : '', m.fatura_comercial ? `FATURA COMERCIAL: ${m.fatura_comercial}` : '']
    .filter(Boolean).join(' ') || 'NF-e EM ANEXO';
  const endDest = [m.cl_endereco, m.cl_numero].filter((x: any) => !vazio(x)).join(', ');
  const carga: CctCarga = {
    consignatario: aOrdem ? { aOrdem: true, pais: m.cl_pais || undefined }
      : { aOrdem: false, pais: m.cl_pais || undefined, nome: String(m.cl_nome).slice(0, 60), endereco: endDest ? endDest.slice(0, 120) : undefined },
    remetente: { cnpj: soDigitos(emit.cnpj) },
    destinatario: { nome: String(m.cl_nome).slice(0, 60), endereco: (endDest || m.cl_cidade || '-').slice(0, 120) },
    codigoAduanaDestino: rota.aduana_destino,
    nomeAduanaDestino: rota.nome_aduana_destino,
    paisOrigem: 'BR',
    valorFOT: m.valor,
    moedaFOT: String(m.moeda_num),
    codigoTipoVolume: tipoVolume,
    qtdVolumes: m.qtd_volumes ? Number(m.qtd_volumes) : undefined,
    pesoBrutoKg: m.peso_bruto,
    descricao: String(m.marca_volumes || m.tipo_volumes || 'CONFORME NF-e EM ANEXO'),
    documentosAnexos: docsAnexos,
    nfes: nfes.map((n: any) => ({ chave: n.chave_acesso })),
  };
  const input: CctManifestacaoInput = {
    identificacao: String(m.numero).toUpperCase(),
    manifestador: { cnpj: soDigitos(m.t_cnpj) },
    paisDestino: String(m.cl_pais || rota.cidade_destino.slice(0, 2)).toUpperCase(),
    cidadeDestino: String(m.cl_cidade || rota.nome_aduana_destino).toUpperCase(),
    transitoAduaneiroInternacional: !!m.transito_aduaneiro,
    docTransporte: { numero: m.numero, dataEmissao: m.data_iso },
    localSaida: { urf: rota.urf_saida, ra: rota.ra_saida },
    observacoes: m.observacoes ? String(m.observacoes).slice(0, 250) : undefined,
    veiculo: {
      chassi: trator.chassi, anoFabricacao: Number(trator.ano), marca: String(trator.marca).slice(0, 20),
      capacidadeTracaoT: trator.capacidade_tracao_t,
      ...(eTruck
        ? { truck: { placa: trator.placa, taraKg: trator.tara_kg, lacres: trator.lacres || undefined } }
        : { cavalo: { placa: trator.placa, taraKg: trator.tara_kg }, reboques: reboques.map((r: any) => ({ placa: r.placa, taraKg: r.tara_kg, lacres: r.lacres || undefined })) }),
      condutor,
      // proprietário: só quando NÃO é o transportador (decidido acima, com pendência se faltar dado)
      ...(proprietario ? { proprietario } : {}),
    },
    transportador: { apoliceSeguro: m.apolice_seguro ? { numero: m.apolice_seguro, vencimento: m.apolice_venc || undefined } : undefined, dados: transp },
    ...(temCrt
      ? { conhecimentos: [{
          numero: String(m.cr_numero || m.crt_numero).toUpperCase(),
          dataEmissao: m.cr_data || m.data_iso,
          frete: { moeda: '220', formaPagamento: forma === 'PREPAID' ? 'prepaid' as const : 'collect' as const, valor: m.frete_usd },
          carga,
        }] }
      : { carga }),
    rota: {
      tempoPercursoHoras: Number(rota.tempo_percurso_h), descricao: rota.descricao,
      cidadePartida: rota.cidade_partida, cidadeSaida: rota.cidade_saida, cidadeEntrada: rota.cidade_entrada,
      aduanaEntrada: rota.aduana_entrada, lugarOperativoEntrada: rota.lugar_operativo_entrada,
      cidadeDestino: rota.cidade_destino, aduanaDestino: rota.aduana_destino, lugarOperativoDestino: rota.lugar_operativo_destino,
    },
  };
  try {
    const xml = buildCctManifestacaoXml([input], { prettyPrint: true });
    return {
      ...base, input, xml,
      resumo: {
        veiculo: [trator.placa, ...reboques.map((r: any) => r.placa)].join(' / '),
        condutor: 'cpf' in condutor ? `CPF ${condutor.cpf}` : `${condutor.nome} (${condutor.tipoDocumento} ${condutor.documento})`,
        crt: temCrt ? String(m.cr_numero || m.crt_numero).toUpperCase() : null,
        nfes: nfes.map((n: any) => n.numero),
        volumes: m.qtd_volumes, peso_bruto: m.peso_bruto, valor_fot: m.valor, frete_usd: m.frete_usd,
        rota: `${rota.cidade_saida} → ${rota.cidade_destino}`,
      },
    };
  } catch (e) {
    if (e instanceof CctXmlError) { p.push(e.message); return base; }
    throw e;
  }
}
