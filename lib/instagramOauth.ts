/** "Conectar com o Instagram" pelo app único da Meta (Instagram Business Login): endereço de autorização e troca do código. */

const ESCOPOS = ['basic', 'content_publish', 'manage_insights', 'manage_comments', 'manage_messages'].map((e) => `instagram_business_${e}`);

export const COOKIE_ESTADO_IG = 'ig_estado';

export const urlAutorizacaoInstagram = (id: string, retorno: string, estado: string) =>
  `https://www.instagram.com/oauth/authorize?${new URLSearchParams({ client_id: id, redirect_uri: retorno, response_type: 'code', scope: ESCOPOS.join(','), state: estado, force_reauth: 'true' })}`;

type Json = Record<string, unknown>;

async function pedir(url: string, init?: RequestInit): Promise<{ ok: true; json: Json } | { ok: false; erro: string }> {
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000), cache: 'no-store' });
    const json = ((await r.json().catch(() => null)) ?? {}) as Json;
    const erro = (json.error as { message?: string } | undefined)?.message ?? (json.error_message as string | undefined);
    return r.ok && !erro ? { ok: true, json } : { ok: false, erro: `A Meta recusou: ${(erro ?? `HTTP ${r.status}`).slice(0, 200)}` };
  } catch {
    return { ok: false, erro: 'A Meta não respondeu. Tente de novo.' };
  }
}

/** Código da volta → token curto → token de 60 dias. Sem a permissão de publicar, recusa: o painel não funcionaria. */
export async function trocarCodigoInstagram(codigo: string, id: string, segredo: string, retorno: string): Promise<{ ok: true; token: string; expiraEmMs: number } | { ok: false; erro: string }> {
  const corpo = new FormData();
  for (const [k, v] of Object.entries({ client_id: id, client_secret: segredo, grant_type: 'authorization_code', redirect_uri: retorno, code: codigo.replace(/#_$/, '') })) corpo.set(k, v);
  const curto = await pedir('https://api.instagram.com/oauth/access_token', { method: 'POST', body: corpo });
  if (!curto.ok) return curto;
  // A documentação mostra a resposta dentro de `data[0]`; aceita também direta.
  const d = ((curto.json.data as Json[] | undefined)?.[0] ?? curto.json) as { access_token?: string; permissions?: string | string[] };
  if (!d.access_token) return { ok: false, erro: 'A Meta respondeu sem o token.' };
  if (d.permissions && !String(d.permissions).includes('instagram_business_content_publish')) return { ok: false, erro: 'Faltou a permissão de publicar. Conecte de novo e deixe todas as permissões marcadas.' };
  const longo = await pedir(`https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: segredo, access_token: d.access_token })}`);
  if (!longo.ok) return longo;
  const token = longo.json.access_token;
  return typeof token === 'string' ? { ok: true, token, expiraEmMs: Number(longo.json.expires_in ?? 5_184_000) * 1000 } : { ok: false, erro: 'A Meta respondeu sem o token.' };
}
