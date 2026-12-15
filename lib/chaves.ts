/**
 * Chaves de integração (YouTube, TikTok, Gemini e, no /admin, Mercado Pago e app único da Meta): primeiro as cadastradas no painel (`config/chaves`, segredos
 * cifrados com POSTAI_CHAVE_CRIPTO), depois as variáveis de ambiente. Sem `server-only`: o processador importa.
 */

import { decifrar } from './cripto.ts';

type R<T> = ({ ok: true } & T) | { ok: false; erro: string };

export type Origem = 'painel' | 'ambiente';

export interface ChavesDoc {
  youtubeId?: string;
  youtubeSegredoCifrado?: string;
  tiktokChave?: string;
  tiktokSegredoCifrado?: string;
  geminiCifrado?: string;
  mercadoPagoCifrado?: string;
  instagramId?: string;
  instagramSegredoCifrado?: string;
  atualizadoEm?: string;
}

export interface Chaves {
  youtube: { id: string; segredo: string; origem: Origem } | null;
  tiktok: { chave: string; segredo: string; origem: Origem } | null;
  gemini: { chave: string; origem: Origem } | null;
  /** Conta que recebe as assinaturas. Só pelo /admin. */
  mercadoPago: { token: string } | null;
  /** App único da Meta, aprovado na análise: liga o botão "Conectar com o Instagram". Só pelo /admin. */
  instagram: { id: string; segredo: string } | null;
}

function abrir(cifrado: string | undefined, chaveCripto: string | undefined): string {
  if (!cifrado || !chaveCripto) return '';
  try {
    return decifrar(cifrado, chaveCripto);
  } catch {
    return ''; // chave de cripto trocada ou texto adulterado: vale o ambiente
  }
}

/** Cada par vem inteiro de um lugar só: nunca o ID do painel com o segredo do ambiente. */
export function resolverChaves(doc: ChavesDoc | undefined, env: Record<string, string | undefined>, chaveCripto: string | undefined): Chaves {
  const d = doc ?? {};
  const ytSeg = abrir(d.youtubeSegredoCifrado, chaveCripto);
  const tkSeg = abrir(d.tiktokSegredoCifrado, chaveCripto);
  const gem = abrir(d.geminiCifrado, chaveCripto);
  const mpToken = abrir(d.mercadoPagoCifrado, chaveCripto);
  const igSeg = abrir(d.instagramSegredoCifrado, chaveCripto);
  const { YOUTUBE_CLIENT_ID: eyId, YOUTUBE_CLIENT_SECRET: eySeg, TIKTOK_CLIENT_KEY: etChave, TIKTOK_CLIENT_SECRET: etSeg, GEMINI_API_KEY: eGem } = env;
  return {
    youtube: d.youtubeId && ytSeg ? { id: d.youtubeId, segredo: ytSeg, origem: 'painel' } : eyId && eySeg ? { id: eyId, segredo: eySeg, origem: 'ambiente' } : null,
    tiktok: d.tiktokChave && tkSeg ? { chave: d.tiktokChave, segredo: tkSeg, origem: 'painel' } : etChave && etSeg ? { chave: etChave, segredo: etSeg, origem: 'ambiente' } : null,
    gemini: gem ? { chave: gem, origem: 'painel' } : eGem ? { chave: eGem, origem: 'ambiente' } : null,
    mercadoPago: mpToken ? { token: mpToken } : null,
    instagram: d.instagramId && igSeg ? { id: d.instagramId, segredo: igSeg } : null,
  };
}

/** Segredo vazio reaproveita o atual só se o ID não mudou: ID novo com segredo antigo é o par misturado. */
export function segredoParaSalvar(id: string, digitado: string, atual: { id: string; segredo: string } | null): R<{ segredo: string }> {
  if (digitado) return { ok: true, segredo: digitado };
  if (atual && atual.id === id) return { ok: true, segredo: atual.segredo };
  return { ok: false, erro: 'Cole o segredo também (o ID mudou ou ainda não há segredo guardado).' };
}

export const finalDe =(s: string) => '…' + s.slice(-4);

export const formatoTiktokOk = (s: string) => /^[A-Za-z0-9_-]{8,}$/.test(s);

/** Troca de token com code falso: `invalid_grant` (ou redirect) = o Google aceitou o cliente; `invalid_client` = ID ou segredo errado. */
export function lerTesteGoogle(status: number, json: Record<string, unknown>): R<object> {
  const e = String(json.error ?? '');
  if (e === 'invalid_grant' || e === 'redirect_uri_mismatch') return { ok: true };
  if (e === 'invalid_client' || e === 'unauthorized_client') return { ok: false, erro: 'O Google recusou o ID ou segredo do cliente.' };
  return { ok: false, erro: `Google HTTP ${status}: ${e} ${String(json.error_description ?? '')}`.trim() };
}

export async function testarClienteGoogle(id: string, segredo: string): Promise<R<object>> {
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ code: 'postai-teste', client_id: id, client_secret: segredo, redirect_uri: 'http://localhost', grant_type: 'authorization_code' }),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
    return lerTesteGoogle(r.status, ((await r.json().catch(() => null)) ?? {}) as Record<string, unknown>);
  } catch {
    return { ok: false, erro: 'Google sem resposta: tente de novo.' };
  }
}

export async function testarChaveGemini(chave: string): Promise<R<object>> {
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
      headers: { 'x-goog-api-key': chave },
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
    if (r.ok) return { ok: true };
    const j = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
    return { ok: false, erro: `Gemini HTTP ${r.status}: ${(j?.error?.message ?? '').slice(0, 200)}` };
  } catch {
    return { ok: false, erro: 'Gemini sem resposta: tente de novo.' };
  }
}
