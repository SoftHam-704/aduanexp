# GUIA DE MIGRAÇÃO: FIREBIRD → POSTGRESQL

## 1. ESTRATÉGIA GERAL

**Abordagem:** Migração ETL incremental por tabela com validação

**Ferramentas:**
- `node-firebird` - Driver Node.js para Firebird
- `@prisma/client` - ORM para PostgreSQL
- Script TypeScript customizado (ETL)
- Validação SQL comparativa

**Timeline estimada:** 2-3 semanas

---

## 2. MAPEAMENTO DE TIPOS

### Firebird → PostgreSQL

| Firebird | PostgreSQL (Prisma) | Observação |
|----------|---------------------|------------|
| `INTEGER` | `Int` / `@default(autoincrement())` | IDs sequenciais |
| `VARCHAR(N)` | `String @db.VarChar(N)` | Textos |
| `CHAR(N)` | `String @db.Char(N)` | Fixos (CNPJ, UF) |
| `NUMERIC(M,N)` / `DECIMAL(M,N)` | `Decimal @db.Decimal(M,N)` | Valores monetários |
| `DOUBLE PRECISION` | `Float @db.DoublePrecision` | Percentuais |
| `DATE` | `DateTime @db.Date` | Apenas data |
| `TIMESTAMP` | `DateTime` | Data + hora |
| `BLOB SUB_TYPE TEXT` | `String @db.Text` | Textos grandes (OBS) |
| `BOOLEAN` (0/1) | `Boolean` | Converter 0→false, 1→true |

---

## 3. ORDEM DE MIGRAÇÃO (DEPENDÊNCIAS)

### FASE 1: Tabelas Base (Schema Public)
```
1. paises
2. cidades (depende: paises)
3. ncm
4. tenants (criar manualmente para cada empresa)
```

### FASE 2: Cadastros (Schema Tenant)
```
5. usuarios (criar admin inicial)
6. clientes (TODOS os tipos: exportação + nacional + fornecedor)
7. transportadoras
8. veiculos (depende: transportadoras)
9. produtos (depende: ncm, opcionalmente clientes como fornecedor)
```

### FASE 3: Transacionais (Schema Tenant)
```
10. manifestos (depende: clientes, usuarios, transportadoras, veiculos)
11. nfes_entrada (depende: manifestos, clientes)
12. manifestos_itens (depende: manifestos, produtos, nfes_entrada)
13. itens_nfe_vinculos (depende: manifestos_itens)
```

---

## 4. SCRIPTS ETL POR TABELA

### 4.1. PAISES (Schema Public)

```typescript
import Firebird from 'node-firebird';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Conexão Firebird
const fbOptions = {
  host: 'localhost',
  port: 3050,
  database: 'C:\\Sistemas\\MastersExport\\DADOS.FDB',
  user: 'SYSDBA',
  password: 'masterkey'
};

async function migrarPaises() {
  return new Promise((resolve, reject) => {
    Firebird.attach(fbOptions, async (err, db) => {
      if (err) return reject(err);

      db.query(`
        SELECT 
          CID_PAIS as codigo,
          CID_NOMEPAIS as nome
        FROM CIDADES
        WHERE CID_PAIS IS NOT NULL
        GROUP BY CID_PAIS, CID_NOMEPAIS
      `, async (err, result) => {
        if (err) return reject(err);

        for (const row of result) {
          await prisma.pais.upsert({
            where: { codigo: row.CODIGO },
            update: {},
            create: {
              codigo: row.CODIGO,
              nome: row.NOME,
              codigoBacen: null, // Preencher manualmente depois
              codigoIso: null,
              ativo: true
            }
          });
        }

        db.detach();
        resolve(result.length);
      });
    });
  });
}
```

---

### 4.2. CIDADES (Schema Public)

```typescript
async function migrarCidades() {
  return new Promise((resolve, reject) => {
    Firebird.attach(fbOptions, async (err, db) => {
      if (err) return reject(err);

      db.query(`
        SELECT 
          CID_CODMUN as codigo_ibge,
          CID_NOME as nome,
          CID_ESTA as uf,
          CID_CODUF as codigo_uf,
          CID_PAIS as pais_codigo
        FROM CIDADES
        WHERE CID_CODMUN IS NOT NULL
        ORDER BY CID_CODMUN
      `, async (err, result) => {
        if (err) return reject(err);

        for (const row of result) {
          // Buscar pais_id no PostgreSQL
          const pais = await prisma.pais.findUnique({
            where: { codigo: row.PAIS_CODIGO }
          });

          if (!pais) {
            console.warn(`País não encontrado: ${row.PAIS_CODIGO}`);
            continue;
          }

          await prisma.cidade.upsert({
            where: { codigoIbge: row.CODIGO_IBGE },
            update: {},
            create: {
              codigoIbge: row.CODIGO_IBGE.padStart(7, '0'), // Garantir 7 dígitos
              nome: row.NOME,
              uf: row.UF,
              codigoUf: row.CODIGO_UF,
              paisId: pais.id,
              ativo: true
            }
          });
        }

        db.detach();
        resolve(result.length);
      });
    });
  });
}
```

---

### 4.3. CLIENTES (Schema Tenant - TABELA ÚNICA)

**CRÍTICO:** Unificar 3 tipos de clientes em uma tabela.

```typescript
async function migrarClientes() {
  return new Promise((resolve, reject) => {
    Firebird.attach(fbOptions, async (err, db) => {
      if (err) return reject(err);

      db.query(`
        SELECT 
          CLI_ID,
          CLI_TIPOCONTRIBUINTE,
          CLI_STATUS,
          CLI_CNPJCPF,
          CLI_NOME,
          CLI_FANTASIA,
          CLI_ENDERECO,
          CLI_ENDENUM,
          CLI_BAIRRO,
          CLI_IDCIDADE,
          CLI_CIDADE,
          CLI_CEP,
          CLI_UF,
          CLI_TELEFONE,
          CLI_CELULAR,
          CLI_EMAIL,
          CLI_INSCRICAO,
          CLI_DATACAD,
          CLI_CODCIDADE,
          CLI_PAIS,
          CLI_NOMEPAIS,
          CLI_OBS
        FROM CLIENTES
        ORDER BY CLI_ID
      `, async (err, result) => {
        if (err) return reject(err);

        for (const row of result) {
          // Determinar tipo do cliente
          let tipo: 'EXPORTACAO' | 'NACIONAL' | 'FORNECEDOR';
          
          if (row.CLI_PAIS && row.CLI_PAIS !== 'BR' && row.CLI_PAIS !== '1058') {
            tipo = 'EXPORTACAO'; // Cliente estrangeiro
          } else if (row.CLI_TIPOCONTRIBUINTE === 1) {
            tipo = 'NACIONAL'; // Cliente nacional contribuinte ICMS
          } else {
            // Verificar se é fornecedor (tem NF-e entrada)
            const ehFornecedor = await verificarSeEhFornecedor(db, row.CLI_ID);
            tipo = ehFornecedor ? 'FORNECEDOR' : 'NACIONAL';
          }

          // Buscar cidade no PostgreSQL
          let cidadeId = null;
          if (row.CLI_CODCIDADE) {
            const codigoIbge = row.CLI_CODCIDADE.toString().padStart(7, '0');
            const cidade = await prisma.cidade.findUnique({
              where: { codigoIbge }
            });
            cidadeId = cidade?.id;
          }

          await prisma.cliente.create({
            data: {
              id: `cli-${row.CLI_ID}`, // Manter ID original como referência
              tipo,
              tipoContribuinte: row.CLI_TIPOCONTRIBUINTE,
              status: row.CLI_STATUS || 'A',
              cnpjCpf: row.CLI_CNPJCPF,
              nome: row.CLI_NOME,
              fantasia: row.CLI_FANTASIA,
              endereco: row.CLI_ENDERECO,
              enderecoNumero: row.CLI_ENDENUM,
              bairro: row.CLI_BAIRRO,
              cidadeId,
              cidadeNome: row.CLI_CIDADE, // Desnormalizado
              cep: row.CLI_CEP,
              uf: row.CLI_UF,
              telefone: row.CLI_TELEFONE,
              celular: row.CLI_CELULAR,
              email: row.CLI_EMAIL,
              inscricaoEstadual: row.CLI_INSCRICAO,
              dataCadastro: row.CLI_DATACAD,
              codigoCidade: row.CLI_CODCIDADE,
              paisCodigo: row.CLI_PAIS,
              paisNome: row.CLI_NOMEPAIS,
              observacoes: row.CLI_OBS,
              ativo: row.CLI_STATUS === 'A',
              criadoEm: row.CLI_DATACAD || new Date()
            }
          });
        }

        db.detach();
        resolve(result.length);
      });
    });
  });
}

// Helper: verificar se cliente é fornecedor
function verificarSeEhFornecedor(db: any, clienteId: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    db.query(`
      SELECT COUNT(*) as total
      FROM NFEFORNEC
      WHERE NFE_FORNEC = ?
    `, [clienteId], (err, result) => {
      if (err) return reject(err);
      resolve(result[0].TOTAL > 0);
    });
  });
}
```

---

### 4.4. PRODUTOS (Schema Tenant)

```typescript
async function migrarProdutos() {
  return new Promise((resolve, reject) => {
    Firebird.attach(fbOptions, async (err, db) => {
      if (err) return reject(err);

      db.query(`
        SELECT 
          ITE_CODIGO,
          ITE_CODFABRICA,
          ITE_CODBARRAS,
          ITE_NOME,
          ITE_GRUPO,
          ITE_MARCA,
          ITE_FORNEC,
          ITE_UNIDCOM,
          ITE_ESTOQUE,
          ITE_MINIMO,
          ITE_UNITRIB,
          ITE_LOCAL,
          ITE_CUSTOBRUTO,
          ITE_ICMS,
          ITE_IPI,
          ITE_FRETE,
          ITE_CUSOPER,
          ITE_OUTROSCUSTOS,
          ITE_CUSTOFINAL,
          ITE_MARGEM,
          ITE_VENDA,
          ITE_VENDA2,
          ITE_NCM,
          ITE_MVA,
          ITE_CEST,
          ITE_IMAGEM,
          ITE_TIPOPESO,
          ITE_NUMLOTE,
          ITE_VALIDADELOTE,
          ITE_PESOPALLET,
          ITE_PESOBRU,
          ITE_PESOLIQ
        FROM PRODUTOS
        WHERE ATIVO = 1
        ORDER BY ITE_CODIGO
      `, async (err, result) => {
        if (err) return reject(err);

        for (const row of result) {
          // Buscar NCM
          let ncmId = null;
          if (row.ITE_NCM) {
            const ncm = await prisma.ncm.findUnique({
              where: { codigo: row.ITE_NCM.replace(/[^0-9]/g, '').padStart(8, '0') }
            });
            ncmId = ncm?.id;
          }

          await prisma.produto.create({
            data: {
              id: row.ITE_CODIGO,
              codigoInterno: row.ITE_CODIGO.toString(),
              codigoFabrica: row.ITE_CODFABRICA,
              codigoBarras: row.ITE_CODBARRAS,
              nome: row.ITE_NOME,
              grupo: row.ITE_GRUPO,
              marca: row.ITE_MARCA,
              fornecedorId: row.ITE_FORNEC,
              unidadeComercial: row.ITE_UNIDCOM,
              estoque: row.ITE_ESTOQUE,
              minimo: row.ITE_MINIMO,
              unidadeTributaria: row.ITE_UNITRIB,
              local: row.ITE_LOCAL,
              custoBruto: row.ITE_CUSTOBRUTO,
              icms: row.ITE_ICMS,
              ipi: row.ITE_IPI,
              frete: row.ITE_FRETE,
              custoOperacional: row.ITE_CUSOPER,
              outrosCustos: row.ITE_OUTROSCUSTOS,
              custoFinal: row.ITE_CUSTOFINAL,
              margem: row.ITE_MARGEM,
              venda: row.ITE_VENDA,
              venda2: row.ITE_VENDA2,
              ncmCodigo: row.ITE_NCM,
              ncmId,
              mva: row.ITE_MVA,
              cest: row.ITE_CEST,
              imagem: row.ITE_IMAGEM,
              tipoPeso: row.ITE_TIPOPESO,
              numeroLote: row.ITE_NUMLOTE,
              validadeLote: row.ITE_VALIDADELOTE,
              pesoPallet: row.ITE_PESOPALLET,
              pesoBruto: row.ITE_PESOBRU,
              pesoLiquido: row.ITE_PESOLIQ,
              ativo: true,
              criadoEm: new Date()
            }
          });
        }

        db.detach();
        resolve(result.length);
      });
    });
  });
}
```

---

### 4.5. MANIFESTOS (Schema Tenant)

```typescript
async function migrarManifestos() {
  return new Promise((resolve, reject) => {
    Firebird.attach(fbOptions, async (err, db) => {
      if (err) return reject(err);

      db.query(`
        SELECT 
          MAN_LANCAMENTO,
          MAN_MEMORANDO,
          MAN_STATUS,
          MAN_DATA,
          MAN_CLIFOR,
          MAN_VENDEDOR,
          MAN_VEICULO,
          MAN_TRANSP,
          MAN_CLINOME,
          MAN_SUBTOTAL,
          MAN_PERDESC,
          MAN_DESCONTO,
          MAN_TOTPROD,
          MAN_TOTNOTA,
          MAN_NUMNOTA,
          MAN_RE,
          MAN_DDE,
          MAN_CRT,
          MAN_MIC,
          MAN_MICCHECK,
          MAN_OBS,
          MAN_CHAVEDUE,
          MAN_NUMFATAGR,
          MAN_PATHXMLENTRADA,
          MAN_CHAVEXMLENTRADA,
          MAN_PROTOCOLOENTRADA,
          MAN_NUMNOTAENTRADA
        FROM MANIFESTOS
        ORDER BY MAN_LANCAMENTO
      `, async (err, result) => {
        if (err) return reject(err);

        for (const row of result) {
          // Buscar cliente UUID
          const cliente = await prisma.cliente.findFirst({
            where: { id: `cli-${row.MAN_CLIFOR}` }
          });

          if (!cliente) {
            console.warn(`Cliente não encontrado: ${row.MAN_CLIFOR}`);
            continue;
          }

          // Buscar vendedor UUID (se existir)
          const vendedor = await prisma.usuario.findFirst({
            where: { id: `user-${row.MAN_VENDEDOR}` } // Ajustar conforme migração usuarios
          });

          // Buscar transportadora UUID
          const transportadora = row.MAN_TRANSP ? 
            await prisma.transportadora.findFirst({
              where: { id: `tra-${row.MAN_TRANSP}` }
            }) : null;

          // Buscar veículo UUID
          const veiculo = row.MAN_VEICULO ? 
            await prisma.veiculo.findFirst({
              where: { id: `vei-${row.MAN_VEICULO}` }
            }) : null;

          await prisma.manifesto.create({
            data: {
              id: `man-${row.MAN_LANCAMENTO}`, // UUID customizado
              lancamento: row.MAN_LANCAMENTO,
              memorando: row.MAN_MEMORANDO,
              status: row.MAN_STATUS || 'R',
              data: row.MAN_DATA,
              clienteId: cliente.id,
              clienteNome: row.MAN_CLINOME,
              vendedorId: vendedor?.id,
              transportadoraId: transportadora?.id,
              veiculoId: veiculo?.id,
              subtotal: row.MAN_SUBTOTAL,
              percentualDesconto: row.MAN_PERDESC,
              valorDesconto: row.MAN_DESCONTO,
              totalProdutos: row.MAN_TOTPROD,
              totalNota: row.MAN_TOTNOTA,
              numeroNota: row.MAN_NUMNOTA,
              registroExportacao: row.MAN_RE,
              declaracaoDespacho: row.MAN_DDE,
              crt: row.MAN_CRT,
              mic: row.MAN_MIC,
              micCheck: row.MAN_MICCHECK,
              observacoes: row.MAN_OBS,
              chaveDue: row.MAN_CHAVEDUE,
              numeroFaturaAgrupada: row.MAN_NUMFATAGR,
              pathXmlEntrada: row.MAN_PATHXMLENTRADA,
              chaveXmlEntrada: row.MAN_CHAVEXMLENTRADA,
              protocoloEntrada: row.MAN_PROTOCOLOENTRADA,
              numeroNotaEntrada: row.MAN_NUMNOTAENTRADA,
              criadoEm: row.MAN_DATA || new Date(),
              criadoPor: vendedor?.id || 'admin-inicial' // Ajustar
            }
          });
        }

        db.detach();
        resolve(result.length);
      });
    });
  });
}
```

---

## 5. VALIDAÇÃO PÓS-MIGRAÇÃO

### Script de validação comparativa:

```typescript
async function validarMigracao() {
  const validacoes = [];

  // 1. Contar registros
  const countFb = await queryFirebird('SELECT COUNT(*) as total FROM MANIFESTOS');
  const countPg = await prisma.manifesto.count();
  validacoes.push({
    tabela: 'MANIFESTOS',
    firebird: countFb[0].TOTAL,
    postgres: countPg,
    ok: countFb[0].TOTAL === countPg
  });

  // 2. Validar totais financeiros
  const totalFb = await queryFirebird('SELECT SUM(MAN_TOTNOTA) as total FROM MANIFESTOS');
  const totalPg = await prisma.manifesto.aggregate({
    _sum: { totalNota: true }
  });
  const diff = Math.abs((totalFb[0].TOTAL || 0) - (totalPg._sum.totalNota?.toNumber() || 0));
  validacoes.push({
    tabela: 'MANIFESTOS - Totais',
    firebird: totalFb[0].TOTAL,
    postgres: totalPg._sum.totalNota,
    diferenca: diff,
    ok: diff < 0.01 // Tolerância de 1 centavo
  });

  // 3. Validar integridade referencial
  const manifestosSemCliente = await prisma.manifesto.count({
    where: { cliente: null }
  });
  validacoes.push({
    tabela: 'MANIFESTOS - Integridade FK cliente',
    manifestosSemCliente,
    ok: manifestosSemCliente === 0
  });

  console.table(validacoes);
  
  const falhas = validacoes.filter(v => !v.ok);
  if (falhas.length > 0) {
    console.error(`\n❌ ${falhas.length} validações falharam!`);
    process.exit(1);
  } else {
    console.log('\n✅ Todas as validações passaram!');
  }
}
```

---

## 6. SCRIPT EXECUTOR PRINCIPAL

```typescript
// migrate.ts
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🚀 Iniciando migração Firebird → PostgreSQL\n');

  const etapas = [
    { nome: 'Países', fn: migrarPaises },
    { nome: 'Cidades', fn: migrarCidades },
    { nome: 'NCM', fn: migrarNcm },
    { nome: 'Usuários', fn: migrarUsuarios },
    { nome: 'Clientes', fn: migrarClientes },
    { nome: 'Transportadoras', fn: migrarTransportadoras },
    { nome: 'Veículos', fn: migrarVeiculos },
    { nome: 'Produtos', fn: migrarProdutos },
    { nome: 'Manifestos', fn: migrarManifestos },
    { nome: 'NF-e Entrada', fn: migrarNfesEntrada },
    { nome: 'Itens Manifesto', fn: migrarManifestosItens },
    { nome: 'Vínculos NF-e', fn: migrarItensNfeVinculos }
  ];

  for (const [index, etapa] of etapas.entries()) {
    console.log(`\n[${index + 1}/${etapas.length}] Migrando ${etapa.nome}...`);
    
    const inicio = Date.now();
    const total = await etapa.fn();
    const duracao = ((Date.now() - inicio) / 1000).toFixed(2);
    
    console.log(`✅ ${total} registros em ${duracao}s`);
  }

  console.log('\n🎉 Migração concluída!\n');
  console.log('Executando validações...\n');
  
  await validarMigracao();
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
```

---

## 7. CHECKLIST PRÉ-MIGRAÇÃO

- [ ] Backup completo do Firebird (.FBK + .FDB)
- [ ] PostgreSQL instalado e configurado
- [ ] Schema `public` criado com tabelas base
- [ ] Schema `tenant` criado (ou usar script de criação automática)
- [ ] Prisma Client gerado (`npx prisma generate`)
- [ ] Conexão Firebird testada
- [ ] Conexão PostgreSQL testada
- [ ] Ambiente de testes isolado (não produção)

## 8. CHECKLIST PÓS-MIGRAÇÃO

- [ ] Validação de contagens executada
- [ ] Validação de totais financeiros executada
- [ ] Integridade referencial validada (FK's)
- [ ] Teste de leitura: consultar 10 manifestos aleatórios
- [ ] Teste de escrita: criar 1 manifesto novo no PostgreSQL
- [ ] Performance: comparar tempo de queries complexas
- [ ] Backup do PostgreSQL migrado

---

**Versão:** 1.0  
**Data:** 2026-03-01  
**Estimativa:** 2-3 semanas para migração completa com validação
