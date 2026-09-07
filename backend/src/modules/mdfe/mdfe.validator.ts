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
import type { MdfeInput } from './mdfe-payload';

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
  const { cab, emitente, veiculo, condutores, documentos } = input;
  const exige = (v: unknown, campo: string, rotulo: string) => {
    if (v === null || v === undefined || String(v).trim() === '') e.push({ campo, mensagem: `${rotulo} é obrigatório.` });
  };

  // ── Emitente ──────────────────────────────────────────────────────────────
  exige(emitente.razao_social, 'emitente.razao_social', 'Razão social do emitente');
  if (String(emitente.cnpj || '').replace(/\D/g, '').length !== 14) {
    e.push({ campo: 'emitente.cnpj', mensagem: 'CNPJ do emitente inválido — confira em Configurações → Dados gerais.' });
  }
  exige(emitente.uf, 'emitente.uf', 'UF do emitente');
  // Rejeição 407: sem o IBGE do município o payload sai com 9999999 e a SEFAZ recusa por
  // incoerência com a UF. Melhor barrar aqui, com a instrução de onde resolver.
  if (!emitente.cidade_ibge) {
    e.push({ campo: 'emitente.cidade_ibge', mensagem: 'Município do emitente sem código IBGE. Selecione a cidade em Configurações → Dados gerais (rejeição 407 da SEFAZ).' });
  }

  // ── Percurso ──────────────────────────────────────────────────────────────
  exige(cab.uf_inicio, 'uf_inicio', 'UF de início do percurso');
  exige(cab.uf_fim, 'uf_fim', 'UF de fim do percurso');
  if (!cab.municipio_carga_ibge) {
    e.push({ campo: 'municipio_carga_id', mensagem: 'Informe o município de carregamento (o XML exige o código IBGE).' });
  }

  // ── Veículo e condutores ──────────────────────────────────────────────────
  exige(veiculo?.placa, 'veiculo_id', 'Veículo de tração');

  // Veículo de TERCEIRO precisa do grupo `prop` completo (rejeição 745). A frota da casa é quase
  // toda de terceiros, então esta é a checagem mais acionada do módulo — e a que evita descobrir
  // o problema pela mensagem crua da SEFAZ.
  const docProp = String(veiculo?.proprietario_doc || '').replace(/\D/g, '');
  const cnpjEmit = String(emitente.cnpj || '').replace(/\D/g, '');
  if (docProp && docProp !== cnpjEmit) {
    if (docProp.length !== 11 && docProp.length !== 14) {
      // Caso real: a placa FAF-203 tem proprietário paraguaio com documento de 9 dígitos (RUC).
      // O grupo `prop` do MDF-e só aceita CPF ou CNPJ — não há campo para documento estrangeiro.
      e.push({ campo: 'veiculo_id', mensagem: `Proprietário do veículo (${veiculo?.proprietario_nome || '—'}) tem documento de ${docProp.length} dígitos. O MDF-e aceita apenas CPF (11) ou CNPJ (14) no grupo do proprietário — veículo com dono estrangeiro não pode ser manifestado no trecho brasileiro.` });
    }
    if (!String(veiculo?.proprietario_rntrc || '').replace(/\D/g, '')) {
      e.push({ campo: 'veiculo_id', mensagem: `Veículo de terceiro exige o RNTRC do proprietário (${veiculo?.proprietario_nome || '—'}). Preencha em Cadastros → Veículos.` });
    }
  } else if (!docProp) {
    e.push({ campo: 'veiculo_id', mensagem: 'Veículo sem proprietário cadastrado. Se for da própria empresa, informe o CNPJ dela; se for de terceiro, o CPF/CNPJ do dono (rejeições 740/745).' });
  }
  if (!condutores?.length) {
    e.push({ campo: 'condutores', mensagem: 'Adicione ao menos um condutor.' });
  } else {
    condutores.forEach((c, i) => {
      if (!String(c.nome || '').trim()) e.push({ campo: `condutores[${i}].nome`, mensagem: `Condutor ${i + 1}: nome obrigatório.` });
      // O MDF-e exige CPF do condutor — motorista estrangeiro com Cédula de Identidad não
      // atende. É o mesmo dado que no MIC vai no campo RG, e ali é aceito; aqui não é.
      // E a checagem é do DÍGITO, não do tamanho: a ACBr valida o DV e recusa antes da SEFAZ.
      if (!cpfValido(c.cpf)) {
        const bruto = String(c.cpf || '').replace(/\D/g, '');
        e.push({
          campo: `condutores[${i}].cpf`,
          mensagem: bruto.length === 11
            ? `Condutor ${i + 1} (${c.nome}): CPF ${c.cpf} é inválido (dígito verificador não confere). Corrija em Cadastros → Motoristas.`
            : `Condutor ${i + 1} (${c.nome}): o MDF-e exige CPF válido de 11 dígitos. Motorista estrangeiro sem CPF não pode conduzir o trecho brasileiro manifestado.`,
        });
      }
    });
  }

  // ── Carga ─────────────────────────────────────────────────────────────────
  exige(cab.produto_predominante, 'produto_predominante', 'Produto predominante');
  if (!(Number(cab.valor_carga) > 0)) e.push({ campo: 'valor_carga', mensagem: 'Valor total da carga deve ser maior que zero.' });
  if (!(Number(cab.peso_carga) > 0)) e.push({ campo: 'peso_carga', mensagem: 'Peso da carga deve ser maior que zero.' });

  // ── Documentos manifestados ───────────────────────────────────────────────
  if (!documentos?.length) {
    e.push({ campo: 'documentos', mensagem: 'Vincule ao menos um documento ao manifesto.' });
  } else {
    documentos.forEach((d, i) => {
      const ch = String(d.chave || '').replace(/\D/g, '');
      if (ch.length !== 44) {
        e.push({ campo: `documentos[${i}].chave`, mensagem: `Documento ${i + 1}: chave deve ter 44 dígitos (tem ${ch.length}).` });
      } else if (!chaveValida(ch)) {
        // Segunda vez que o DV nos pega: primeiro o CPF do condutor, agora a chave. A SEFAZ
        // devolveu 604 — "Chave de acesso do NF-e informado inválida [Motivo: DV inválido]".
        // Tudo que tem dígito verificador é conferível ANTES de transmitir; deixar para a SEFAZ
        // conferir é gastar crédito e número para descobrir o óbvio.
        e.push({ campo: `documentos[${i}].chave`, mensagem: `Documento ${i + 1}: a chave ${ch.slice(0, 8)}…${ch.slice(-6)} tem dígito verificador inválido (rejeição 604 da SEFAZ).` });
      }
    });
  }

  // ── tpEmit: as duas travas que dependem da natureza da operação ───────────
  if (cab.tipo_emitente === 1) {
    if (!String(cab.rntrc || '').replace(/\D/g, '')) {
      e.push({ campo: 'rntrc', mensagem: 'Emitente "Prestador de serviço de transporte" exige RNTRC (registro ANTT). Se a carga é da própria empresa, troque para "Carga própria" — rejeição 578 da SEFAZ.' });
    }
    if (documentos?.some((d) => d.tipo === 'NFE')) {
      e.push({ campo: 'documentos', mensagem: 'Emitente "Prestador de serviço" manifesta CT-e, não NF-e. Para manifestar NF-e diretamente, use "Carga própria".' });
    }
  } else if (documentos?.some((d) => d.tipo === 'CTE')) {
    e.push({ campo: 'documentos', mensagem: 'Em "Carga própria" o manifesto leva NF-es. CT-e vinculado exige emitente "Prestador de serviço".' });
  }

  return e;
}
