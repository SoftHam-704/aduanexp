/**
 * Provider Agnes AI (Sapiens AI) — camada MULTIMODAL gratuita/barata para
 * geração de MÍDIA e conteúdo de apoio (imagem, vídeo, texto genérico).
 * API compatível com OpenAI. Gateway único: apihub.agnes-ai.com.
 * Guia oficial: https://inematds.github.io/agnesfree/guia/ (raspado 2026-07-16).
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ 🟥 TRAVA (obrigatória) — este é um ERP de EXPORTAÇÃO (fiscal + aduaneiro). │
 * │ NUNCA envie pela Agnes: dado de cliente/fornecedor, CNPJ/CPF, NF-e/XML,    │
 * │ fatura, CRT/MIC/DU-E, valor, contrato — nada fiscal, aduaneiro ou LGPD.   │
 * │ No free os prompts podem TREINAR o modelo (salvo opt-out); mesmo no Token │
 * │ Plan, este provider é só para MÍDIA GENÉRICA: banners, capas, ilustrações,│
 * │ thumbnails, vídeos de apoio, arte de UI, texto de marketing. Dado real vai │
 * │ para o provider crítico (Claude/OpenAI), jamais para a Agnes.             │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * NOTA DE ADOÇÃO (para a IA do Aduanexp): este rascunho lê `process.env.AGNES_API_KEY`
 * direto, para compilar sozinho sem depender de mudança no core. O idiomático desta
 * casa é declarar `AGNES_API_KEY: z.string().optional()` no zod de `config/env.ts`
 * (igual ao padrão ACBR_*) e trocar por `env.AGNES_API_KEY`. Ver o RECADO na raiz.
 */

const BASE = 'https://apihub.agnes-ai.com/v1';
const ROOT = 'https://apihub.agnes-ai.com'; // status de vídeo mora fora do /v1

export const AGNES_MODELS = {
  text: 'agnes-2.0-flash',
  image: 'agnes-image-2.1-flash',
  video: 'agnes-video-v2.0',
} as const;

export class AgnesError extends Error {
  status: number;
  constructor(message: string, status = 0) { super(message); this.name = 'AgnesError'; this.status = status; }
}

/** Chave lida na hora do uso; erro claro se faltar (não derruba o boot da app). */
function apiKey(): string {
  const k = process.env.AGNES_API_KEY;
  if (!k || !k.trim()) throw new AgnesError('AGNES_API_KEY não configurada no servidor (.env).', 0);
  return k;
}

/** fetch com timeout via AbortController + erro no padrão AgnesError. */
async function agnesFetch(url: string, init: RequestInit, timeoutMs = 60_000): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
    const raw = await res.text();
    let json: any = null; try { json = raw ? JSON.parse(raw) : null; } catch { /* corpo não-JSON */ }
    if (res.status === 429) throw new AgnesError('[Agnes] Limite de requisições atingido. Aguarde e tente novamente.', 429);
    if (!res.ok) throw new AgnesError(`[Agnes ${res.status}] ${json?.error?.message ?? raw.slice(0, 400)}`, res.status);
    return json ?? {};
  } finally {
    clearTimeout(t);
  }
}

// ── TEXTO / agentes (chat completions, formato OpenAI) ───────────────────────
export interface AgnesMessage { role: 'system' | 'user' | 'assistant'; content: string; }
export interface AgnesChatOpts { temperature?: number; maxTokens?: number; timeoutMs?: number; }

/** Texto genérico (rascunho de marketing, classificação). NÃO passe dado fiscal/cliente. */
export async function agnesChat(messages: AgnesMessage[], opts: AgnesChatOpts = {}): Promise<string> {
  const data = await agnesFetch(`${BASE}/chat/completions`, {
    method: 'POST',
    body: JSON.stringify({ model: AGNES_MODELS.text, messages, temperature: opts.temperature, max_tokens: opts.maxTokens }),
  }, opts.timeoutMs);
  return data?.choices?.[0]?.message?.content ?? '';
}

// ── IMAGEM (text→image, formato OpenAI images) ───────────────────────────────
export type AgnesImageSize = '1K' | '2K' | '3K' | '4K';
export type AgnesImageRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4' | '2:3' | '3:2' | '21:9';
export interface AgnesImageOpts { size?: AgnesImageSize; ratio?: AgnesImageRatio; timeoutMs?: number; }
export interface AgnesImageResult { url?: string; b64?: string; }

/** Gera imagem (banner, capa, ilustração). Thumb YouTube: size '2K', ratio '16:9'. */
export async function agnesImage(prompt: string, opts: AgnesImageOpts = {}): Promise<AgnesImageResult> {
  const data = await agnesFetch(`${BASE}/images/generations`, {
    method: 'POST',
    body: JSON.stringify({ model: AGNES_MODELS.image, prompt, size: opts.size ?? '1K', ratio: opts.ratio ?? '1:1' }),
  }, opts.timeoutMs);
  const first = data?.data?.[0] ?? {};
  return { url: first.url, b64: first.b64_json ?? first.b64 };
}

// ── VÍDEO (assíncrono: cria job → video_id → consulta status) ─────────────────
export type AgnesVideoResolution = '480p' | '720p' | '1080p';
export interface AgnesVideoOpts { resolution?: AgnesVideoResolution; imageUrl?: string; timeoutMs?: number; }

/** Cria o job de vídeo e retorna o video_id para consulta posterior. */
export async function agnesVideoCreate(prompt: string, opts: AgnesVideoOpts = {}): Promise<string> {
  const body: Record<string, unknown> = { model: AGNES_MODELS.video, prompt, resolution: opts.resolution ?? '720p' };
  if (opts.imageUrl) body.image_url = opts.imageUrl;
  const data = await agnesFetch(`${BASE}/videos`, { method: 'POST', body: JSON.stringify(body) }, opts.timeoutMs);
  const id = data?.video_id ?? data?.id;
  if (!id) throw new AgnesError(`[Agnes] resposta de vídeo sem video_id: ${JSON.stringify(data).slice(0, 300)}`);
  return String(id);
}

export interface AgnesVideoStatus { status: string; url?: string; raw: any; }

/** Consulta o status/resultado de um job de vídeo (endpoint fora do /v1). */
export async function agnesVideoStatus(videoId: string, timeoutMs = 30_000): Promise<AgnesVideoStatus> {
  const data = await agnesFetch(`${ROOT}/agnesapi?video_id=${encodeURIComponent(videoId)}`, { method: 'GET' }, timeoutMs);
  return { status: data?.status ?? 'unknown', url: data?.url ?? data?.video_url ?? data?.result?.url, raw: data };
}
