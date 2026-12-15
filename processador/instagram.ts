/** Instagram API com Instagram Login (graph.instagram.com). Nada lança; o token nunca vai para mensagens de erro. */

import type { Item } from '../lib/tipos.ts';
import type { R } from './gemini.ts';

const GRAPH = 'https://graph.instagram.com/v27.0';

type Params = Record<string, string>;
/** Mensagens vão em JSON, com o token no cabeçalho. */
type Corpo = Params | { json: object };

/** Parâmetros dos containers. Filho de carrossel não leva `is_ai_generated` (a API recusa). `capaUrl`: capa do Reel. */
export function paramsDoItem(item: Pick<Item, 'formato' | 'legenda' | 'feitoComIa'> & { textoAlt?: string }, urls: string[], capaUrl?: string): { filhos: Params[]; pai: Params } {
  const ia: Params = item.feitoComIa === false ? {} : { is_ai_generated: 'true' };
  if (item.formato === 'carrossel') {
    return {
      filhos: urls.map((u) => ({ image_url: u, is_carousel_item: 'true' })),
      pai: { media_type: 'CAROUSEL', children: '', caption: item.legenda, ...ia },
    };
  }
  if (item.formato === 'imagem') {
    const pai: Params = { image_url: urls[0] ?? '', caption: item.legenda, ...ia };
    if (item.textoAlt) pai.alt_text = item.textoAlt.slice(0, 1000);
    return { filhos: [], pai };
  }
  return { filhos: [], pai: { media_type: 'REELS', video_url: urls[0] ?? '', caption: item.legenda, share_to_feed: 'true', ...(capaUrl ? { cover_url: capaUrl } : {}), ...ia } };
}

async function graph(caminho: string, token: string, corpo?: Corpo, base = GRAPH, metodo?: 'DELETE'): Promise<R<{ json: Record<string, unknown> }>> {
  try {
    const url = new URL(`${base}${caminho}`);
    let init: RequestInit = { signal: AbortSignal.timeout(60_000), ...(metodo ? { method: metodo } : {}) };
    if (corpo && typeof corpo.json === 'object') init = { ...init, method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(corpo.json) };
    else if (corpo) init = { ...init, method: 'POST', body: new URLSearchParams({ ...(corpo as Params), access_token: token }) };
    else url.searchParams.set('access_token', token);
    const r = await fetch(url, init);
    const json = ((await r.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    if (!r.ok || json.error) {
      const e = json.error as { message?: string; code?: number } | undefined;
      return { ok: false, erro: `Instagram HTTP ${r.status}${e?.code ? ` (${e.code})` : ''}: ${(e?.message ?? '').slice(0, 300)}` };
    }
    return { ok: true, json };
  } catch (e) {
    return { ok: false, erro: `Instagram sem resposta: ${String(e).slice(0, 150)}` };
  }
}

export async function limite(igId: string, token: string): Promise<R<{ usado: number; total: number }>> {
  const r = await graph(`/${igId}/content_publishing_limit?fields=quota_usage,config`, token);
  if (!r.ok) return r;
  const d = (r.json.data as { quota_usage?: number; config?: { quota_total?: number } }[] | undefined)?.[0];
  return { ok: true, usado: Number(d?.quota_usage ?? 0), total: Number(d?.config?.quota_total ?? 100) };
}

export async function criarContainer(igId: string, token: string, params: Params): Promise<R<{ id: string }>> {
  const r = await graph(`/${igId}/media`, token, params);
  return r.ok ? { ok: true, id: String(r.json.id) } : r;
}

export async function statusContainer(id: string, token: string): Promise<R<{ status: string }>> {
  const r = await graph(`/${id}?fields=status_code`, token);
  return r.ok ? { ok: true, status: String(r.json.status_code ?? '') } : r;
}

/** Container já criado numa tentativa anterior: PUBLISHED não publica de novo; EXPIRED/ERROR pede um novo. */
export function acaoContainerAnterior(status: string): 'ja_publicado' | 'publicar' | 'novo' {
  if (status === 'PUBLISHED') return 'ja_publicado';
  if (status === 'FINISHED' || status === 'IN_PROGRESS') return 'publicar';
  return 'novo';
}

/** Id da mídia recente com esta legenda (para um media_publish cuja resposta se perdeu). */
export async function midiaComLegenda(igId: string, token: string, legenda: string): Promise<R<{ id: string | null }>> {
  const r = await graph(`/${igId}/media?fields=id,caption&limit=10`, token);
  if (!r.ok) return r;
  const m = (r.json.data as { id: string; caption?: string }[] | undefined)?.find((x) => (x.caption ?? '') === legenda);
  return { ok: true, id: m?.id ?? null };
}

export async function publicar(igId: string, token: string, containerId: string): Promise<R<{ id: string }>> {
  const r = await graph(`/${igId}/media_publish`, token, { creation_id: containerId });
  return r.ok ? { ok: true, id: String(r.json.id) } : r;
}

/** Só funciona com token de 24 h ou mais; o novo vale 60 dias. */
export async function renovarToken(token: string): Promise<R<{ token: string; expiraEmS: number }>> {
  const r = await graph('/refresh_access_token?grant_type=ig_refresh_token', token, undefined, 'https://graph.instagram.com');
  if (!r.ok) return r;
  return { ok: true, token: String(r.json.access_token), expiraEmS: Number(r.json.expires_in ?? 60 * 86_400) };
}

const METRICAS = ['views', 'reach', 'saved', 'shares', 'likes', 'comments', 'total_interactions', 'reposts'];
const METRICAS_REELS = [...METRICAS, 'ig_reels_avg_watch_time', 'reels_skip_rate'];

type Serie<V> = { data?: { values?: { value: V; end_time: string }[] }[] };
const segundos = (d: Date) => String(Math.floor(d.getTime() / 1000));
const diaSp = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
/** `end_time` é o fim do dia medido: o valor pertence às 24 h anteriores. */
const inicioDoDia = (endTime: string) => new Date(Date.parse(endTime) - 86_400_000);

export function porDiaDaSerie(json: Serie<number>): Record<string, number> {
  const r: Record<string, number> = {};
  for (const v of json.data?.[0]?.values ?? []) r[diaSp(inicioDoDia(v.end_time))] = Number(v.value ?? 0);
  return r;
}

// shortcut: supõe as horas do online_followers em UTC (a doc v27 não diz); conferir na 1ª coleta real.
/** 168 posições (dia da semana × 24 + hora de São Paulo) com a média de seguidores online; null se vier vazio. */
export function gradeOnline(json: Serie<Record<string, number>>): number[] | null {
  const somas = Array<number>(168).fill(0);
  const contagens = Array<number>(168).fill(0);
  for (const v of json.data?.[0]?.values ?? []) {
    const base = inicioDoDia(v.end_time);
    for (const [h, n] of Object.entries(v.value ?? {})) {
      // São Paulo é UTC−3 fixo (sem horário de verão desde 2019).
      const sp = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), Number(h) - 3));
      const k = sp.getUTCDay() * 24 + sp.getUTCHours();
      somas[k]! += Number(n);
      contagens[k]!++;
    }
  }
  return contagens.some(Boolean) ? somas.map((s, k) => (contagens[k] ? s / contagens[k]! : 0)) : null;
}

/** Série diária da conta (`reach`; `follower_count` só com 100+ seguidores). */
export async function serieDaConta(igId: string, token: string, metrica: 'reach' | 'follower_count', desde: Date, ate: Date): Promise<R<{ porDia: Record<string, number> }>> {
  const r = await graph(`/${igId}/insights?metric=${metrica}&period=day&metric_type=time_series&since=${segundos(desde)}&until=${segundos(ate)}`, token);
  return r.ok ? { ok: true, porDia: porDiaDaSerie(r.json as Serie<number>) } : r;
}

/** Contas únicas alcançadas no intervalo (não é a soma dos dias). */
export async function alcanceTotal(igId: string, token: string, desde: Date, ate: Date): Promise<R<{ valor: number }>> {
  const r = await graph(`/${igId}/insights?metric=reach&period=day&metric_type=total_value&since=${segundos(desde)}&until=${segundos(ate)}`, token);
  if (!r.ok) return r;
  const d = (r.json.data as { total_value?: { value?: number } }[] | undefined)?.[0];
  return { ok: true, valor: Number(d?.total_value?.value ?? 0) };
}

export async function onlineDaConta(igId: string, token: string, desde: Date, ate: Date): Promise<R<{ grade: number[] | null }>> {
  const r = await graph(`/${igId}/insights?metric=online_followers&period=lifetime&since=${segundos(desde)}&until=${segundos(ate)}`, token);
  return r.ok ? { ok: true, grade: gradeOnline(r.json as Serie<Record<string, number>>) } : r;
}

export async function insightsDaMidia(mediaId: string, token: string, reels: boolean): Promise<R<{ metricas: Record<string, number> }>> {
  const base = reels ? METRICAS_REELS : METRICAS;
  // `follows` (seguidores vindos do post) não vale para todo tipo de mídia: se a Meta recusar, pede sem ele.
  let r = await graph(`/${mediaId}/insights?metric=${[...base, 'follows'].join(',')}`, token);
  if (!r.ok) r = await graph(`/${mediaId}/insights?metric=${base.join(',')}`, token);
  if (!r.ok) return r;
  const metricas: Record<string, number> = {};
  for (const m of (r.json.data as { name: string; values?: { value: number }[]; total_value?: { value: number } }[] | undefined) ?? []) {
    metricas[m.name] = Number(m.total_value?.value ?? m.values?.[0]?.value ?? 0);
  }
  return { ok: true, metricas };
}

/* ---------- Comentários (instagram_business_manage_comments) ---------- */

export interface ComentarioIg {
  id: string;
  texto: string;
  autor: string;
  autorId: string;
  em: string;
  oculto: boolean;
}

/**
 * Comentários de primeiro nível mais novos que `ate` (ISO), do mais novo para o mais antigo. A API não filtra por data:
 * pagina (50 por página) até passar do `ate` ou de `maxPaginas`.
 */
export async function comentariosDaMidia(mediaId: string, token: string, ate: string | null, maxPaginas = 4): Promise<R<{ comentarios: ComentarioIg[] }>> {
  const lista: ComentarioIg[] = [];
  let caminho: string | null = `/${mediaId}/comments?fields=id,text,timestamp,username,from,hidden&limit=50`;
  for (let p = 0; caminho && p < maxPaginas; p++) {
    const r = await graph(caminho, token);
    if (!r.ok) return r;
    const dados = (r.json.data as { id: string; text?: string; timestamp?: string; username?: string; from?: { id?: string; username?: string }; hidden?: boolean }[] | undefined) ?? [];
    for (const c of dados) {
      const em = c.timestamp ? new Date(c.timestamp).toISOString() : new Date().toISOString();
      if (ate && em <= ate) return { ok: true, comentarios: lista };
      lista.push({ id: String(c.id), texto: c.text ?? '', autor: c.username ?? c.from?.username ?? '', autorId: String(c.from?.id ?? ''), em, oculto: !!c.hidden });
    }
    const prox = (r.json.paging as { next?: string } | undefined)?.next;
    // shortcut: segue o `paging.next` só se vier na mesma versão da API; senão para nesta página.
    caminho = prox?.startsWith(GRAPH) ? prox.replace(GRAPH, '').replace(/([?&])access_token=[^&]*&?/, '$1') : null;
  }
  return { ok: true, comentarios: lista };
}

export async function responderComentario(id: string, texto: string, token: string): Promise<R<{ id: string }>> {
  const r = await graph(`/${id}/replies`, token, { message: texto });
  return r.ok ? { ok: true, id: String(r.json.id) } : r;
}

/** Respostas de um comentário (para não responder duas vezes depois de uma queda). */
export async function respostasDoComentario(id: string, token: string): Promise<R<{ respostas: { id: string; texto: string; autorId: string }[] }>> {
  const r = await graph(`/${id}/replies?fields=id,text,from`, token);
  if (!r.ok) return r;
  const d = (r.json.data as { id: string; text?: string; from?: { id?: string } }[] | undefined) ?? [];
  return { ok: true, respostas: d.map((x) => ({ id: String(x.id), texto: x.text ?? '', autorId: String(x.from?.id ?? '') })) };
}

export async function ocultarComentario(id: string, ocultar: boolean, token: string): Promise<R<object>> {
  const r = await graph(`/${id}`, token, { hide: String(ocultar) });
  return r.ok ? { ok: true } : r;
}

export async function apagarComentario(id: string, token: string): Promise<R<object>> {
  const r = await graph(`/${id}`, token, undefined, GRAPH, 'DELETE');
  return r.ok || /\(100\)|does not exist/i.test(r.erro) ? { ok: true } : r;
}

/* ---------- Direct (instagram_business_manage_messages) ---------- */

/** Uma mensagem: em resposta a um comentário (`comment_id`, uma por comentário, até 7 dias) ou a uma pessoa (`id`, até 24 h). */
export async function enviarMensagem(igId: string, token: string, para: { comment_id: string } | { id: string }, texto: string): Promise<R<{ id: string }>> {
  const r = await graph(`/${igId}/messages`, token, { json: { recipient: para, message: { text: texto } } });
  return r.ok ? { ok: true, id: String(r.json.message_id ?? '') } : r;
}

export const conversasDaConta = (token: string) => graph('/me/conversations?platform=instagram&fields=id,updated_time,participants&limit=30', token);

/** A Meta só detalha as 20 mensagens mais novas de cada conversa. */
export const mensagensDaConversa = (id: string, token: string) => graph(`/${encodeURIComponent(id)}?fields=messages.limit(20){id,created_time,from,to,message}`, token);
