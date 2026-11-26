# 2. Cadastros

Os cadastros são a base do sistema — clientes, fornecedores, produtos e o transporte que você usa nos processos. Ficam todos no grupo **Cadastros** do menu lateral (à esquerda; passe o mouse no trilho de ícones para abrir, ou use a busca **Buscar módulo…**).

> 💡 Todas as telas de cadastro funcionam igual: **lista** com busca/ordenação + botão **Novo** + ícones de **editar** ✏️ e **excluir** 🗑️ em cada linha.

## Como cadastrar (regra geral)
1. Entre na tela pelo menu lateral **Cadastros › (o que você quer)**.
2. Clique em **Novo**.
3. Preencha os campos (os obrigatórios são marcados).
4. Clique em **Salvar**.
Para alterar, clique no ✏️ da linha; para remover, no 🗑️.

## Fornecedores (a indústria brasileira)
É o **fabricante** que vende a mercadoria com fim específico de exportação para a exportadora.
- Campos: razão social, **CNPJ**, endereço, contato e **Marca padrão dos produtos**.
💡 A **Marca padrão dos produtos** é a marca que sai na **Fatura Agregada** quando a nota de entrada não traz marca no item (ex.: o nome comercial da indústria). Alterar o campo vale também para as faturas já existentes; uma marca digitada no item da nota (em **NF-e Compra**) continua mandando.

## Clientes de Exportação (o importador)
É o **comprador no exterior** (ex.: Paraguai) — o destinatário das suas exportações.
- Campos: razão social, **documento (RUC)**, endereço, **país**, cidade/UF.
⚠️ **Atenção:** o documento do importador é o **RUC** (não CNPJ) — é ele que sai nos documentos (Fatura, CRT, Pack List).

## Clientes Locais
Compradores no **mercado interno** — usados quando parte da mercadoria não é exportada e vira venda local.

## Produtos
Catálogo dos itens que você exporta.
- Campos: nome/descrição, **código de barras (EAN)**, **NCM**, marca, unidade, pesos.
💡 O **código de barras** e o **NCM** aparecem no Pack List.

⚠️ A **marca do cadastro de Produtos não alimenta a Fatura.** A marca da fatura vem do **item da nota de entrada**; se o item não tiver, do campo **Marca padrão dos produtos** do **Fornecedor**; se também não houver, usa-se a razão social do emitente da nota (sem a forma societária, como LTDA).

## Transportadoras, Motoristas e Veículos
Os cadastros do transporte rodoviário, usados no MIC e no CRT.
- **Transportadora:** razão, CNPJ, Inscrição Estadual, endereço, e-mail.
- **Motorista:** nome e documento (o MIC tem motorista titular e, se houver, o de retorno/en lastre).
- **Veículo:** cavalo, reboque, semi — e o proprietário (se o veículo não tiver CNPJ próprio, o MIC usa o da transportadora).

## Usuários
Quem acessa o sistema.
- Crie o usuário informando **Nome**, **Sobrenome**, **Nível de Permissão** (Operador, Gerência ou Master) e **Senha** (digitada duas vezes). O campo **Login (usuário)** é **opcional**.
- O acesso ao sistema é por **CNPJ da empresa + Nome + Sobrenome + Senha** — não por login.
- Para resetar a senha de alguém, edite o usuário.


## Documento não se repete

O sistema **não deixa cadastrar dois registros com o mesmo documento**:

| Cadastro | Campo que não repete |
|---|---|
| Clientes (importadores) | documento (CNPJ/RUC) |
| Fornecedores | CNPJ |
| Transportadoras | CNPJ |
| Veículos | placa |
| Motoristas | CPF |
| Usuários | login (quando preenchido) — *"Já existe um usuário com este login."* |

Se tentar, aparece uma mensagem clara — *"Já existe um fornecedor cadastrado com este CNPJ"* — e nada
é perdido.

⚠️ **Por que isso importa mais aqui do que noutro sistema:** uma mesma indústria costuma ter **várias
filiais com nome idêntico** e CNPJ diferente. Duas fichas para a mesma empresa tornam fácil escolher a
errada ao montar um processo — e a filial errada **corrompe o chaveamento**, a prova que vai à SEFAZ.
O erro só aparece meses depois, na conferência.

💡 **Cadastro sem documento é permitido.** A trava só vale quando o campo está preenchido — dá para
começar um cadastro e completar depois.

---

⬅️ Anterior: [Primeiros passos](01-primeiros-passos.md)  ·  ➡️ Próximo: [Compras](03-compras.md)
