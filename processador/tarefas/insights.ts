/** Métricas das publicações dos últimos 30 dias → `insights/<item>_<AAAA-MM-DD>` (alimenta roteiro e rubrica). */
import { fecharExperimento } from '../experimentos.ts';
import { decifrar } from '../../lib/cripto.ts';
import type { Item, Perfil } from '../../lib/tipos.ts';
import { estatisticas, tokenDeAcesso } from '../../lib/youtube.ts';
import { alertar } from '../alerta.ts';
import { amb } from '../ambiente.ts';
import { chavesYoutube } from '../chaves.ts';
import { agoraIso, db } from '../firestore.ts';
import { alcanceTotal, insightsDaMidia, onlineDaConta, serieDaConta } from '../instagram.ts';
import { lerPerfil } from '../perfil.ts';

const hojeSp = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

/** Visualizações, curtidas e comentários dos Shorts dos últimos 30 dias → `insights/<item>_yt_<AAAA-MM-DD>`. */
async function insightsYoutube(perfil: Perfil): Promise<string> {
  if (!perfil.ytRefreshCifrado) return 'sem YouTube';
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const itens = (await db().collection('itens').where('ytEstado', '==', 'enviado').get()).docs
    .map((d) => ({ ...(d.data() as Item), id: d.id }))
    .filter((i) => i.ytVideoId && i.atualizadoEm >= desde);
  if (!itens.length) return 'YouTube: 0 vídeos';
  const yt = await chavesYoutube();
  const t = await tokenDeAcesso(decifrar(perfil.ytRefreshCifrado, amb('POSTAI_CHAVE_CRIPTO')), yt.id, yt.segredo);
  const r = t.ok ? await estatisticas(t.token, itens.map((i) => i.ytVideoId!)) : t;
  if (!r.ok) {
    await alertar(`Estatísticas do YouTube não coletadas: ${r.erro}`);
    return `YouTube: ${r.erro}`;
  }
  for (const i of itens) {
    const m = r.porId[i.ytVideoId!];
    // `item` próprio: o snapshot do YouTube não substitui o do Instagram no resumo do roteiro.
    if (m) await db().doc(`insights/${i.id}_yt_${hojeSp()}`).set({ item: `${i.id}_yt`, videoId: i.ytVideoId, formato: 'youtube_short', legenda: i.legenda.slice(0, 200), coletadoEm: agoraIso(), ...m });
  }
  return `YouTube: ${Object.keys(r.porId).length}/${itens.length} vídeos`;
}

export async function insights(): Promise<string> {
  const perfil = await lerPerfil();
  const yt = await insightsYoutube(perfil);
  const ig = await insightsInstagram(perfil);
  return `${ig}; ${yt}; ${await fecharExperimento()}`;
}

async function insightsInstagram(perfil: Perfil): Promise<string> {
  if (!perfil.tokenCifrado) return 'sem token da Meta';
  const token = decifrar(perfil.tokenCifrado, amb('POSTAI_CHAVE_CRIPTO'));
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const itens = (await db().collection('itens').where('status', '==', 'PUBLICADO').get()).docs
    .map((d) => ({ ...(d.data() as Item), id: d.id }))
    .filter((i) => i.igMediaId && (i.publicadoEm ?? '') >= desde);
  const erros: string[] = [];
  let ok = 0;
  for (const i of itens) {
    const r = await insightsDaMidia(i.igMediaId!, token, i.formato.startsWith('reel'));
    if (!r.ok) {
      erros.push(`item ${i.id}: ${r.erro}`);
      continue;
    }
    await db().doc(`insights/${i.id}_${hojeSp()}`).set({
      item: i.id, mediaId: i.igMediaId, formato: i.formato, legenda: i.legenda.slice(0, 200), publicadoEm: i.publicadoEm, coletadoEm: agoraIso(), ...r.metricas,
    });
    // Cópia no item: a tela de Métricas lê só os itens, sem varrer as fotos diárias. A primeira coleta com ≥ 72 h de
    // publicado fica guardada (coleta diária: janela real de 72 a 96 h, a mesma para todos): comparação justa.
    const idadeH = (Date.now() - Date.parse(i.publicadoEm!)) / 3_600_000;
    await db().doc(`itens/${i.id}`).update({ metricas: r.metricas, ...(!i.metricas72h && idadeH >= 72 ? { metricas72h: r.metricas, metricas72hEm: agoraIso() } : {}) });
    ok++;
  }
  if (erros.length && !ok) await alertar(`Insights não coletados (confira a permissão instagram_business_manage_insights): ${erros[0]}`);
  const conta = await insightsDaConta(perfil.igUserId, token);
  return `${ok}/${itens.length} publicações${erros.length ? `; erros: ${erros.join(' | ').slice(0, 300)}` : ''}; ${conta}`;
}

/** Números da conta → `insightsConta/atual` (alcance por dia e por janela, seguidores novos, horários online). */
async function insightsDaConta(igId: string, token: string): Promise<string> {
  const agora = Date.now();
  const ha = (dias: number) => new Date(agora - dias * 86_400_000);
  const [serie, seguidores, online, a7, a7ant, a30, a30ant] = await Promise.all([
    serieDaConta(igId, token, 'reach', ha(30), ha(0)),
    serieDaConta(igId, token, 'follower_count', ha(30), ha(0)),
    onlineDaConta(igId, token, ha(30), ha(0)),
    alcanceTotal(igId, token, ha(7), ha(0)),
    alcanceTotal(igId, token, ha(14), ha(7)),
    alcanceTotal(igId, token, ha(30), ha(0)),
    alcanceTotal(igId, token, ha(60), ha(30)),
  ]);
  if (!serie.ok) return `conta: ${serie.erro}`;
  const janelas = { 7: a7, '7ant': a7ant, 30: a30, '30ant': a30ant };
  const alcanceJanela = Object.fromEntries(Object.entries(janelas).flatMap(([k, r]) => (r.ok ? [[k, r.valor]] : [])));
  // follower_count e online_followers faltam em conta com menos de 100 seguidores: a tela mostra "sem dados".
  await db().doc('insightsConta/atual').set({
    coletadoEm: agoraIso(),
    alcanceDia: serie.porDia,
    alcanceJanela,
    ...(seguidores.ok ? { seguidoresDia: seguidores.porDia } : {}),
    ...(online.ok && online.grade ? { online: online.grade } : {}),
  });
  const faltas = [!seguidores.ok && 'seguidores', !(online.ok && online.grade) && 'horários', ...Object.entries(janelas).filter(([, r]) => !r.ok).map(([k]) => `janela ${k}`)].filter(Boolean);
  return `conta: ${Object.keys(serie.porDia).length} dias${faltas.length ? `; sem ${faltas.join(', ')}` : ''}`;
}
