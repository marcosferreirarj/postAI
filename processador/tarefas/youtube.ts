/**
 * Envia ao YouTube 1 item com `ytEstado` pendente (ou enviando com trava vencida). O agendamento é do próprio
 * YouTube (privado + publishAt). A URI da sessão retomável fica no item: numa nova tentativa, a sessão diz se
 * o vídeo já chegou, e o mesmo vídeo nunca sobe duas vezes.
 * Depois, define a thumbnail da IA (`ytCapaEstado` pendente) dos vídeos que já terminaram de processar.
 */
import { decifrar } from '../../lib/cripto.ts';
import { acaoThumbnail, capaAguardando, capaDoReel } from '../../lib/capa.ts';
import { MAX_TENTATIVAS } from '../../lib/pipeline.ts';
import type { Item, Perfil } from '../../lib/tipos.ts';
import { apagarVideo, consultarEnvio, definirThumbnail, enviarBytes, iniciarEnvio, metadadosShort, processamento, tokenDeAcesso } from '../../lib/youtube.ts';
import { alertar, avisar } from '../alerta.ts';
import { amb } from '../ambiente.ts';
import { chavesYoutube } from '../chaves.ts';
import { agoraIso, db } from '../firestore.ts';
import { baixarArquivo } from '../midia.ts';
import { lerPerfil } from '../perfil.ts';

const TRAVA_MS = 30 * 60_000;
const col = () => db().collection('itens');

async function travar(id: string): Promise<Item | null> {
  return db().runTransaction(async (t) => {
    const ref = col().doc(id);
    const d = await t.get(ref);
    if (!d.exists) return null;
    const item = { ...(d.data() as Item), id };
    const vencida = !item.ytTravaAte || item.ytTravaAte < agoraIso();
    if (!(item.ytEstado === 'pendente' || (item.ytEstado === 'enviando' && vencida))) return null;
    t.update(ref, { ytEstado: 'enviando', ytTravaAte: new Date(Date.now() + TRAVA_MS).toISOString() });
    return item;
  });
}

async function enviarItem(item: Item, token: string): Promise<string> {
  const arq = item.arquivos.find((a) => a.tipo === 'video');
  if (!arq) throw new Error('Item sem vídeo para o YouTube.');
  const bytes = await baixarArquivo(arq.chave);
  let sessao = item.ytSessao ?? null;
  let inicio = 0;
  if (sessao) {
    const c = await consultarEnvio(sessao, token, bytes.length);
    if (!c.ok) throw new Error(c.erro);
    if ('videoId' in c.situacao) return c.situacao.videoId;
    if ('vencida' in c.situacao) sessao = null;
    else inicio = c.situacao.recebidos;
  }
  if (!sessao) {
    const n = await iniciarEnvio(token, metadadosShort(item, new Date()), bytes.length, arq.mime);
    if (!n.ok) throw new Error(n.erro);
    sessao = n.sessao;
    await col().doc(item.id).update({ ytSessao: sessao });
  }
  const e = await enviarBytes(sessao, token, bytes, arq.mime, inicio);
  if (!e.ok) throw new Error(e.erro);
  return e.videoId;
}

async function token(perfil: Perfil): Promise<string> {
  const yt = await chavesYoutube();
  const t = await tokenDeAcesso(decifrar(perfil.ytRefreshCifrado, amb('POSTAI_CHAVE_CRIPTO')), yt.id, yt.segredo);
  if (!t.ok) throw new Error(t.erro);
  return t.token;
}

export async function youtube(): Promise<string> {
  const perfil = await lerPerfil();
  if (!perfil.ytRefreshCifrado) return 'sem YouTube conectado (Configurações)';
  return `${await enviar(perfil)}; ${await definirCapas(perfil)}`;
}

async function enviar(perfil: Perfil): Promise<string> {
  const candidatos = (await col().where('ytEstado', 'in', ['pendente', 'enviando']).limit(20).get()).docs.map((d) => d.id);
  for (const id of candidatos) {
    const item = await travar(id);
    if (!item) continue;
    try {
      const videoId = await enviarItem(item, await token(perfil));
      // Grava antes de qualquer outra coisa: daqui em diante, nunca enviar de novo. Vídeo novo (inclusive reagendado) pede a thumbnail de novo.
      await col().doc(id).update({ ytEstado: 'enviado', ytVideoId: videoId, ytSessao: null, ytTravaAte: null, ytTentativas: 0, ytErro: null, ...(item.capaIa ? { ytCapaEstado: 'pendente', ytCapaTentativas: 0 } : {}) });
      const agenda = metadadosShort(item, new Date()).status.publishAt;
      await avisar(`Item ${id} enviado ao YouTube${agenda ? `, publica em ${new Date(agenda).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : ''}: https://youtube.com/shorts/${videoId}`);
      return `item ${id}: no YouTube (${videoId})`;
    } catch (e) {
      const erro = String(e instanceof Error ? e.message : e).slice(0, 500);
      const tentativas = (item.ytTentativas ?? 0) + 1;
      const final = tentativas >= MAX_TENTATIVAS;
      await col().doc(id).update({ ytEstado: final ? 'erro' : 'pendente', ytTravaAte: null, ytTentativas: tentativas, ytErro: erro });
      if (final) await alertar(`Item ${id} não subiu no YouTube depois de ${tentativas} tentativas: ${erro}`, id);
      return `item ${id}: YouTube falha ${tentativas}/${MAX_TENTATIVAS}: ${erro}`;
    }
  }
  return 'nada a enviar ao YouTube';
}

/** Thumbnail da IA: espera a capa existir e o YouTube terminar de processar o vídeo; 1 por rodada. */
async function definirCapas(perfil: Perfil): Promise<string> {
  const itens = (await col().where('ytCapaEstado', '==', 'pendente').limit(10).get()).docs.map((d) => ({ ...(d.data() as Item), id: d.id }));
  for (const item of itens) {
    // Reagendado: o vídeo sobe de novo e a thumbnail volta a pendente.
    if (item.ytEstado !== 'enviado' || !item.ytVideoId || capaAguardando(item)) continue;
    const capa = capaDoReel(item);
    if (!capa) {
      await col().doc(item.id).update({ ytCapaEstado: 'erro' });
      continue;
    }
    const tentativas = item.ytCapaTentativas ?? 0;
    try {
      const t = await token(perfil);
      const p = await processamento(t, item.ytVideoId);
      if (!p.ok) throw new Error(p.erro);
      const acao = acaoThumbnail(p.status, tentativas);
      if (acao === 'aguardar') {
        await col().doc(item.id).update({ ytCapaTentativas: tentativas + 1 });
        return `item ${item.id}: thumbnail esperando o YouTube processar (${p.status})`;
      }
      if (acao === 'desistir') throw new Error(p.status === null ? 'o vídeo não está mais no YouTube' : `processamento do YouTube em ${p.status}`);
      const d = await definirThumbnail(t, item.ytVideoId, await baixarArquivo(capa.chave));
      if (!d.ok) throw new Error(d.erro);
      await col().doc(item.id).update({ ytCapaEstado: 'definida', ytCapaTentativas: 0 });
      return `item ${item.id}: thumbnail definida`;
    } catch (e) {
      const erro = String(e instanceof Error ? e.message : e).slice(0, 300);
      // Erro de rede/cota conta como uma verificação; a desistência e o 403 (canal sem verificação) param na hora.
      const final = acaoThumbnail('processing', tentativas) === 'desistir' || /HTTP 403|não está mais|processamento do YouTube/.test(erro);
      await col().doc(item.id).update({ ytCapaEstado: final ? 'erro' : 'pendente', ytCapaTentativas: tentativas + 1 });
      if (final) await alertar(`Item ${item.id}: a thumbnail do YouTube não foi definida (${erro}). O Short fica com o quadro automático.`, item.id);
      return `item ${item.id}: thumbnail falhou: ${erro}`;
    }
  }
  return 'nenhuma thumbnail a definir';
}

/** Apaga um Short agendado no YouTube (veto pelo WhatsApp). Devolve o texto para a resposta; nunca lança. */
export async function apagarDoYoutube(id: string | null): Promise<string> {
  if (!id) return '';
  try {
    const perfil = await lerPerfil();
    const r = await apagarVideo(await token(perfil), id);
    return r.ok ? ' O vídeo agendado no YouTube foi apagado.' : ` Não consegui apagar o vídeo no YouTube (${r.erro}); apague em studio.youtube.com.`;
  } catch (e) {
    return ` Não consegui apagar o vídeo no YouTube (${String(e instanceof Error ? e.message : e).slice(0, 120)}).`;
  }
}
