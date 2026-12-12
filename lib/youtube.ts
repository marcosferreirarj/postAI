/**
 * YouTube Data API v3 + OAuth do Google por fetch, sem SDK. Usado pelo painel (conectar, apagar) e pelo
 * processador (enviar, estatísticas). Nada lança; tokens nunca vão para mensagens de erro.
 */

import { DESTINOS, type Destino, type Formato, type Item } from './tipos.ts';

type R<T> = ({ ok: true } & T) | { ok: false; erro: string };

/** Escopo único: enviar, listar o canal e apagar (cancelar agendado). */
export const ESCOPO_YOUTUBE = 'https://www.googleapis.com/auth/youtube';
const OAUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/youtube/v3';
const ENVIO = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';

/** Short: até 3 min, vertical. */
export const MAX_SHORT_S = 180;
export const MAX_TITULO = 100;
/** Abaixo disso não dá tempo de enviar e processar: publica na hora em vez de agendar. */
const MARGEM_AGENDA_MS = 15 * 60_000;

const ehVideo = (f: Formato) => f === 'reel_hibrido' || f === 'reel_omni';

/** Destinos marcados no formulário. YouTube e TikTok só aceitam vídeo. */
export function validarDestinos(marcados: string[], formato: Formato): { ok: true; destinos: Destino[] } | { ok: false; erro: string } {
  const destinos = DESTINOS.filter((d) => marcados.includes(d));
  if (!destinos.length) return { ok: false, erro: 'Marque pelo menos um destino (Instagram, YouTube ou TikTok).' };
  if (destinos.includes('youtube') && !ehVideo(formato)) return { ok: false, erro: 'YouTube Shorts só recebe vídeo (Reel).' };
  if (destinos.includes('tiktok') && !ehVideo(formato)) return { ok: false, erro: 'O TikTok só recebe vídeo (Reel).' };
  return { ok: true, destinos };
}

/** O YouTube recusa < e > em título e descrição. */
const limpar = (s: string) => s.replace(/[<>]/g, '').trim();

/** Corpo do videos.insert: título, descrição, agendamento nativo (privado + publishAt) e selo de IA. */
export function metadadosShort(item: Pick<Item, 'legenda' | 'tituloYoutube' | 'feitoComIa' | 'agendadoPara'>, agora: Date) {
  const primeiraLinha = item.legenda.split('\n').find((l) => l.trim()) ?? '';
  const titulo = limpar(item.tituloYoutube || primeiraLinha).slice(0, MAX_TITULO) || 'Short';
  const quando = item.agendadoPara ? Date.parse(item.agendadoPara) : NaN;
  const agendar = quando - agora.getTime() > MARGEM_AGENDA_MS;
  return {
    snippet: { title: titulo, description: limpar(item.legenda).slice(0, 5000), categoryId: '22' },
    status: {
      privacyStatus: agendar ? 'private' : 'public',
      ...(agendar ? { publishAt: new Date(quando).toISOString() } : {}),
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: item.feitoComIa !== false,
    },
  };
}

async function chamar(url: string, init: RequestInit, timeoutMs = 60_000): Promise<{ r: Response; json: Record<string, unknown> } | { erro: string }> {
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
    const json = ((await r.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return { r, json };
  } catch (e) {
    return { erro: `Google sem resposta: ${String(e).slice(0, 150)}` };
  }
}

function erroGoogle(r: Response, json: Record<string, unknown>): string {
  const e = json.error as { message?: string } | string | undefined;
  const msg = typeof e === 'string' ? `${e} ${String(json.error_description ?? '')}` : (e?.message ?? '');
  return `Google HTTP ${r.status}: ${msg.trim().slice(0, 300)}`;
}

/** Link do consentimento. `prompt=consent` garante o refresh token mesmo em reconexão. */
export function urlAutorizacao(clientId: string, redirectUri: string, estado: string): string {
  const u = new URL(OAUTH);
  for (const [k, v] of Object.entries({
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: ESCOPO_YOUTUBE,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: estado,
  })) u.searchParams.set(k, v);
  return u.toString();
}

export async function trocarCodigo(code: string, clientId: string, segredo: string, redirectUri: string): Promise<R<{ refresh: string; acesso: string }>> {
  const c = await chamar(TOKEN, { method: 'POST', body: new URLSearchParams({ code, client_id: clientId, client_secret: segredo, redirect_uri: redirectUri, grant_type: 'authorization_code' }) });
  if ('erro' in c) return { ok: false, erro: c.erro };
  if (!c.r.ok) return { ok: false, erro: erroGoogle(c.r, c.json) };
  if (!c.json.refresh_token) return { ok: false, erro: 'O Google não devolveu refresh token. Remova o acesso do postAI na sua Conta Google e conecte de novo.' };
  return { ok: true, refresh: String(c.json.refresh_token), acesso: String(c.json.access_token) };
}

export async function tokenDeAcesso(refresh: string, clientId: string, segredo: string): Promise<R<{ token: string }>> {
  const c = await chamar(TOKEN, { method: 'POST', body: new URLSearchParams({ refresh_token: refresh, client_id: clientId, client_secret: segredo, grant_type: 'refresh_token' }) });
  if ('erro' in c) return { ok: false, erro: c.erro };
  if (!c.r.ok) {
    const e = erroGoogle(c.r, c.json);
    return { ok: false, erro: /invalid_grant/.test(e) ? 'Acesso ao YouTube revogado ou vencido: reconecte em Configurações.' : e };
  }
  return { ok: true, token: String(c.json.access_token) };
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

export async function meuCanal(token: string): Promise<R<{ id: string; titulo: string }>> {
  const c = await chamar(`${API}/channels?part=snippet&mine=true`, { headers: auth(token) });
  if ('erro' in c) return { ok: false, erro: c.erro };
  if (!c.r.ok) return { ok: false, erro: erroGoogle(c.r, c.json) };
  const canal = (c.json.items as { id: string; snippet?: { title?: string } }[] | undefined)?.[0];
  if (!canal) return { ok: false, erro: 'Essa conta Google não tem canal do YouTube. Conecte escolhendo o canal.' };
  return { ok: true, id: canal.id, titulo: canal.snippet?.title ?? '' };
}

/** Abre a sessão de envio retomável; a URI dela fica no item. */
export async function iniciarEnvio(token: string, metadados: object, tamanho: number, mime: string): Promise<R<{ sessao: string }>> {
  const c = await chamar(ENVIO, {
    method: 'POST',
    headers: { ...auth(token), 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-length': String(tamanho), 'x-upload-content-type': mime },
    body: JSON.stringify(metadados),
  });
  if ('erro' in c) return { ok: false, erro: c.erro };
  const sessao = c.r.headers.get('location');
  if (!c.r.ok || !sessao) return { ok: false, erro: erroGoogle(c.r, c.json) };
  return { ok: true, sessao };
}

/** Situação de uma sessão: vídeo pronto, bytes já recebidos, ou sessão vencida. */
export type Situacao = { videoId: string } | { recebidos: number } | { vencida: true };

/** Lê a resposta de um PUT na sessão (200/201 = pronto, 308 = incompleto, 404/410 = vencida). Puro. */
export function lerSituacao(status: number, range: string | null, json: Record<string, unknown>): Situacao | null {
  if ((status === 200 || status === 201) && json.id) return { videoId: String(json.id) };
  if (status === 308) {
    const fim = /bytes=0-(\d+)/.exec(range ?? '');
    return { recebidos: fim ? Number(fim[1]) + 1 : 0 };
  }
  if (status === 404 || status === 410) return { vencida: true };
  return null;
}

/** Pergunta à sessão quanto já chegou (PUT vazio com `bytes *\/total`). */
export async function consultarEnvio(sessao: string, token: string, tamanho: number): Promise<R<{ situacao: Situacao }>> {
  const c = await chamar(sessao, { method: 'PUT', headers: { ...auth(token), 'content-range': `bytes */${tamanho}` } });
  if ('erro' in c) return { ok: false, erro: c.erro };
  const situacao = lerSituacao(c.r.status, c.r.headers.get('range'), c.json);
  return situacao ? { ok: true, situacao } : { ok: false, erro: erroGoogle(c.r, c.json) };
}

/** Manda os bytes a partir de `inicio`. */
export async function enviarBytes(sessao: string, token: string, bytes: Uint8Array, mime: string, inicio: number): Promise<R<{ videoId: string }>> {
  const headers: Record<string, string> = { ...auth(token), 'content-type': mime };
  if (inicio > 0) headers['content-range'] = `bytes ${inicio}-${bytes.length - 1}/${bytes.length}`;
  const c = await chamar(sessao, { method: 'PUT', headers, body: new Uint8Array(bytes.subarray(inicio)) }, 20 * 60_000);
  if ('erro' in c) return { ok: false, erro: c.erro };
  const s = lerSituacao(c.r.status, c.r.headers.get('range'), c.json);
  if (s && 'videoId' in s) return { ok: true, videoId: s.videoId };
  return { ok: false, erro: s ? `Envio ao YouTube incompleto (HTTP ${c.r.status}); retoma na próxima rodada.` : erroGoogle(c.r, c.json) };
}

export async function apagarVideo(token: string, id: string): Promise<R<object>> {
  const c = await chamar(`${API}/videos?id=${encodeURIComponent(id)}`, { method: 'DELETE', headers: auth(token) });
  if ('erro' in c) return { ok: false, erro: c.erro };
  return c.r.status === 204 || c.r.status === 404 ? { ok: true } : { ok: false, erro: erroGoogle(c.r, c.json) };
}

/** `processingStatus` do vídeo (processing, succeeded, failed, terminated); `null` = o vídeo não existe mais. 1 unidade. */
export async function processamento(token: string, id: string): Promise<R<{ status: string | null }>> {
  const c = await chamar(`${API}/videos?part=processingDetails&id=${encodeURIComponent(id)}`, { headers: auth(token) });
  if ('erro' in c) return { ok: false, erro: c.erro };
  if (!c.r.ok) return { ok: false, erro: erroGoogle(c.r, c.json) };
  const v = (c.json.items as { processingDetails?: { processingStatus?: string } }[] | undefined)?.[0];
  return { ok: true, status: v ? (v.processingDetails?.processingStatus ?? 'processing') : null };
}

const THUMB = 'https://www.googleapis.com/upload/youtube/v3/thumbnails/set';

/** Thumbnail personalizada (JPEG, ≈ 50 unidades). Só depois do processamento, senão o Short pode ignorá-la. */
export async function definirThumbnail(token: string, id: string, jpeg: Uint8Array): Promise<R<object>> {
  const c = await chamar(`${THUMB}?videoId=${encodeURIComponent(id)}&uploadType=media`, {
    method: 'POST',
    headers: { ...auth(token), 'content-type': 'image/jpeg' },
    body: new Uint8Array(jpeg),
  });
  if ('erro' in c) return { ok: false, erro: c.erro };
  if (c.r.ok) return { ok: true };
  const e = erroGoogle(c.r, c.json);
  return { ok: false, erro: c.r.status === 403 ? `${e} (thumbnail personalizada exige o canal verificado por telefone: youtube.com/verify)` : e };
}

/** Visualizações, curtidas e comentários de até 50 vídeos (1 unidade de cota). */
export async function estatisticas(token: string, ids: string[]): Promise<R<{ porId: Record<string, { views: number; likes: number; comments: number }> }>> {
  if (!ids.length) return { ok: true, porId: {} };
  const c = await chamar(`${API}/videos?part=statistics&id=${ids.slice(0, 50).map(encodeURIComponent).join(',')}`, { headers: auth(token) });
  if ('erro' in c) return { ok: false, erro: c.erro };
  if (!c.r.ok) return { ok: false, erro: erroGoogle(c.r, c.json) };
  const porId: Record<string, { views: number; likes: number; comments: number }> = {};
  for (const v of (c.json.items as { id: string; statistics?: Record<string, string> }[] | undefined) ?? []) {
    porId[v.id] = { views: Number(v.statistics?.viewCount ?? 0), likes: Number(v.statistics?.likeCount ?? 0), comments: Number(v.statistics?.commentCount ?? 0) };
  }
  return { ok: true, porId };
}
