/**
 * Provedores de IA — texto e visão, com fallback automático.
 *
 * Portado de `RepOne/backend/src/shared/utils/ai_providers.ts`, que roda em produção no
 * `smart-order`. Diferença: aqui a chamada é por `fetch` direto, sem o SDK da OpenAI — é uma
 * requisição HTTP simples e não vale mais uma dependência no bundle do servidor.
 *
 * A divisão de papéis é herdada de lá e NÃO é arbitrária:
 *   · OpenAI  → leitura de TEXTO (caminho normal, barato)
 *   · Gemini  → fallback, e o ÚNICO que aceita PDF direto em visão (a OpenAI não recebe PDF
 *               via `image_url`; só imagem). É por isso que o RepOne mantém as duas.
 *
 * Sem chave configurada, `disponivel()` devolve false e quem chama desliga o recurso — nada
 * quebra por ausência de credencial.
 */
import { env } from '../config/env';

export interface AIMessage { role: 'system' | 'user' | 'assistant'; content: string }
export interface AIOptions {
  maxTokens?: number; temperature?: number;
  responseFormat?: 'json_object' | 'text';
  modelOpenAI?: string; modelGemini?: string;
}

export class AIError extends Error {}

export const disponivel = () => !!(env.OPENAI_API_KEY || env.GEMINI_API_KEY);

const GEMINI_MODELOS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];

/** Chamada de texto: OpenAI primeiro, Gemini como reserva. */
export async function callAI(messages: AIMessage[], opts?: AIOptions): Promise<string> {
  const maxTokens = opts?.maxTokens ?? 4000;
  const temperature = opts?.temperature ?? 0.2;   // extração pede determinismo, não criatividade
  const isJson = opts?.responseFormat === 'json_object';

  // A OpenAI EXIGE a palavra "json" em alguma mensagem quando `response_format=json_object`,
  // senão devolve 400. Injeta a instrução se faltar — pegadinha herdada do RepOne.
  const msgs: AIMessage[] = isJson && !messages.some((m) => /json/i.test(m.content))
    ? [...messages, { role: 'system', content: 'Responda APENAS com um objeto JSON válido.' }]
    : messages;

  if (env.OPENAI_API_KEY) {
    try {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: opts?.modelOpenAI || 'gpt-4o',
          messages: msgs, temperature, max_tokens: maxTokens,
          ...(isJson ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      if (r.ok) {
        const j: any = await r.json();
        const t = j?.choices?.[0]?.message?.content?.trim();
        if (t) return t;
      } else {
        console.warn('[IA] OpenAI', r.status, (await r.text()).slice(0, 200));
      }
    } catch (e: any) { console.warn('[IA] OpenAI falhou, tentando Gemini:', e?.message); }
  }

  if (env.GEMINI_API_KEY) {
    const prompt = messages.map((m) => `[${m.role}]: ${m.content}`).join('\n\n')
      + (isJson ? '\n\nResponda APENAS com um objeto JSON válido.' : '');
    for (const model of [opts?.modelGemini, ...GEMINI_MODELOS].filter(Boolean) as string[]) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature, maxOutputTokens: maxTokens, ...(isJson ? { responseMimeType: 'application/json' } : {}) },
          }),
        });
        if (!r.ok) { console.warn('[IA] Gemini', model, r.status); continue; }
        const j: any = await r.json();
        const t = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('').trim();
        if (t) return t;
      } catch (e: any) { console.warn('[IA] Gemini', model, 'falhou:', e?.message); }
    }
  }

  throw new AIError('Nenhum provedor de IA respondeu. Verifique OPENAI_API_KEY / GEMINI_API_KEY.');
}

/**
 * Visão — PDF sem texto (escaneado) ou imagem.
 * Só Gemini: a OpenAI não aceita `application/pdf` como imagem.
 */
export async function callAIVision(base64: string, mimeType: string, prompt: string, opts?: AIOptions): Promise<string> {
  if (!env.GEMINI_API_KEY) throw new AIError('Leitura por imagem exige GEMINI_API_KEY.');
  for (const model of [opts?.modelGemini, ...GEMINI_MODELOS].filter(Boolean) as string[]) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: base64 } }] }],
          generationConfig: { temperature: opts?.temperature ?? 0.2, maxOutputTokens: opts?.maxTokens ?? 8000, responseMimeType: 'application/json' },
        }),
      });
      if (!r.ok) { console.warn('[IA-visão] Gemini', model, r.status); continue; }
      const j: any = await r.json();
      const t = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('').trim();
      if (t) return t;
    } catch (e: any) { console.warn('[IA-visão] Gemini', model, 'falhou:', e?.message); }
  }
  throw new AIError('A leitura por imagem não respondeu.');
}
