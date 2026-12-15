/**
 * Anúncios na Meta com a conta do próprio cliente: impulsionar um post ou levar para o WhatsApp. Tudo nasce PAUSADO, com
 * verba total (a Meta não passa dela) e data de fim; só gasta depois da confirmação com o total na tela.
 */

const GRAPH = 'https://graph.facebook.com/v27.0';

/** A Meta cobra por cima da verba, no Brasil, cerca de 12,15% (PIS/Cofins e ISS). */
export const IMPOSTO_META = 0.1215;
export const totalComImposto = (verba: number) => Math.round(verba * (1 + IMPOSTO_META) * 100) / 100;

export const VERBA_MAX = 5000;
const DIA_MIN = 6;

export type ObjetivoAnuncio = 'engajamento' | 'whatsapp';
export const NOME_OBJETIVO: Record<ObjetivoAnuncio, string> = { engajamento: 'Mais gente vendo e curtindo', whatsapp: 'Conversas no WhatsApp' };

/** `config/anuncios` da marca. */
export interface ConfigAnuncios {
  tokenCifrado: string;
  conta: { id: string; nome: string; moeda: string } | null;
  pagina: { id: string; nome: string; igId: string } | null;
}

export interface Anuncio {
  id: string;
  item: string;
  titulo: string;
  objetivo: ObjetivoAnuncio;
  /** Verba total em R$, sem o imposto. */
  verba: number;
  dias: number;
  cidade: string;
  raioKm: number;
  estado: 'pausado' | 'ativo' | 'encerrado';
  campanhaId: string;
  conjuntoId: string;
  anuncioId: string;
  criadoEm: string;
  criadoPor: string;
  /** Primeira vez que foi ligado: o prazo conta daí. */
  ligadoEm: string | null;
  fim: string | null;
}

export interface PedidoAnuncio {
  objetivo: ObjetivoAnuncio;
  mediaId: string;
  nome: string;
  verba: number;
  dias: number;
  cidade: { chave: string; nome: string };
  raioKm: number;
}

export function validarPedido(p: PedidoAnuncio): string | null {
  if (p.objetivo !== 'engajamento' && p.objetivo !== 'whatsapp') return 'Escolha o objetivo.';
  if (!/^\d{5,30}$/.test(p.mediaId)) return 'Escolha um post já publicado no Instagram.';
  if (!Number.isInteger(p.dias) || p.dias < 1 || p.dias > 30) return 'Duração: de 1 a 30 dias.';
  if (!Number.isFinite(p.verba) || p.verba > VERBA_MAX || p.verba < DIA_MIN * p.dias) return `Verba total: pelo menos R$ ${DIA_MIN} por dia (R$ ${DIA_MIN * p.dias}) e até R$ ${VERBA_MAX}.`;
  if (!/^\d{1,20}$/.test(p.cidade.chave) || !p.cidade.nome) return 'Escolha a cidade na lista.';
  if (!Number.isInteger(p.raioKm) || p.raioKm < 17 || p.raioKm > 80) return 'Raio: de 17 a 80 km (limite da Meta).';
  return null;
}

type R<T> = ({ ok: true } & T) | { ok: false; erro: string };
type Json = Record<string, unknown>;

async function graph(token: string, caminho: string, o: { metodo?: 'POST' | 'DELETE'; corpo?: object; consulta?: Record<string, string> } = {}): Promise<R<{ json: Json }>> {
  try {
    const url = new URL(GRAPH + caminho);
    for (const [k, v] of Object.entries(o.consulta ?? {})) url.searchParams.set(k, v);
    const r = await fetch(url, {
      method: o.metodo ?? 'GET',
      headers: { authorization: `Bearer ${token}`, ...(o.corpo ? { 'content-type': 'application/json' } : {}) },
      ...(o.corpo ? { body: JSON.stringify(o.corpo) } : {}),
      signal: AbortSignal.timeout(30_000),
      cache: 'no-store',
    });
    const json = ((await r.json().catch(() => null)) ?? {}) as Json;
    const e = json.error as { message?: string; error_user_msg?: string; code?: number } | undefined;
    if (!r.ok || e) return { ok: false, erro: `A Meta recusou${e?.code ? ` (${e.code})` : ''}: ${(e?.error_user_msg || e?.message || `HTTP ${r.status}`).slice(0, 300)}` };
    return { ok: true, json };
  } catch {
    return { ok: false, erro: 'A Meta não respondeu. Tente de novo.' };
  }
}

const lista = (j: Json) => (j.data as Json[] | undefined) ?? [];

export interface ContasMeta {
  contas: NonNullable<ConfigAnuncios['conta']>[];
  paginas: NonNullable<ConfigAnuncios['pagina']>[];
}
/** Contas de anúncio ativas e Páginas com Instagram ligado a que o token dá acesso. */
export async function contasDoToken(token: string): Promise<R<ContasMeta>> {
  const [a, p] = await Promise.all([
    graph(token, '/me/adaccounts', { consulta: { fields: 'account_id,name,currency,account_status', limit: '100' } }),
    graph(token, '/me/accounts', { consulta: { fields: 'id,name,instagram_business_account{id}', limit: '100' } }),
  ]);
  if (!a.ok) return a;
  if (!p.ok) return p;
  return {
    ok: true,
    contas: lista(a.json).filter((c) => Number(c.account_status) === 1).map((c) => ({ id: String(c.account_id), nome: String(c.name ?? c.account_id), moeda: String(c.currency ?? '') })),
    paginas: lista(p.json).flatMap((x) => {
      const ig = (x.instagram_business_account as { id?: string } | undefined)?.id;
      return ig ? [{ id: String(x.id), nome: String(x.name ?? x.id), igId: String(ig) }] : [];
    }),
  };
}

export async function buscarCidades(token: string, q: string): Promise<R<{ cidades: { chave: string; nome: string }[] }>> {
  const r = await graph(token, '/search', { consulta: { type: 'adgeolocation', location_types: '["city"]', country_code: 'BR', q, limit: '8' } });
  return r.ok ? { ok: true, cidades: lista(r.json).filter((c) => c.country_code === 'BR').map((c) => ({ chave: String(c.key), nome: [c.name, c.region].filter(Boolean).join(', ') })) } : r;
}

const DIA_MS = 86_400_000;

/** Corpo de cada etapa. Verba em centavos, no conjunto, como total da campanha. */
export function corpos(p: PedidoAnuncio, cfg: { pagina: NonNullable<ConfigAnuncios['pagina']> }, agora = Date.now()) {
  const zap = p.objetivo === 'whatsapp';
  return {
    campanha: { name: p.nome, objective: 'OUTCOME_ENGAGEMENT', status: 'PAUSED', special_ad_categories: [], buying_type: 'AUCTION', is_adset_budget_sharing_enabled: false },
    conjunto: {
      name: p.nome,
      status: 'PAUSED',
      billing_event: 'IMPRESSIONS',
      bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
      destination_type: zap ? 'WHATSAPP' : 'ON_POST',
      optimization_goal: zap ? 'CONVERSATIONS' : 'POST_ENGAGEMENT',
      ...(zap ? { promoted_object: { page_id: cfg.pagina.id } } : {}),
      lifetime_budget: Math.round(p.verba * 100),
      start_time: new Date(agora).toISOString(),
      end_time: new Date(agora + p.dias * DIA_MS).toISOString(),
      targeting: {
        geo_locations: { cities: [{ key: p.cidade.chave, radius: p.raioKm, distance_unit: 'kilometer' }] },
        publisher_platforms: ['instagram'],
        // Sem isto a Meta pode mostrar fora do público escolhido.
        targeting_automation: { advantage_audience: 0 },
      },
    },
    criativo: {
      name: p.nome,
      object_id: cfg.pagina.id,
      instagram_user_id: cfg.pagina.igId,
      source_instagram_media_id: p.mediaId,
      ...(zap ? { call_to_action: { type: 'WHATSAPP_MESSAGE', value: { app_destination: 'WHATSAPP' } } } : {}),
    },
  };
}

/** Campanha, conjunto, criativo e anúncio, tudo pausado. Falhou no meio: apaga a campanha, para não sobrar pela metade. */
export async function criarNaMeta(token: string, cfg: { conta: NonNullable<ConfigAnuncios['conta']>; pagina: NonNullable<ConfigAnuncios['pagina']> }, p: PedidoAnuncio): Promise<R<{ campanhaId: string; conjuntoId: string; anuncioId: string }>> {
  const c = corpos(p, cfg);
  const ato = `/act_${cfg.conta.id}`;
  const criar = async (onde: string, corpo: object): Promise<R<{ id: string }>> => {
    const r = await graph(token, `${ato}/${onde}`, { metodo: 'POST', corpo });
    if (!r.ok) return r;
    return r.json.id ? { ok: true, id: String(r.json.id) } : { ok: false, erro: 'A Meta respondeu sem o código.' };
  };
  const campanha = await criar('campaigns', c.campanha);
  if (!campanha.ok) return campanha;
  const desfazer = async (erro: string) => {
    const d = await graph(token, `/${campanha.id}`, { metodo: 'DELETE' });
    return { ok: false as const, erro: d.ok ? erro : `${erro} Ficou uma campanha pausada no Gerenciador de Anúncios (${campanha.id}): ela não gasta, mas pode ser apagada lá.` };
  };
  const conjunto = await criar('adsets', { ...c.conjunto, campaign_id: campanha.id });
  if (!conjunto.ok) return desfazer(conjunto.erro);
  const criativo = await criar('adcreatives', c.criativo);
  if (!criativo.ok) return desfazer(criativo.erro);
  const anuncio = await criar('ads', { name: p.nome, adset_id: conjunto.id, creative: { creative_id: criativo.id }, status: 'PAUSED' });
  if (!anuncio.ok) return desfazer(anuncio.erro);
  return { ok: true, campanhaId: campanha.id, conjuntoId: conjunto.id, anuncioId: anuncio.id };
}

/**
 * Liga de baixo para cima, com a campanha por último: até ela, nada gasta. Na primeira vez o prazo é refeito a partir
 * de agora; ao retomar depois de uma pausa, continua o mesmo fim.
 */
export async function ligarNaMeta(token: string, a: Pick<Anuncio, 'campanhaId' | 'conjuntoId' | 'anuncioId' | 'dias' | 'fim'>, agora = Date.now()): Promise<R<{ fim: string }>> {
  const fim = a.fim ?? new Date(agora + a.dias * DIA_MS).toISOString();
  for (const [id, corpo] of [
    [a.conjuntoId, a.fim ? { status: 'ACTIVE' } : { status: 'ACTIVE', end_time: fim }],
    [a.anuncioId, { status: 'ACTIVE' }],
    [a.campanhaId, { status: 'ACTIVE' }],
  ] as const) {
    const r = await graph(token, `/${id}`, { metodo: 'POST', corpo });
    if (!r.ok) return r;
  }
  return { ok: true, fim };
}

/** Pausar a campanha para tudo o que está dentro dela. */
export async function pausarNaMeta(token: string, campanhaId: string): Promise<R<object>> {
  const r = await graph(token, `/${campanhaId}`, { metodo: 'POST', corpo: { status: 'PAUSED' } });
  return r.ok ? { ok: true } : r;
}

export interface NumerosAnuncio {
  situacao: string;
  gasto: number;
  alcance: number;
  conversas: number;
  engajamentos: number;
}
/** Situação e números de agora, numa chamada só. Campanha apagada na Meta simplesmente não volta. */
export async function numerosDaMeta(token: string, campanhas: string[]): Promise<R<{ porCampanha: Record<string, NumerosAnuncio> }>> {
  if (!campanhas.length) return { ok: true, porCampanha: {} };
  const r = await graph(token, '/', { consulta: { ids: campanhas.slice(0, 25).join(','), fields: 'effective_status,insights.date_preset(maximum){spend,reach,actions}' } });
  if (!r.ok) return r;
  const acao = (i: Json | undefined, tipo: string) => Number((i?.actions as { action_type: string; value: string }[] | undefined)?.find((x) => x.action_type === tipo)?.value ?? 0);
  return {
    ok: true,
    porCampanha: Object.fromEntries(
      Object.entries(r.json).map(([id, v]) => {
        const i = lista(((v as Json).insights as Json | undefined) ?? {})[0];
        return [id, { situacao: String((v as Json).effective_status ?? ''), gasto: Number(i?.spend ?? 0), alcance: Number(i?.reach ?? 0), conversas: acao(i, 'onsite_conversion.messaging_conversation_started_7d'), engajamentos: acao(i, 'post_engagement') }];
      }),
    ),
  };
}
