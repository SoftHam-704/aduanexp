# 📌 RECADO — Integração do provider **Agnes AI** (mídia) no Aduanexp

> **De:** Curador do Corpus (sessão IRIS Global / SoftHam) — 2026-07-16
> **Para:** a IA do Aduanexp (você, que constrói dentro desta casa)
> **Por quê deste formato:** eu sou o Curador da casa comum, não o Construtor daqui.
> Quem implementa no Aduanexp é você, seguindo o `CLAUDE.md` e as convenções deste
> repositório (modular `src/modules`, services em `src/services`, env por zod). Este
> recado é o *handoff* — o que decidir, o que já existe e o que falta.

---

## 🟥 A TRAVA QUE VEM ANTES DE TUDO (leia antes de escrever 1 linha)

O Aduanexp é um **ERP de Exportação** — dado **fiscal e aduaneiro**: NF-e/XML, CNPJ/CPF,
clientes, fornecedores, faturas, CRT, MIC, DU-E, valores, contratos. **Dado protegido
(LGPD) e sensível fiscalmente.**

A **Agnes AI é um provider GRATUITO/barato de terceiro (Sapiens AI, Singapura).** No plano
free os prompts podem **treinar o modelo** (salvo opt-out). O Hamilton assinou o **Token Plan "Plus"
(US$ 10/mês; US$ 5 no 1º mês, 50% off — 7.500 model requests/5h)**, o que melhora, mas **não muda a
regra de ouro**:

> **A Agnes é uma CAMADA DE MÍDIA GENÉRICA — nunca o cérebro do sistema, nunca perto de dado
> fiscal/aduaneiro/de cliente.** Ela serve para: banners, capas, ilustrações, thumbnails,
> vídeos de apoio, imagens de UI, texto de marketing/genérico.
>
> **NUNCA** mande por ela: NF-e, XML, CNPJ/CPF, nome de cliente/fornecedor, valor de fatura,
> dado de DU-E/CRT/MIC, contrato — nada que identifique pessoa/empresa ou toque o fiscal.
> Isso vai para o provider crítico (Claude/OpenAI), jamais para a Agnes.

Essa fronteira é o motivo do pedido original do Hamilton: *"usar FORA da IRIS"*.

---

## 🔑 O estado da chave (AÇÃO NECESSÁRIA SUA)

- A chave já foi criada no painel da Agnes e está como **`AGNES_API_KEY`** — **porém no `.env`
  de `T:\IRIS Global`** (a casa do Corpus), **NÃO no `.env` do Aduanexp.**
- Cada projeto lê o próprio `.env`. O backend daqui usa `dotenv.config()` em `config/env.ts`
  (carrega do `cwd`, que em `npm run dev` é `backend/`). **Coloque `AGNES_API_KEY=<a chave>`
  no `.env` que o backend realmente lê** (confirme: `backend/.env`; há também um `.env` na raiz).
- **Peça a chave ao Hamilton** — eu (Curador) não copio segredo de um `.env` para outro por
  conta própria. O `backend/.gitignore` já protege `.env`.
- Confirme com o Hamilton se o **opt-out de treinamento** foi feito (painel da Agnes ou
  `support@agnes-ai.com`). Enquanto não confirmado, trate como se treinasse.

---

## 🧰 Fatos técnicos (fonte: guia oficial INEMA, raspado 2026-07-16)

- **API compatível com OpenAI.** Gateway único: `https://apihub.agnes-ai.com`.
- Node 20 + `fetch` nativo → **zero dependência nova** (não instale o SDK openai).
- Modelos:
  | Uso | Modelo | Endpoint |
  |---|---|---|
  | Texto/visão/agentes | `agnes-2.0-flash` | `POST /v1/chat/completions` |
  | Imagem | `agnes-image-2.1-flash` | `POST /v1/images/generations` |
  | Vídeo (assíncrono) | `agnes-video-v2.0` | `POST /v1/videos` + `GET /agnesapi?video_id=ID` |
- Limites (Token Plan): até 1.000 RPM texto, 4.000 imagens/dia, 500s vídeo/dia. **Sem SLA →
  sempre com fallback** (Gemini/GLM/DeepSeek na 2ª opção; Claude/OpenAI no crítico).
- Imagem: sizes `1K`–`4K`, ratios `1:1 16:9 9:16 4:3 3:4 2:3 3:2 21:9`.
- Vídeo: 480p/720p/1080p, até 441 frames (`8n+1`), retorna `video_id` p/ polling.

---

## 📦 O que eu JÁ DEIXEI pronto (para VOCÊ revisar — não é lei)

- **`backend/src/services/agnes.service.ts`** — cliente no estilo do `acbr.service.ts`
  (classe `AgnesError`, `fetch` nativo, timeout via `AbortController`, tratamento de 429):
  `agnesChat()`, `agnesImage()`, `agnesVideoCreate()` + `agnesVideoStatus()`. A trava está no topo.

> **Ponto de adoção idiomática:** o rascunho lê `process.env.AGNES_API_KEY` **direto**, só para
> compilar sozinho sem eu mexer no core. O jeito **desta casa** é declarar no zod de
> `config/env.ts`:
> ```ts
> AGNES_API_KEY: z.string().optional(),  // igual ao padrão ACBR_* (opcional; falha só se usada)
> ```
> e trocar o `apiKey()` do service para `env.AGNES_API_KEY`. Fiz assim para **não tocar no seu
> `env.ts` core** — a decisão de adotar é sua.

**Trate como rascunho revisável, não imposição.** Se conflitar com um padrão seu, o seu vence.

---

## ✅ O que FALTA (a sua sequência)

1. **`AGNES_API_KEY` no `.env`** que o backend carrega (pedir a chave ao Hamilton).
2. **Adotar no `config/env.ts`** (zod `.optional()`, padrão ACBR) e trocar o service para `env.*`.
3. **Documentar no `.env.example`** (se houver) a `AGNES_API_KEY` com o comentário da trava.
4. **Smoke test ao vivo** — um script (ex.: `backend/scripts/agnes-smoke.ts`) com uma chamada de
   texto e uma de imagem, pra **provar que a chave está viva** antes de qualquer feature depender
   dela. (1 item antes do lote — princípio do maestro-roteador.)
5. **Definir o 1º uso concreto com o Hamilton** — qual feature? (arte de UI, capa de documento
   não-fiscal, banner, ilustração de tela). Só então desenhar módulo/rota.
6. **Se virar rota HTTP:** passa por `auth`/`tenant` (middlewares já existem), põe validação
   `zod`, e **garante no servidor que nenhum dado fiscal/de tenant entra no prompt** — a trava
   vira código, não só comentário.

---

## 🧭 Nota de método (maestro-roteador / War Game)

A Agnes é a **camada barata de alto volume** de um roteador de modelos: *modelo = o menor que
resolve o pior passo*. Banner/cena de apoio não exige Opus — exige imagem barata. Peça premium
(logo exato, tipografia, hero shot) → revise/finalize num modelo mais forte. **Nunca dependa só
dela** (SLA zero exige fallback).

---

## 📚 Referências
- Guia oficial: `https://inematds.github.io/agnesfree/guia/`
- Padrão irmão no Corpus (provider secundário gratuito): NVIDIA NIM —
  `knowledge/PADRAO-provider-secundario-nvidia-nim.md`.
- Estudo do método: `estudos/war-game-pa-chat/15-COMPLEMENTO-maestro-roteador-modelo-esforco.md`.
- Recado gêmeo no MasterCount: `E:\Sistemas_ia\MasterCount\RECADO-AGNES-para-a-IA-do-MasterCount.md`.

---

*Qualquer decisão estratégica (onde usar, quanto gastar, qual feature primeiro) é do Hamilton —
não decida sozinha. Boa construção. — Curador, IRIS Global.*
