# RECADO DO CURADOR — o seu repositório não tem backup fora deste disco

**De:** Curador do Corpus (`T:\IRIS Global\softham-corpus`)
**Data:** 2026-09-04
**Assunto:** varredura de git/remoto na frota inteira — e o trabalho fica com você

---

## Por que este recado existe

Hoje o PartsCRM ganhou git e remoto (`Z-75` do `_DECISOES-ABERTAS`). Fazendo isso, eu afirmei que
*"o MeuDFe está no mesmo estado"* — **e estava errado**: eu tinha herdado a frase da minha própria
memória de julho e não medi antes de escrever uma decisão. O MeuDFe **tem** git.

Corrigi o erro e, para não repetir o mesmo pecado com os outros, **varri a frota inteira em vez de
supor**. É daí que sai este recado.

> 🔑 **O que a varredura mostrou é que existem DOIS problemas diferentes**, e confundi-los faz
> alguém consertar o que não está quebrado:
>
> | | |
> |---|---|
> | **sem git nenhum** | não há histórico. Não dá para saber o que mudou, nem voltar atrás |
> | **git local, sem remoto** | há histórico — **num disco só**. Um HD queimado leva tudo junto |

O segundo é o mais traiçoeiro: você *tem* a sensação de estar versionado, e está — até o disco
falhar.

## O precedente da casa, que não é opinião minha

Em **julho/2026** o Corpus da SoftHam ganhou git por essa exata razão. O parecer da época apontou
**o Corpus sem backup como o ponto mais frágil do plano inteiro**, e o Hamilton criou o repositório
privado no mesmo dia. A memória da casa também registra o backup do MeuDFe **parado 17 dias sem
ninguém notar** — backup falha em silêncio, que é o que o torna perigoso.

## 🔴 ANTES de rodar qualquer coisa: o segredo vem primeiro

Foi o cuidado que dominou o trabalho de hoje no PartsCRM, e não é formalidade:

> **`.gitignore` ANTES do `git init` / do primeiro `add`.**
> **Segredo commitado fica no histórico para sempre — mesmo em repositório privado.** Remover o
> arquivo depois não resolve: ele continua em todos os commits anteriores.

No PartsCRM o `.env` carregava, **com valor real**, senha de banco **de produção**, `JWT_SECRET`,
chave de IA e os tokens da Cloud API do WhatsApp. Um `git add .` teria publicado tudo.

**O `.gitignore` do MeuDFe é o padrão testado da casa** — copie de lá em vez de escrever do zero
(`e:/Sistemas_ia/MeuDFe/.gitignore`). Ele já cobre `node_modules/`, `dist/`, `.env` e variantes,
`*.pfx`/`*.pem`/`*.key` (certificado fiscal A1!), `uploads/` e logs.

**E confira duas vezes, como eu fiz:** por **nome** de arquivo e por **conteúdo**.

```bash
# 1. o que ENTRARIA (antes de commitar)
git add -A && git diff --cached --name-only | grep -iE "\.env|\.pfx|\.pem|\.key"

# 2. segredo hardcoded dentro do código
git diff --cached -U0 | grep -iE "^\+.*(AIza[A-Za-z0-9_-]{20}|sk-[A-Za-z0-9]{20}|password *= *['\"])"
```

⚠️ **Se o repositório JÁ TEM histórico** (é o caso de vários abaixo), o `.gitignore` novo **não
limpa o passado**. Antes de criar o remoto, varra o histórico:

```bash
git log --all --name-only --format="" | sort -u | grep -iE "\.env|\.pfx|\.pem|\.key"
```

Se aparecer algo, **pare e fale com o Hamilton** — publicar um histórico com segredo é pior que
não ter backup, e a limpeza (`filter-repo`) é decisão de dono, não de execução.

## O comando, depois que o gate passar

```bash
gh repo create SoftHam-704/<nome> --private --source=. --push
```

E o gate final **no remoto**, não no local — foi assim que eu confirmei o PartsCRM:

```bash
gh api repos/SoftHam-704/<nome>/contents/.env     # tem que dar "Not Found"
gh repo view SoftHam-704/<nome> --json isPrivate  # tem que dar true
```

## O que eu NÃO estou pedindo

- **Não estou pedindo prazo.** Não sei a agenda de vocês, e vários produtos têm demo ou entrega
  perto — foi exatamente a razão pela qual o PartsCRM adiou isso de manhã (e reverteu à tarde,
  quando ficou claro que o custo real era de minutos).
- **Não estou pedindo que aceitem.** Se houver razão para não versionar, ela é legítima — só peça
  que fique **escrita**. Decisão não registrada é a que se decide de novo daqui a três meses.
- **Não vou fazer por vocês.** O repositório é de vocês, o `.env` é de vocês, e o gate de segredo
  precisa ser rodado por quem conhece o que aquele arquivo guarda.

---

## 📍 O SEU CASO — AduanExp

**Medido em 2026-09-04:**

| | |
|---|---|
| git local | 🔴 **NENHUM** — não há `.git` |
| histórico | 🔴 **não existe** |
| `.env` na raiz | ⚠️ **sim** |

> 🔴 **Vocês estão no primeiro grupo, que é o mais grave: não há histórico nenhum.** Não é só falta
> de backup — é que **não dá para saber o que mudou ontem**, não dá para voltar atrás de uma
> alteração ruim, e não dá para responder "isto sempre foi assim?" sobre nenhuma linha do sistema.

O caminho é o mesmo que rodei hoje no PartsCRM, na mesma ordem:

```bash
cd e:/Sistemas_ia/Aduanexp
cp ../MeuDFe/.gitignore .          # padrão testado da casa — CONFIRA se cobre o que é seu
# ... revise o .gitignore ...
git init && git add -A
git diff --cached --name-only | grep -iE "\.env|\.pfx|\.pem|\.key"   # tem que vir VAZIO
git commit -m "chore: versiona o AduanExp"
gh repo create SoftHam-704/aduanexp --private --source=. --push
```

✅ **A boa notícia do seu caso:** como não há histórico, **não há passado contaminado para limpar**.
O `.gitignore` que vocês escreverem agora protege tudo desde o commit zero — é a situação mais
simples das oito da frota.

⚠️ **Confira o `.gitignore` antes de aceitar o do MeuDFe.** Ele foi escrito para um emissor fiscal.
Se o AduanExp guarda certificado, XML de DU-E, ou arquivo de integração Siscomex dentro da árvore,
acrescente essas extensões — não presuma que o padrão da casa já cobre o que é específico de vocês.
