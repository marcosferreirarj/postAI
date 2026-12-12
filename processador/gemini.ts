/** Gemini API por fetch (sem SDK). Chamadas nunca lançam: devolvem { ok: false, erro }. */

import type { Uso } from '../lib/catalogo.ts';

export type R<T> = ({ ok: true } & T) | { ok: false; erro: string };

/** Desembrulha um R: lança o erro para a etapa contar a tentativa. */
export function exigir<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error((r as unknown as { erro: string }).erro);
  return r as Extract<T, { ok: true }>;
}

export const MODELOS = {
  texto: 'gemini-3.8-flash',
  imagem: 'gemini-nano-banana-2.1',
  fala: 'gemini-3.8-flash-tts',
  video: 'gemini-omni-1.2-flash',
} as const;

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

type Parte = { text?: string; thought?: boolean; inlineData?: { mimeType?: string; data?: string } };
const partes = (json: unknown): Parte[] =>
  ((json as { candidates?: { content?: { parts?: Parte[] } }[] })?.candidates?.[0]?.content?.parts ?? []);

export function usoDoGemini(json: unknown): Uso {
  const u = (json as { usageMetadata?: Record<string, number> })?.usageMetadata ?? {};
  return { tokensEntrada: u.promptTokenCount ?? 0, tokensSaida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
}

export const textoDaResposta = (json: unknown): string =>
  partes(json).filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('');

export function extrairImagem(json: unknown): { bytes: Buffer; mime: string } | null {
  const p = partes(json).find((x) => !x.thought && x.inlineData?.data);
  return p ? { bytes: Buffer.from(p.inlineData!.data!, 'base64'), mime: p.inlineData!.mimeType ?? 'image/png' } : null;
}

type PassoOmni = { type?: string; content?: { type?: string; data?: string }[] };
export function extrairVideoOmni(json: unknown): Buffer | null {
  const passos = (json as { steps?: PassoOmni[] })?.steps ?? [];
  const v = passos.find((s) => s.type === 'model_output')?.content?.find((c) => c.type === 'video' && c.data);
  return v ? Buffer.from(v.data!, 'base64') : null;
}

/** Tokens do clipe; sem `usage` na resposta, estima pela duração (5792 tokens/s), para nunca registrar custo 0. */
export const usoDoOmni = (json: unknown, duracaoS = 0): Uso => ({
  tokensSaida: (json as { usage?: { total_output_tokens?: number } })?.usage?.total_output_tokens || duracaoS * 5792,
});

/** De onde vem a chave: o processador e o painel apontam para `config/chaves` (cada um com o seu Firestore); sem isso, o ambiente. */
let fonteDaChave: () => Promise<string | undefined> = async () => process.env.GEMINI_API_KEY;
export function usarChaveGemini(fonte: () => Promise<string | undefined>): void {
  fonteDaChave = fonte;
}

async function chamar(caminho: string, init: { method?: string; body?: object; timeoutMs: number }): Promise<R<{ status: number; json: unknown }>> {
  // Firestore fora do ar não pode fazer o Gemini lançar: cai na variável de ambiente.
  const chave = await fonteDaChave().catch(() => process.env.GEMINI_API_KEY);
  if (!chave) return { ok: false, erro: 'Falta a chave do Gemini (Configurações › Chaves).' };
  try {
    const r = await fetch(`${BASE}${caminho}`, {
      method: init.method ?? 'POST',
      headers: { 'x-goog-api-key': chave, 'content-type': 'application/json' },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(init.timeoutMs),
    });
    const json = await r.json().catch(() => null);
    if (!r.ok) {
      const msg = (json as { error?: { message?: string } } | null)?.error?.message ?? '';
      return { ok: false, erro: `Gemini HTTP ${r.status}: ${msg.slice(0, 300)}` };
    }
    return { ok: true, status: r.status, json };
  } catch (e) {
    return { ok: false, erro: `Gemini sem resposta: ${String(e).slice(0, 200)}` };
  }
}

type Anexo = { bytes: Buffer; mime: string };
const inline = (anexos: Anexo[]) => anexos.map((r) => ({ inlineData: { mimeType: r.mime, data: r.bytes.toString('base64') } }));
const conteudo = (texto: string, anexos: Anexo[] = []) => [{ role: 'user', parts: [...inline(anexos), { text: texto }] }];

// Modelo de raciocínio: roteiro de vídeo chegou a passar de 120 s.
/** Saída JSON com schema. Formato REST atual primeiro; se a API recusar o campo, o formato antigo. */
/** `pensarPouco`: raciocínio no mínimo (classificação). `flex`: fila flexível (metade do preço, pode demorar ou dar 503). */
export interface OpcoesJson {
  pensarPouco?: boolean;
  flex?: boolean;
  /** Imagens ou vídeo (inline) antes do texto: referência visual. */
  anexos?: Anexo[];
  /** Teto de cada tentativa. O painel usa menos que o padrão: a função da Vercel morre em ~300 s e pula o `finally`. */
  timeoutMs?: number;
}

export async function gerarJson<T>(prompt: string, schema: object, o: OpcoesJson = {}): Promise<R<{ dados: T; uso: Uso; flex: boolean }>> {
  const caminho = `/models/${MODELOS.texto}:generateContent`;
  const teto = o.timeoutMs ?? 240_000;
  const pensar = o.pensarPouco ? { thinkingConfig: { thinkingLevel: 'minimal' } } : {};
  let r = await chamar(caminho, {
    body: { contents: conteudo(prompt, o.anexos), generationConfig: { responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema } }, ...pensar }, ...(o.flex ? { service_tier: 'flex' } : {}) },
    timeoutMs: o.flex ? 900_000 : teto,
  });
  // Flex recusado ou lotado: segue no modo normal (preço cheio), sem perder a etapa. Atendido em `standard`: preço cheio.
  let flex = !!o.flex && r.ok && atendidoEmFlex(r.json);
  if (!r.ok && o.flex) {
    r = await chamar(caminho, { body: { contents: conteudo(prompt, o.anexos), generationConfig: { responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema } }, ...pensar } }, timeoutMs: teto });
    flex = false;
  }
  if (!r.ok && /HTTP 400/.test(r.erro)) {
    r = await chamar(caminho, {
      body: { contents: conteudo(prompt, o.anexos), generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema } },
      timeoutMs: teto,
    });
  }
  if (!r.ok) return r;
  try {
    return { ok: true, dados: JSON.parse(textoDaResposta(r.json)) as T, uso: usoDoGemini(r.json), flex };
  } catch {
    return { ok: false, erro: 'Gemini devolveu JSON inválido.' };
  }
}

/** A resposta diz em que fila foi atendida; sem o campo, vale o que foi pedido. */
const atendidoEmFlex = (json: unknown) => String((json as { usageMetadata?: { serviceTier?: string } })?.usageMetadata?.serviceTier ?? 'flex').toLowerCase() !== 'standard';

/** Corpo do pedido de imagem (o mesmo no modo normal e dentro do lote). */
export function corpoImagem(prompt: string, referencias: { bytes: Buffer; mime: string }[] = [], proporcao: '4:5' | '9:16' = '4:5', tamanho: '1K' | '2K' = '2K') {
  return { contents: conteudo(prompt, referencias), generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: proporcao, imageSize: tamanho } } };
}

/** Imagem em 2K, ou 1K nas lâminas (4:5 no feed, 9:16 na capa do Reel); `referencias` (logo, print, quadros) vão antes do texto, na ordem. */
export async function gerarImagem(prompt: string, referencias: { bytes: Buffer; mime: string }[] = [], proporcao: '4:5' | '9:16' = '4:5', tamanho: '1K' | '2K' = '2K'): Promise<R<{ bytes: Buffer; mime: string; uso: Uso }>> {
  const r = await chamar(`/models/${MODELOS.imagem}:generateContent`, { body: corpoImagem(prompt, referencias, proporcao, tamanho), timeoutMs: 180_000 });
  if (!r.ok) return r;
  const img = extrairImagem(r.json);
  if (!img) return { ok: false, erro: `Gemini não devolveu imagem: ${textoDaResposta(r.json).slice(0, 200)}` };
  return { ok: true, ...img, uso: { unidades: 1 } };
}

/** Narração em WAV (24 kHz, mono, 16 bits, já com cabeçalho RIFF). */
export async function gerarFala(texto: string, voz: string, estilo = '', o: { flex?: boolean } = {}): Promise<R<{ wav: Buffer; uso: Uso; flex: boolean }>> {
  const parte: Record<string, unknown> = { text: texto };
  if (estilo) parte.speech_metadata = { style: estilo };
  const body = { contents: [{ role: 'user', parts: [parte] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice: voz } } } };
  let r = await chamar(`/models/${MODELOS.fala}:generateContent`, { body: o.flex ? { ...body, service_tier: 'flex' } : body, timeoutMs: o.flex ? 900_000 : 120_000 });
  let flex = !!o.flex && r.ok && atendidoEmFlex(r.json);
  if (!r.ok && o.flex) {
    r = await chamar(`/models/${MODELOS.fala}:generateContent`, { body, timeoutMs: 120_000 });
    flex = false;
  }
  if (!r.ok) return r;
  const audio = extrairImagem(r.json); // mesma forma: inlineData
  if (!audio) return { ok: false, erro: 'Gemini não devolveu áudio.' };
  return { ok: true, wav: audio.bytes, uso: usoDoGemini(r.json), flex };
}

/** Corpo do clipe; com `refs` (até 6), o `input` vira a lista de partes: imagens antes do texto. */
export function corpoOmni(prompt: string, duracaoS: number, refs: { bytes: Buffer; mime: string }[] = []) {
  const input = refs.length
    ? [...refs.slice(0, 6).map((r) => ({ type: 'image', data: r.bytes.toString('base64'), mime_type: r.mime })), { type: 'text', text: prompt }]
    : prompt;
  return { model: MODELOS.video, input, background: true, response_format: { type: 'video', aspect_ratio: '9:16', resolution: '720p', duration: `${duracaoS}s` } };
}

/** Clipe 9:16 720p em segundo plano (Interactions API). */
export async function omniIniciar(prompt: string, duracaoS: number, refs: { bytes: Buffer; mime: string }[] = []): Promise<R<{ id: string }>> {
  const r = await chamar('/interactions', { body: corpoOmni(prompt, duracaoS, refs), timeoutMs: 60_000 });
  if (!r.ok) return r;
  const id = (r.json as { id?: string })?.id;
  return id ? { ok: true, id } : { ok: false, erro: 'Omni não devolveu id.' };
}

export async function omniConsultar(id: string, duracaoS: number): Promise<R<{ status: string; video: Buffer | null; uso: Uso }>> {
  const r = await chamar(`/interactions/${encodeURIComponent(id)}`, { method: 'GET', timeoutMs: 120_000 });
  if (!r.ok) return r;
  const status = String((r.json as { status?: string })?.status ?? 'desconhecido');
  return { ok: true, status, video: extrairVideoOmni(r.json), uso: usoDoOmni(r.json, duracaoS) };
}

/** Lote (Batch API, 50%): um job inline de imagens, uma chave por item. Devolve o nome `batches/…`. */
export async function criarLoteImagens(nome: string, pedidos: { chave: string; corpo: object }[]): Promise<R<{ job: string }>> {
  const r = await chamar(`/models/${MODELOS.imagem}:batchGenerateContent`, {
    body: { batch: { display_name: nome, input_config: { requests: { requests: pedidos.map((p) => ({ request: p.corpo, metadata: { key: p.chave } })) } } } },
    timeoutMs: 240_000,
  });
  if (!r.ok) return r;
  const job = String((r.json as { name?: string })?.name ?? '');
  return job ? { ok: true, job } : { ok: false, erro: 'Batch sem nome do job.' };
}

export async function lerLote(job: string): Promise<R<{ json: unknown }>> {
  const r = await chamar(`/${job}`, { method: 'GET', timeoutMs: 120_000 });
  return r.ok ? { ok: true, json: r.json } : r;
}

/** Procura um job pelo nome de exibição (depois de cair entre criar e gravar o nome). */
export async function acharLote(nome: string): Promise<R<{ job: string | null }>> {
  const r = await chamar('/batches?pageSize=100', { method: 'GET', timeoutMs: 60_000 });
  if (!r.ok) return r;
  const lista = ((r.json as { operations?: unknown[]; batches?: unknown[] })?.operations ?? (r.json as { batches?: unknown[] })?.batches ?? []) as { name?: string; displayName?: string; metadata?: { displayName?: string } }[];
  const achado = lista.find((b) => (b.metadata?.displayName ?? b.displayName) === nome);
  return { ok: true, job: achado?.name ?? null };
}
