/**
 * TikTok Content Posting API, fluxo "Upload" (rascunho na caixa de entrada do app), por fetch, sem SDK.
 * O vídeo chega como rascunho; o dono escreve a legenda e publica no app (a API não leva legenda nesse fluxo).
 * Nada lança; tokens nunca vão para mensagens de erro.
 * Docs: developers.tiktok.com/doc/content-posting-api-reference-upload-video (lidas em 11/12/2026).
 */

type R<T> = ({ ok: true } & T) | { ok: false; erro: string };

export const ESCOPOS_TIKTOK = 'user.info.basic,video.upload';
const AUTORIZA = 'https://www.tiktok.com/v2/auth/authorize/';
const API = 'https://open.tiktokapis.com/v2';

/** Vídeo mais longo aceito pelo início do envio. */
export const MAX_TIKTOK_S = 600;
/** Partes de 10 MB: a regra é 5–64 MB por parte, a última pode passar (até 128 MB). */
const PARTE = 10_000_000;

async function chamar(url: string, init: RequestInit, timeoutMs = 60_000): Promise<{ r: Response; json: Record<string, unknown> } | { erro: string }> {
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
    const json = ((await r.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return { r, json };
  } catch (e) {
    return { erro: `TikTok sem resposta: ${String(e).slice(0, 150)}` };
  }
}

/** Erro no formato da API (`error.code`) ou do OAuth (`error` + `error_description`). `null` = sucesso. */
export function erroTiktok(status: number, json: Record<string, unknown>): string | null {
  const e = json.error;
  if (e && typeof e === 'object') {
    const { code, message } = e as { code?: string; message?: string };
    if (code === 'ok' && status < 400) return null;
    return `TikTok HTTP ${status}: ${code ?? ''} ${message ?? ''}`.trim().slice(0, 300);
  }
  if (typeof e === 'string' && e) return `TikTok HTTP ${status}: ${e} ${String(json.error_description ?? '')}`.trim().slice(0, 300);
  return status < 400 ? null : `TikTok HTTP ${status}`;
}

export function urlAutorizacao(clientKey: string, redirectUri: string, estado: string): string {
  const u = new URL(AUTORIZA);
  for (const [k, v] of Object.entries({ client_key: clientKey, scope: ESCOPOS_TIKTOK, redirect_uri: redirectUri, state: estado, response_type: 'code' })) u.searchParams.set(k, v);
  return u.toString();
}

export type Tokens = { acesso: string; acessoVenceEm: number; refresh: string; refreshVenceEm: string };

/** Resposta do endpoint de token (troca do code ou renovação). O refresh muda a cada renovação: grave o novo. */
async function token(corpo: Record<string, string>, agora = Date.now()): Promise<R<Tokens>> {
  const c = await chamar(`${API}/oauth/token/`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(corpo) });
  if ('erro' in c) return { ok: false, erro: c.erro };
  const e = erroTiktok(c.r.status, c.json);
  if (e || !c.json.access_token || !c.json.refresh_token) {
    const msg = e ?? 'TikTok não devolveu os tokens.';
    return { ok: false, erro: /invalid_grant|refresh_token/i.test(msg) ? 'Acesso ao TikTok revogado ou vencido: reconecte em Configurações.' : msg };
  }
  return {
    ok: true,
    acesso: String(c.json.access_token),
    acessoVenceEm: agora + Number(c.json.expires_in ?? 0) * 1000,
    refresh: String(c.json.refresh_token),
    refreshVenceEm: new Date(agora + Number(c.json.refresh_expires_in ?? 0) * 1000).toISOString(),
  };
}

export const trocarCodigo = (code: string, clientKey: string, segredo: string, redirectUri: string) =>
  token({ client_key: clientKey, client_secret: segredo, code, grant_type: 'authorization_code', redirect_uri: redirectUri });

export const renovar = (refresh: string, clientKey: string, segredo: string) =>
  token({ client_key: clientKey, client_secret: segredo, grant_type: 'refresh_token', refresh_token: refresh });

const auth = (acesso: string) => ({ authorization: `Bearer ${acesso}` });
const JSON_UTF8 = { 'content-type': 'application/json; charset=UTF-8' };

/** Nome de exibição da conta (escopo user.info.basic). */
export async function meuUsuario(acesso: string): Promise<R<{ nome: string }>> {
  const c = await chamar(`${API}/user/info/?fields=open_id,display_name`, { headers: auth(acesso) });
  if ('erro' in c) return { ok: false, erro: c.erro };
  const e = erroTiktok(c.r.status, c.json);
  if (e) return { ok: false, erro: e };
  const u = (c.json.data as { user?: { display_name?: string } } | undefined)?.user;
  return { ok: true, nome: u?.display_name ?? '' };
}

/** Partes do envio: `total = floor(tamanho / parte)`; a última leva o resto. Puro. */
export function planoDePartes(tamanho: number): { parte: number; total: number; faixas: [number, number][] } {
  const parte = Math.min(tamanho, PARTE);
  const total = Math.max(1, Math.floor(tamanho / parte));
  const faixas: [number, number][] = [];
  for (let i = 0; i < total; i++) faixas.push([i * parte, i === total - 1 ? tamanho - 1 : (i + 1) * parte - 1]);
  return { parte, total, faixas };
}

/** Abre o envio de rascunho. O limite de 5 rascunhos pendentes em 24 h volta como `limite: true`. */
export async function iniciarRascunho(acesso: string, tamanho: number): Promise<R<{ publishId: string; uploadUrl: string }> | { ok: false; erro: string; limite: true }> {
  const p = planoDePartes(tamanho);
  const c = await chamar(`${API}/post/publish/inbox/video/init/`, {
    method: 'POST',
    headers: { ...auth(acesso), ...JSON_UTF8 },
    body: JSON.stringify({ source_info: { source: 'FILE_UPLOAD', video_size: tamanho, chunk_size: p.parte, total_chunk_count: p.total } }),
  });
  if ('erro' in c) return { ok: false, erro: c.erro };
  const e = erroTiktok(c.r.status, c.json);
  if (e) return /spam_risk_too_many_pending_share/.test(e) ? { ok: false, erro: 'Já há 5 rascunhos pendentes no TikTok (limite de 24 h): publique ou descarte os rascunhos no app.', limite: true } : { ok: false, erro: e };
  const d = c.json.data as { publish_id?: string; upload_url?: string } | undefined;
  if (!d?.publish_id || !d.upload_url) return { ok: false, erro: 'TikTok não devolveu o endereço de envio.' };
  return { ok: true, publishId: d.publish_id, uploadUrl: d.upload_url };
}

/** Manda o vídeo inteiro, parte por parte, em ordem (206 = falta parte, 201 = terminou). */
export async function enviarPartes(uploadUrl: string, bytes: Uint8Array, mime: string): Promise<R<object>> {
  const { faixas } = planoDePartes(bytes.length);
  for (const [i, [ini, fim]] of faixas.entries()) {
    const c = await chamar(uploadUrl, {
      method: 'PUT',
      headers: { 'content-type': mime, 'content-range': `bytes ${ini}-${fim}/${bytes.length}` },
      body: new Uint8Array(bytes.subarray(ini, fim + 1)),
    }, 10 * 60_000);
    if ('erro' in c) return { ok: false, erro: c.erro };
    if (c.r.status !== (i === faixas.length - 1 ? 201 : 206)) {
      return { ok: false, erro: `Envio ao TikTok falhou na parte ${i + 1}/${faixas.length} (HTTP ${c.r.status}${c.r.status === 403 ? ': endereço vencido' : ''}).` };
    }
  }
  return { ok: true };
}

/** O TikTok não agenda: o rascunho sai quando o item chega à hora de publicar (ERRO = a publicação no Instagram falhou). */
export const horaDoTiktok = (status: string) => ['APROVADO', 'PUBLICANDO', 'PUBLICADO', 'ERRO'].includes(status);

/** O que a tarefa faz com o `status` do envio. Puro. */
export function lerSituacao(status: string): 'entregue' | 'processando' | 'falhou' {
  if (status === 'SEND_TO_USER_INBOX' || status === 'PUBLISH_COMPLETE') return 'entregue';
  if (status === 'PROCESSING_UPLOAD' || status === 'PROCESSING_DOWNLOAD') return 'processando';
  return 'falhou';
}

export async function situacao(acesso: string, publishId: string): Promise<R<{ status: string; motivo: string }>> {
  const c = await chamar(`${API}/post/publish/status/fetch/`, { method: 'POST', headers: { ...auth(acesso), ...JSON_UTF8 }, body: JSON.stringify({ publish_id: publishId }) });
  if ('erro' in c) return { ok: false, erro: c.erro };
  const e = erroTiktok(c.r.status, c.json);
  if (e) return { ok: false, erro: e };
  const d = c.json.data as { status?: string; fail_reason?: string } | undefined;
  return { ok: true, status: d?.status ?? '', motivo: d?.fail_reason ?? '' };
}
