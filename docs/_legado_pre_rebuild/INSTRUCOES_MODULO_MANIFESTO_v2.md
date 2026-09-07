# MÓDULO: MANIFESTO DE EXPORTAÇÃO - ESPECIFICAÇÃO TÉCNICA

## 1. CONTEXTO

O **Manifesto de Exportação** é o **coração do sistema aduaneiro**, representando o pedido de exportação que consolida produtos, documentos fiscais, transporte e posteriormente gera a DU-E (Declaração Única de Exportação) no Siscomex.

**Fluxo macro:**
```
NF-e Entrada → Manifesto → DU-E → NF-e Exportação → CT-e → MDF-e
```

Este documento especifica a implementação da primeira etapa crítica: **criação e gestão do Manifesto de Exportação**.

---

## 2. FLUXO DA ROTINA (7 ETAPAS)

### ⚠️ DIFERENÇAS ESTRUTURAIS IMPORTANTES (vs modelagem inicial)

Esta implementação segue **fielmente a estrutura Firebird legado** (6 anos produção):

**1. Tabela ÚNICA de clientes:**
- `clientes` com campo `tipo` (EXPORTACAO/NACIONAL/FORNECEDOR)
- Não há `clientes_exportacao`, `clientes_locais`, `fornecedores` separados
- Diferenciação por `tipo` + `pais_codigo` (EX = exterior)

**2. Campos calculados SALVOS no manifesto:**
- `subtotal`, `percentual_desconto`, `total_produtos`, `total_nota`
- São **persistidos no banco**, não recalculados em runtime
- Snapshot histórico (valores não mudam se produto for editado depois)

**3. Desnormalização mantida:**
- `cliente_nome`, `cidade_nome` salvos redundantemente
- Performance em consultas + histórico imutável

**4. Rastreabilidade N:N real (DETITENSEXP):**
- `itens_nfe_vinculos` permite 1 item manifesto vir de N NF-e entrada
- Cada vínculo tem `quantidade` específica

**5. NfeEntrada vinculada ao MANIFESTO (não independente):**
- NF-e é sempre vinculada a um manifesto específico
- Campos agregados (peso total, valor total, espécie, marca)

**6. Produtos completos:**
- Sistema não é só exportação: tem custo, margem, venda, estoque
- Campos: `custo_bruto`, `icms`, `ipi`, `margem`, `venda`, etc.

---

### ETAPA 1: CABEÇALHO DO MANIFESTO
**Tela:** Formulário principal do manifesto

**Campos obrigatórios:**
- **Data:** Data de emissão do manifesto (default: hoje)
- **Tipo:** Dropdown fixo = "Exportação"
- **Importador:** Lookup para tabela `clientes_exportacao` (cliente estrangeiro)
- **Transportadora:** Lookup para tabela `transportadoras`
- **Memorando:** Campo numérico auto-incrementado ou informado manualmente
- **Id. Lancto:** Auto-incrementado (ID sequencial do manifesto no sistema)

**Campos calculados (exibidos em tempo real):**
- **Total:** Soma dos valores FOB de todos os itens do manifesto
- **Desconto (%):** Percentual de desconto aplicado
- **Desconto (R$):** Valor absoluto de desconto
- **Outras despesas:** Despesas adicionais
- **TOTAL (campo grande no canto superior direito):** Valor final após descontos/despesas

**Ações disponíveis:**
- Botão **"Importar XML"**: Abre modal para selecionar arquivo XML da NF-e de entrada

---

### ETAPA 2: IMPORTAÇÃO DO XML DA NF-E DE ENTRADA

**Trigger:** Usuário clica no botão "Importar XML"

**Modal exibido:**
```
┌─────────────────────────────────────────┐
│  Nota de entrada referenciada           │
├─────────────────────────────────────────┤
│  Número NFe compra: [______]            │
│  Data: [__/__/____]                     │
│  Quantidade total itens: [________]     │
│  Chave: [________________________________│
│         ________________________________]│
│  Fornecedor: [▼_________________________]│
│                                         │
│         [Salvar]  [Cancelar]            │
└─────────────────────────────────────────┘
```

**Processo de importação:**

1. **Upload do arquivo XML** (via input file ou drag-and-drop)
2. **Parser do XML** (validar estrutura padrão SEFAZ):
   - Extrair chave de acesso (44 dígitos)
   - Extrair número da nota
   - Extrair data de emissão
   - Extrair CNPJ do fornecedor
   - Extrair todos os itens (`<det nItem="N">`)
3. **Validações:**
   - XML deve ser válido segundo XSD da NF-e
   - Chave de acesso **não pode estar duplicada** em `produtos_nfe_entrada`
   - Fornecedor (CNPJ do emitente) deve existir em `fornecedores` ou permitir cadastro rápido
4. **Persistir no banco:**
   - Inserir registro principal em `produtos_nfe_entrada` com:
     - `chave_nfe` (UNIQUE)
     - `numero_nfe`, `serie`, `data_emissao`, `data_entrada`
     - `fornecedor_id`
   - Para **cada item** da NF-e (`<det>`):
     - Verificar se `produto_id` existe (matchear por código interno ou NCM)
     - Se não existir, permitir **cadastro rápido de produto** inline
     - Salvar em `produtos_nfe_entrada`:
       - `produto_id`, `item_nfe`, `cfop`, `quantidade`, `unidade`
       - `valor_unitario`, `valor_total`
       - `saldo_disponivel` = `quantidade` (inicialmente todo saldo disponível)

**Regra crítica:**
- O campo `saldo_disponivel` é decrementado quando o produto é vinculado ao manifesto
- Impede exportar mais do que foi comprado (rastreabilidade fiscal)

---

### ETAPA 3: GRID DE PRODUTOS DO MANIFESTO

**Tela:** Grid editável (AG Grid ou similar) exibindo os produtos

**Colunas:**
| Coluna | Tipo | Editável | Cálculo |
|--------|------|----------|---------|
| ☑️ Checkbox | Bool | Sim | Seleciona se o item vai pro manifesto |
| Código | String | Não | `produtos.codigo_interno` |
| Item | String | Não | `produtos.descricao_pt` (ou `descricao_en` para exportação) |
| Quant | Decimal | **Sim** | Quantidade a exportar (default = quantidade da NF-e) |
| Vl. unitário | Decimal | Não | Valor FOB unitário (convertido pela taxa de câmbio) |
| Total | Decimal | Não | `Quant * Vl. unitário` |
| NFe Entrada | String | Não | Chave da NF-e origem (link clicável) |
| Peso br. | Decimal | Não | Peso bruto total (`produto.peso_bruto_un * Quant`) |
| Peso lq. | Decimal | Não | Peso líquido total (`produto.peso_liquido_un * Quant`) |
| Lote | String | Sim | Número do lote (se aplicável) |

**Comportamento:**
1. **Ao importar XML**, todos os checkboxes vêm **marcados por padrão**
2. **Usuário pode:**
   - Desmarcar itens que não cabem no caminhão
   - Editar quantidade (validar contra `saldo_disponivel` da NF-e)
3. **Totalizadores em tempo real:**
   - Soma de `Total` dos itens marcados → exibido no campo "Produtos" do rodapé
   - Soma de pesos bruto/líquido
4. **Ao salvar o manifesto:**
   - Criar registros em `manifestos_itens` (apenas itens marcados)
   - Criar registros em `manifestos_nfe_vinculos` (rastreabilidade)
   - Atualizar `saldo_disponivel` em `produtos_nfe_entrada`

**Validações:**
- Quantidade exportada ≤ saldo disponível da NF-e
- Não permitir quantidade zero ou negativa
- Pelo menos 1 item deve estar marcado

---

### ETAPA 4: ABA "TRANSPORTADOR"

**Campos:**
- **Veículo de tração:** Dropdown vinculado à transportadora selecionada
  - Lookup em `veiculos WHERE transportadora_id = X AND ativo = true`
  - Exibe: `placa` + `tipo_rodado` (ex: "BWY-8915 - Cavalo Mecânico")
- **Reboque:** Placa do reboque (se houver semi-reboque)
- **Semi-reboque:** Placa adicional (campo extra)

**Regras:**
- Transportadora já foi selecionada no cabeçalho (Etapa 1)
- Veículos disponíveis são apenas da transportadora escolhida
- Se mudar a transportadora no cabeçalho, limpar os campos de veículo

---

### ETAPA 5: ABA "DUE/CRT"

**Campos exibidos (somente leitura nesta fase):**
- **DUE:** Número da DU-E (preenchido posteriormente via integração Siscomex)
- **Chave da DUE:** Chave de acesso de 44 dígitos (gerada pelo Siscomex)
- **Fatura comercial nº:** Número da Commercial Invoice (documento paralelo)
- **MIC Nº / CRT Nº:** Manifesto Internacional de Carga / Conhecimento Rodoviário de Transporte
- **Fatura vinda do CRT:** Data da fatura vinculada ao CRT

**Texto informativo:**
> "O MIC e o CRT são preenchidos automaticamente"

**Comportamento:**
- Nesta etapa, os campos estão **vazios ou desabilitados**
- São preenchidos automaticamente quando:
  - **DUE**: Após envio ao Siscomex (módulo DU-E)
  - **MIC/CRT**: Gerados conforme legislação (pode ser manual ou integrado)

---

### ETAPA 6: ABA "NFe ENTRADA"

**Grid somente leitura** listando as NF-e de entrada vinculadas ao manifesto:

| NFe | Data | Quantidade | Chave | Fornecedor |
|-----|------|------------|-------|------------|
| 876858 | 26/02/2026 | 2.333,400 | 35260205588662000148... | CERÂMICA RAMOS LTDA |

**Funcionalidade:**
- Exibe todas as NF-e vinculadas aos produtos do manifesto
- Link clicável na chave para exibir XML completo
- Botão "Adicionar NF-e" (caso o usuário queira vincular mais de uma nota ao mesmo manifesto)
  - Abre novamente o modal de importação XML
  - Produtos adicionados aparecem no grid da Etapa 3

**Cálculo da quantidade:**
- Soma das quantidades vinculadas de todos os produtos desta NF-e no manifesto

---

### ETAPA 7: ABA "VOLUMES"

**Campos:**
- **Quantidade:** Número de volumes (caixas, paletes, etc.)
- **Espécie:** Tipo de embalagem (ex: "ESQUADRIA(S)", "CAIXAS", "PALETES")
- **Marca:** Marca ou identificação dos volumes (ex: "VITRALFER")
- **Peso líquido (Kg):** Soma dos pesos líquidos dos produtos
- **Peso Bruto (Kg):** Soma dos pesos brutos dos produtos
- **Valor do frete:** Valor do frete internacional
- **Valor da carga:** Valor total FOB da mercadoria

**Comportamento:**
- Pesos líquido/bruto são **calculados automaticamente** com base nos produtos
- Usuário pode editar manualmente se necessário
- Valores de frete e carga impactam o cálculo final (Incoterm)

---

### ETAPA 8: ABA "DADOS ADICIONAIS"

**Campo "Observações" (memo/textarea):**
```
NFe referenciada - 35260205588662000148550010011011513137585592 Numero - 110115 - Data 18/02/2026
VITRALFER METALURGICA LTDA. AV. ENGENHEIRO NEWTON FLAVIO SILVA PINTO, 1121 - SAO PEDRO - / Cep: 15130000 CNPJ: 05588662000148
DUE: CRT: BRG30003894
```

**Estrutura do texto:**
1. **Linha 1:** NF-e referenciada + chave + número + data
2. **Linha 2:** Dados do fornecedor (razão social + endereço + CNPJ)
3. **Linha 3:** Números DUE e CRT (quando disponíveis)

**Geração automática:**
- Ao salvar o manifesto, montar este texto concatenando:
  - Dados de `produtos_nfe_entrada` (chave, número, data)
  - Dados de `fornecedores` (razão social, endereço, CNPJ)
  - Dados de `due_exportacao` (número DUE, RUC)
- Permitir edição manual pelo usuário

**Botão "Atualizar dados":**
- Recarrega o texto concatenando novamente (útil se DUE foi gerado depois)

---

## 3. ESTRUTURA DE DADOS (RELACIONAMENTO)

**IMPORTANTE:** A estrutura segue fielmente o sistema Firebird legado (6 anos produção).

### Tabelas envolvidas:

```
manifestos (1)
  ├─ manifestos_itens (N)
  │    ├─ produto_id → produtos
  │    ├─ nfe_entrada_id → nfes_entrada (NF-e principal do item)
  │    └─ itens_nfe_vinculos (N) → rastreabilidade DETALHADA
  │
  ├─ nfes_entrada (N) - NF-e de compra vinculadas ao manifesto
  │    └─ fornecedor_id → clientes (tipo FORNECEDOR)
  │
  ├─ cliente_id → clientes (tipo EXPORTACAO - importador)
  ├─ vendedor_id → usuarios (operador responsável)
  ├─ transportadora_id → transportadoras
  ├─ veiculo_id → veiculos
  └─ criado_por → usuarios
```

### Conceito CRÍTICO: Rastreabilidade N:N (tabela `itens_nfe_vinculos`)

**Problema:** Um item do manifesto pode vir de MÚLTIPLAS NF-e de entrada diferentes.

**Exemplo real:**
```
Manifesto Item: Exportar 1.000 unidades do Produto X
  ├─ 600 unidades vêm da NF-e 12345 (Fornecedor A)
  ├─ 300 unidades vêm da NF-e 67890 (Fornecedor B)
  └─ 100 unidades vêm da NF-e 11111 (Fornecedor A - lote diferente)
```

**Implementação:**
- Tabela `manifestos_itens` tem `nfe_entrada_id` (NF-e PRINCIPAL do item)
- Tabela `itens_nfe_vinculos` detalha CADA vínculo (N registros):
  - `manifesto_item_id` → qual item do manifesto
  - `nfe_referencia` → chave ou número da NF-e origem
  - `quantidade` → quantas unidades vieram dessa NF-e específica
  - `sequencia_xml` → ordem do item no XML original

### Exemplo de inserção (estrutura Firebird):

**1. Criar o manifesto:**
```typescript
// Gerar próximo número de lançamento
const ultimoLancamento = await prisma.manifesto.findFirst({
  orderBy: { lancamento: 'desc' },
  select: { lancamento: true }
});
const proximoLancamento = (ultimoLancamento?.lancamento || 0) + 1;

const manifesto = await prisma.manifesto.create({
  data: {
    lancamento: proximoLancamento,
    memorando: "18612",
    status: "R", // Rascunho
    data: new Date("2026-02-27"),
    clienteId: "uuid-do-importador", // Cliente tipo EXPORTACAO
    clienteNome: "CENTRO COMERCIAL CIMENTÃO S/A", // Desnormalizado
    vendedorId: "uuid-do-usuario",
    transportadoraId: "uuid-da-transportadora",
    veiculoId: "uuid-do-veiculo",
    subtotal: 0, // Será atualizado após adicionar itens
    percentualDesconto: 0,
    valorDesconto: 0,
    totalProdutos: 0,
    totalNota: 0,
    criadoPor: "uuid-do-usuario"
  }
});
```

**2. Importar NF-e de entrada:**
```typescript
const nfeEntrada = await prisma.nfeEntrada.create({
  data: {
    manifestoId: manifesto.id,
    numero: 110115,
    data: new Date("2026-02-18"),
    chave: "35260205588662000148550010011011513137585592",
    fornecedorId: "uuid-fornecedor", // Cliente tipo FORNECEDOR
    quantComercial: 2333.400,
    quantTributavel: 81000, // Unidade tributária diferente
    especie: "ESQUADRIA(S)",
    marca: "VITRALFER",
    pesoBruto: 613.600,
    pesoLiquido: 613.600,
    valorTotal: 27330.96
  }
});
```

**3. Inserir itens do manifesto:**
```typescript
for (const [index, item] of xmlItens.entries()) {
  const manifestoItem = await prisma.manifestoItem.create({
    data: {
      lancamento: index + 1,
      manifestoId: manifesto.id,
      numeroManifesto: manifesto.lancamento, // Redundante mas mantido
      produtoId: item.produtoId,
      codigoFabrica: "10159015",
      itemNome: "PISO CERAMICO 61X61X8MM CANELA",
      valorUnitario: 11.4480,
      quantidade: 715.5000,
      valorTotal: 8195.04,
      unidadeTributaria: "CX",
      quantidadeTrib: 715.5000,
      precoUnitarioTrib: 11.4480,
      sequenciaXml: item.sequenciaXml, // Ordem no XML original
      nfeEntradaId: nfeEntrada.id, // NF-e principal
      pesoBruto: 0,
      pesoLiquido: 0
    }
  });

  // Rastreabilidade detalhada: este item veio 100% desta NF-e
  await prisma.itemNfeVinculo.create({
    data: {
      manifestoId: manifesto.id,
      manifestoItemId: manifestoItem.id,
      produtoId: item.produtoId,
      quantidade: 715.5000,
      nfeReferencia: nfeEntrada.chave,
      sequenciaXml: item.sequenciaXml
    }
  });
}
```

**4. Recalcular totais do manifesto:**
```typescript
const totais = await prisma.manifestoItem.aggregate({
  where: { manifestoId: manifesto.id },
  _sum: {
    valorTotal: true,
    pesoBruto: true,
    pesoLiquido: true
  }
});

await prisma.manifesto.update({
  where: { id: manifesto.id },
  data: {
    subtotal: totais._sum.valorTotal,
    totalProdutos: totais._sum.valorTotal,
    totalNota: totais._sum.valorTotal // Sem desconto ainda
  }
});
```

**IMPORTANTE:** Se o mesmo item vier de múltiplas NF-e:
```typescript
// Item manifesto: 1000 unidades produto X
const manifestoItem = await prisma.manifestoItem.create({
  data: {
    quantidade: 1000,
    nfeEntradaId: nfeEntradaPrincipal.id, // Uma das NF-e (escolha qualquer)
    // ... outros campos
  }
});

// Rastreabilidade: 600 da NF-e A, 400 da NF-e B
await prisma.itemNfeVinculo.createMany({
  data: [
    {
      manifestoItemId: manifestoItem.id,
      nfeReferencia: nfeA.chave,
      quantidade: 600,
      sequenciaXml: 1
    },
    {
      manifestoItemId: manifestoItem.id,
      nfeReferencia: nfeB.chave,
      quantidade: 400,
      sequenciaXml: 1
    }
  ]
});
```



---

## 4. VALIDAÇÕES E REGRAS DE NEGÓCIO

### Validações obrigatórias:

| Campo/Ação | Regra | Mensagem de Erro |
|------------|-------|------------------|
| Data emissão | Não pode ser futura | "Data de emissão não pode ser maior que hoje" |
| Importador | Obrigatório | "Selecione um importador" |
| Transportadora | Obrigatória | "Selecione uma transportadora" |
| Itens | Pelo menos 1 marcado | "Selecione ao menos um produto para exportar" |
| Quantidade item | > 0 e ≤ saldo NF-e | "Quantidade excede saldo disponível da NF-e" |
| Chave NF-e | Única no sistema | "NF-e já importada anteriormente (chave duplicada)" |
| Veículo | Pertence à transportadora | "Veículo não pertence à transportadora selecionada" |

### Cálculos automáticos:

| Campo | Fórmula |
|-------|---------|
| Valor Total FOB | `Σ (quantidade * valor_unitario_fob)` dos itens marcados |
| Peso Líquido Total | `Σ (quantidade * peso_liquido_un)` |
| Peso Bruto Total | `Σ (quantidade * peso_bruto_un)` |
| Quantidade Estatística | `quantidade_comercial * fator_conversao_estat` |
| Total com desconto | `Total FOB - desconto_valor + outras_despesas` |

---

## 5. ENDPOINTS DA API (BACKEND)

### 5.1. Manifesto CRUD

**POST** `/api/manifestos`
```json
{
  "dataEmissao": "2026-02-27",
  "clienteExportacaoId": "uuid",
  "transportadoraId": "uuid",
  "incotermId": 1,
  "moedaId": 2,
  "taxaCambio": 5.85,
  "portoEmbarqueId": 15,
  "portoDestinoId": 48,
  "viaTransporte": "RODOVIARIA",
  "veiculoId": "uuid",
  "observacoes": "..."
}
```

**Response:** `201 Created` + objeto manifesto com ID

---

**GET** `/api/manifestos/:id`
- Retorna manifesto completo com:
  - `itens[]` (produtos)
  - `nfesEntrada[]` (NF-e vinculadas)
  - `clienteExportacao` (dados do importador)
  - `transportadora` + `veiculo`
  - `due` (se existir)

---

**PUT** `/api/manifestos/:id`
- Atualiza dados do manifesto
- Não permite alterar itens (usar endpoint específico)

---

**DELETE** `/api/manifestos/:id`
- Soft delete (mudar status para CANCELADO)
- Libera `saldo_disponivel` das NF-e vinculadas

---

### 5.2. Importação de XML

**POST** `/api/manifestos/:id/importar-xml`
- Content-Type: `multipart/form-data`
- Body: `{ file: arquivo.xml }`

**Processo:**
1. Fazer upload do XML para storage temporário
2. Parser com biblioteca `xml2js` ou `fast-xml-parser`
3. Validar XSD da NF-e
4. Extrair:
   - Chave de acesso (`<infNFe Id="NFe35260..."`)
   - Número (`<nNF>`)
   - Data emissão (`<dhEmi>`)
   - Emitente CNPJ (`<emit><CNPJ>`)
   - Itens (`<det nItem="1">...<det>`)
5. Verificar se `chave_nfe` já existe
6. Buscar `fornecedor_id` pelo CNPJ
7. Inserir em `produtos_nfe_entrada` (cabeçalho + itens)
8. Retornar lista de produtos para exibir no grid

**Response:**
```json
{
  "nfeEntradaId": "uuid",
  "chave": "35260205588662000148550010011011513137585592",
  "numero": 110115,
  "dataEmissao": "2026-02-18",
  "fornecedor": { "id": "uuid", "razaoSocial": "VITRALFER..." },
  "itens": [
    {
      "produtoNfeEntradaId": "uuid",
      "produtoId": "uuid",
      "codigoInterno": "10159015",
      "descricao": "PISO CERAMICO 61X61X8MM CANELA",
      "quantidade": 715.5,
      "unidade": "CX",
      "valorUnitario": 11.448,
      "valorTotal": 8195.04,
      "saldoDisponivel": 715.5,
      "pesoLiquido": 0,
      "pesoBruto": 0
    },
    // ...
  ]
}
```

---

### 5.3. Gestão de Itens do Manifesto

**POST** `/api/manifestos/:id/itens`
```json
{
  "produtoId": "uuid",
  "produtoNfeEntradaId": "uuid",
  "quantidade": 715.5,
  "ordem": 1
}
```
- Cria item no manifesto
- Cria vínculo com NF-e
- Decrementa saldo disponível

---

**PUT** `/api/manifestos/:id/itens/:itemId`
```json
{
  "quantidade": 600.0
}
```
- Atualiza quantidade
- Ajusta saldo disponível (diferença entre quantidade antiga e nova)

---

**DELETE** `/api/manifestos/:id/itens/:itemId`
- Remove item do manifesto
- Devolve saldo à NF-e de entrada

---

### 5.4. Consultas auxiliares

**GET** `/api/manifestos/:id/nfes-entrada`
- Lista todas as NF-e vinculadas ao manifesto (para Etapa 6)

**GET** `/api/manifestos/:id/observacoes`
- Gera texto automático para o campo memo (Etapa 8)

**GET** `/api/veiculos?transportadoraId=uuid`
- Lista veículos de uma transportadora (para Etapa 4)

---

## 6. COMPONENTES DO FRONTEND (REACT)

### 6.1. Estrutura de pastas

```
src/
├── modules/
│   └── manifestos/
│       ├── components/
│       │   ├── ManifestoForm.tsx          # Formulário principal
│       │   ├── ManifestoHeader.tsx        # Etapa 1 (cabeçalho)
│       │   ├── ManifestoProdutosGrid.tsx  # Etapa 3 (grid de produtos)
│       │   ├── ManifestoTransportador.tsx # Etapa 4 (veículo)
│       │   ├── ManifestoDueCrt.tsx        # Etapa 5 (DUE/CRT)
│       │   ├── ManifestoNfesEntrada.tsx   # Etapa 6 (lista NF-e)
│       │   ├── ManifestoVolumes.tsx       # Etapa 7 (volumes)
│       │   ├── ManifestoDadosAdicionais.tsx # Etapa 8 (observações)
│       │   └── ImportarXmlModal.tsx       # Modal importação
│       ├── hooks/
│       │   ├── useManifesto.ts            # Hook principal
│       │   ├── useImportarXml.ts          # Hook importação
│       │   └── useProdutosManifesto.ts    # Hook gestão produtos
│       ├── services/
│       │   └── manifestoService.ts        # Chamadas à API
│       └── types/
│           └── manifesto.types.ts         # Interfaces TypeScript
```

---

### 6.2. Hook principal: `useManifesto.ts`

```typescript
import { useState, useEffect } from 'react';
import { manifestoService } from '../services/manifestoService';
import { Manifesto, ManifestoItem } from '../types/manifesto.types';

export const useManifesto = (manifestoId?: string) => {
  const [manifesto, setManifesto] = useState<Manifesto | null>(null);
  const [itens, setItens] = useState<ManifestoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Carregar manifesto existente
  useEffect(() => {
    if (manifestoId) {
      loadManifesto(manifestoId);
    }
  }, [manifestoId]);

  const loadManifesto = async (id: string) => {
    setLoading(true);
    try {
      const data = await manifestoService.getById(id);
      setManifesto(data);
      setItens(data.itens || []);
    } catch (err) {
      setError('Erro ao carregar manifesto');
    } finally {
      setLoading(false);
    }
  };

  const salvarManifesto = async (data: Partial<Manifesto>) => {
    setLoading(true);
    try {
      if (manifesto?.id) {
        const updated = await manifestoService.update(manifesto.id, data);
        setManifesto(updated);
      } else {
        const created = await manifestoService.create(data);
        setManifesto(created);
        return created.id; // Retorna ID para navegação
      }
    } catch (err) {
      setError('Erro ao salvar manifesto');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const adicionarItem = async (item: Partial<ManifestoItem>) => {
    if (!manifesto?.id) throw new Error('Manifesto não criado');
    
    setLoading(true);
    try {
      const newItem = await manifestoService.adicionarItem(manifesto.id, item);
      setItens([...itens, newItem]);
      return newItem;
    } catch (err) {
      setError('Erro ao adicionar item');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const removerItem = async (itemId: string) => {
    if (!manifesto?.id) return;
    
    setLoading(true);
    try {
      await manifestoService.removerItem(manifesto.id, itemId);
      setItens(itens.filter(i => i.id !== itemId));
    } catch (err) {
      setError('Erro ao remover item');
    } finally {
      setLoading(false);
    }
  };

  const calcularTotais = () => {
    const totalFob = itens.reduce((sum, item) => sum + item.valorTotalFob, 0);
    const pesoLiquido = itens.reduce((sum, item) => sum + item.pesoLiquidoTotal, 0);
    const pesoBruto = itens.reduce((sum, item) => sum + item.pesoBrutoTotal, 0);
    
    return { totalFob, pesoLiquido, pesoBruto };
  };

  return {
    manifesto,
    itens,
    loading,
    error,
    salvarManifesto,
    adicionarItem,
    removerItem,
    calcularTotais,
    reloadManifesto: () => manifesto?.id && loadManifesto(manifesto.id)
  };
};
```

---

### 6.3. Hook de importação: `useImportarXml.ts`

```typescript
import { useState } from 'react';
import { manifestoService } from '../services/manifestoService';
import { ProdutoNfeEntrada } from '../types/manifesto.types';

export const useImportarXml = (manifestoId: string) => {
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [produtos, setProdutos] = useState<ProdutoNfeEntrada[]>([]);

  const importarXml = async (file: File) => {
    setImporting(true);
    setError(null);
    
    try {
      const formData = new FormData();
      formData.append('file', file);
      
      const result = await manifestoService.importarXml(manifestoId, formData);
      
      setProdutos(result.itens);
      return result;
    } catch (err: any) {
      const errorMsg = err.response?.data?.message || 'Erro ao importar XML';
      setError(errorMsg);
      throw new Error(errorMsg);
    } finally {
      setImporting(false);
    }
  };

  const validarXml = (file: File): boolean => {
    // Validações client-side
    if (!file.name.endsWith('.xml')) {
      setError('Arquivo deve ser .xml');
      return false;
    }
    
    if (file.size > 5 * 1024 * 1024) { // 5MB
      setError('Arquivo muito grande (máx 5MB)');
      return false;
    }
    
    return true;
  };

  return {
    importarXml,
    validarXml,
    importing,
    error,
    produtos
  };
};
```

---

### 6.4. Componente: `ManifestoProdutosGrid.tsx`

```typescript
import React, { useState, useMemo } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { ColDef, RowSelectedEvent } from 'ag-grid-community';
import { ManifestoItem } from '../types/manifesto.types';

interface Props {
  itens: ManifestoItem[];
  onItemChange: (itemId: string, field: string, value: any) => void;
  onSelectionChange: (selectedIds: string[]) => void;
}

export const ManifestoProdutosGrid: React.FC<Props> = ({ 
  itens, 
  onItemChange, 
  onSelectionChange 
}) => {
  const [selectedRows, setSelectedRows] = useState<string[]>([]);

  const columnDefs: ColDef[] = [
    {
      headerName: '',
      checkboxSelection: true,
      headerCheckboxSelection: true,
      width: 50,
      pinned: 'left'
    },
    {
      headerName: 'Código',
      field: 'produto.codigoInterno',
      width: 120,
      pinned: 'left'
    },
    {
      headerName: 'Item',
      field: 'descricaoExportacao',
      width: 300,
      pinned: 'left'
    },
    {
      headerName: 'Quant',
      field: 'quantidadeComercial',
      width: 100,
      editable: true,
      valueParser: (params) => parseFloat(params.newValue),
      onCellValueChanged: (params) => {
        // Validar contra saldo disponível
        const saldo = params.data.produtoNfeEntrada?.saldoDisponivel || 0;
        if (params.newValue > saldo) {
          alert(`Quantidade excede saldo disponível (${saldo})`);
          params.node.setDataValue('quantidadeComercial', params.oldValue);
          return;
        }
        onItemChange(params.data.id, 'quantidadeComercial', params.newValue);
      }
    },
    {
      headerName: 'Vl. unitário',
      field: 'valorUnitarioFob',
      width: 120,
      valueFormatter: (params) => `$ ${params.value.toFixed(4)}`
    },
    {
      headerName: 'Total',
      field: 'valorTotalFob',
      width: 140,
      valueGetter: (params) => {
        return params.data.quantidadeComercial * params.data.valorUnitarioFob;
      },
      valueFormatter: (params) => `$ ${params.value.toFixed(2)}`
    },
    {
      headerName: 'NFe Entrada',
      field: 'produtoNfeEntrada.chaveNfe',
      width: 150,
      cellRenderer: (params: any) => {
        const chave = params.value;
        return chave ? (
          <a 
            href="#" 
            onClick={(e) => {
              e.preventDefault();
              // Abrir modal com XML
              window.open(`/nfe/${chave}`, '_blank');
            }}
          >
            {chave.substring(0, 15)}...
          </a>
        ) : '-';
      }
    },
    {
      headerName: 'Peso br.',
      field: 'pesoBrutoTotal',
      width: 100,
      valueFormatter: (params) => `${params.value.toFixed(3)} kg`
    },
    {
      headerName: 'Peso lq.',
      field: 'pesoLiquidoTotal',
      width: 100,
      valueFormatter: (params) => `${params.value.toFixed(3)} kg`
    },
    {
      headerName: 'Lote',
      field: 'lote',
      width: 120,
      editable: true
    }
  ];

  const defaultColDef: ColDef = {
    sortable: true,
    filter: true,
    resizable: true
  };

  const handleSelectionChanged = (event: any) => {
    const selected = event.api.getSelectedRows();
    const ids = selected.map((row: any) => row.id);
    setSelectedRows(ids);
    onSelectionChange(ids);
  };

  // Totalizadores
  const totais = useMemo(() => {
    const itensSelecionados = itens.filter(i => selectedRows.includes(i.id));
    return {
      totalFob: itensSelecionados.reduce((sum, i) => sum + i.valorTotalFob, 0),
      pesoLiquido: itensSelecionados.reduce((sum, i) => sum + i.pesoLiquidoTotal, 0),
      pesoBruto: itensSelecionados.reduce((sum, i) => sum + i.pesoBrutoTotal, 0)
    };
  }, [itens, selectedRows]);

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 ag-theme-alpine">
        <AgGridReact
          rowData={itens}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          rowSelection="multiple"
          suppressRowClickSelection={true}
          onSelectionChanged={handleSelectionChanged}
          animateRows={true}
        />
      </div>

      {/* Rodapé com totalizadores */}
      <div className="flex gap-4 p-4 bg-gray-100 border-t">
        <div>
          <span className="font-semibold">Produtos:</span>
          <span className="ml-2">{totais.totalFob.toFixed(2)}</span>
        </div>
        <div>
          <span className="font-semibold">Peso Líquido:</span>
          <span className="ml-2">{totais.pesoLiquido.toFixed(3)} kg</span>
        </div>
        <div>
          <span className="font-semibold">Peso Bruto:</span>
          <span className="ml-2">{totais.pesoBruto.toFixed(3)} kg</span>
        </div>
      </div>
    </div>
  );
};
```

---

### 6.5. Componente: `ImportarXmlModal.tsx`

```typescript
import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useImportarXml } from '../hooks/useImportarXml';

interface Props {
  manifestoId: string;
  open: boolean;
  onClose: () => void;
  onSuccess: (produtos: any[]) => void;
}

export const ImportarXmlModal: React.FC<Props> = ({ 
  manifestoId, 
  open, 
  onClose, 
  onSuccess 
}) => {
  const [file, setFile] = useState<File | null>(null);
  const { importarXml, validarXml, importing, error } = useImportarXml(manifestoId);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile && validarXml(selectedFile)) {
      setFile(selectedFile);
    }
  };

  const handleSubmit = async () => {
    if (!file) {
      alert('Selecione um arquivo XML');
      return;
    }

    try {
      const result = await importarXml(file);
      onSuccess(result.itens);
      onClose();
    } catch (err) {
      // Erro já tratado no hook
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Nota de entrada referenciada</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="xml-file">Arquivo XML da NF-e</Label>
            <Input
              id="xml-file"
              type="file"
              accept=".xml"
              onChange={handleFileChange}
              disabled={importing}
            />
          </div>

          {error && (
            <div className="text-sm text-red-600 bg-red-50 p-3 rounded">
              {error}
            </div>
          )}

          {file && (
            <div className="text-sm text-gray-600">
              Arquivo selecionado: <span className="font-semibold">{file.name}</span>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={importing}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={!file || importing}>
            {importing ? 'Importando...' : 'Salvar'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
```

---

## 7. FLUXO COMPLETO DE USO

### Criação de novo manifesto:

1. Usuário acessa `/manifestos/novo`
2. Preenche cabeçalho (Etapa 1): data, importador, transportadora
3. Clica "Importar XML" → abre modal
4. Seleciona arquivo XML da NF-e de entrada
5. Sistema faz parser, valida, persiste em `produtos_nfe_entrada`
6. Grid de produtos (Etapa 3) é preenchido automaticamente
7. Usuário ajusta quantidades ou desmarca itens que não cabem
8. Preenche aba "Transportador" (Etapa 4): veículo, reboque
9. Preenche aba "Volumes" (Etapa 7): espécie, marca, quantidades
10. Sistema calcula automaticamente:
    - Pesos líquido/bruto
    - Valores totais
    - Texto observações (Etapa 8)
11. Usuário clica "Salvar"
12. Sistema cria:
    - Registro em `manifestos`
    - Registros em `manifestos_itens` (apenas itens marcados)
    - Registros em `manifestos_nfe_vinculos`
    - Atualiza `saldo_disponivel` em `produtos_nfe_entrada`
13. Manifesto fica com status `RASCUNHO`

### Próximos passos (fora do escopo desta spec):
- Gerar documentos paralelos (Commercial Invoice, Packing List, etc.)
- Enviar DU-E ao Siscomex
- Emitir NF-e de exportação
- Emitir CT-e e MDF-e

---

## 8. OBSERVAÇÕES FINAIS

### Bibliotecas recomendadas:

**Backend:**
- `xml2js` ou `fast-xml-parser`: Parser de XML da NF-e
- `joi` ou `zod`: Validação de schemas
- `multer`: Upload de arquivos
- `bull` (BullMQ): Fila para processamento assíncrono de XMLs grandes

**Frontend:**
- `ag-grid-react`: Grid editável de alta performance
- `react-hook-form` + `zod`: Formulários com validação
- `tanstack/react-query`: Cache e sincronização de dados
- `shadcn/ui`: Componentes UI (Dialog, Input, Button, etc.)
- `react-dropzone`: Drag-and-drop para upload de XML

### Performance:

- Grid com virtualização (AG Grid) para lidar com manifestos de 1000+ itens
- Debounce em edições de quantidade (evitar excesso de requests)
- Cache local com React Query (evitar recarregar dados desnecessariamente)

### Segurança:

- Validar XSD do XML server-side (não confiar em validação client-side)
- Sanitizar todos os inputs antes de persistir
- Limitar tamanho do arquivo XML (máx 5MB)
- Rate limiting no endpoint de importação

---

## 9. CHECKLIST DE IMPLEMENTAÇÃO

### Backend:
- [ ] Criar endpoints CRUD de manifesto
- [ ] Implementar parser de XML da NF-e
- [ ] Validar XSD contra schema oficial SEFAZ
- [ ] Criar endpoint de importação com upload
- [ ] Implementar gestão de itens (add/update/delete)
- [ ] Criar cálculos automáticos (totais, pesos)
- [ ] Implementar controle de saldo disponível
- [ ] Criar endpoint de geração de observações
- [ ] Testes unitários (cobertura >80%)
- [ ] Testes de integração (importação XML)

### Frontend:
- [ ] Criar formulário multi-step (7 etapas)
- [ ] Implementar grid editável com AG Grid
- [ ] Criar modal de importação XML
- [ ] Implementar upload com drag-and-drop
- [ ] Criar validações client-side
- [ ] Implementar cálculos em tempo real
- [ ] Criar totalizadores no rodapé
- [ ] Implementar navegação entre abas
- [ ] Criar feedback visual (loading, erros)
- [ ] Testes E2E com Playwright

---

**Versão:** 1.0  
**Data:** 2026-03-01  
**Autor:** Especificação gerada para desenvolvimento do módulo crítico de Manifesto de Exportação
