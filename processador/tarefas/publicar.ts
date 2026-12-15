/**
 * Publica 1 item APROVADO (ou PUBLICANDO com trava vencida). A trava de 15 min e o `igMediaId`
 * gravado logo após o media_publish garantem uma publicação só, mesmo com a tarefa rodando de novo.
 */
import { limitesDe } from '../../lib/bancoMarca.ts';
import { decifrar } from '../../lib/cripto.ts';
import { capaAguardando, capaDoReel } from '../../lib/capa.ts';
import { PRINCIPAL } from '../../lib/clientes.ts';
import { MAX_TENTATIVAS } from '../../lib/pipeline.ts';
import { destinosDe, type Item } from '../../lib/tipos.ts';
import { alertar, avisar } from '../alerta.ts';
import { amb } from '../ambiente.ts';
import { agoraIso, db, marcaAtual } from '../firestore.ts';
import { acaoContainerAnterior, criarContainer, limite, midiaComLegenda, paramsDoItem, publicar as publicarMidia, statusContainer } from '../instagram.ts';
import { linkPublico } from '../midia.ts';
import { lerPerfil } from '../perfil.ts';

const TRAVA_MS = 15 * 60_000;
const LINK_S = 2 * 3600;
const col = () => db().collection('itens');
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Pega o item e trava, numa transação. `null` se outro já pegou. */
async function travar(id: string): Promise<Item | null> {
  return db().runTransaction(async (t) => {
    const ref = col().doc(id);
    const d = await t.get(ref);
    const item = { ...(d.data() as Item), id };
    const vencida = !item.travaPublicacaoAte || item.travaPublicacaoAte < agoraIso();
    if (!(item.status === 'APROVADO' || (item.status === 'PUBLICANDO' && vencida))) return null;
    t.update(ref, { status: 'PUBLICANDO', travaPublicacaoAte: new Date(Date.now() + TRAVA_MS).toISOString(), atualizadoEm: agoraIso() });
    return item;
  });
}

/** A Meta ainda processa a mídia: o item volta a esperar a próxima rodada sem contar tentativa. */
class AindaProcessando extends Error {}
/** Quanto a Meta pode levar processando antes de contar como falha. */
const PROCESSAMENTO_MAX_MS = 30 * 60_000;

/** Confere os containers por até 60 s (o laço do processador é serial: não pode ficar preso aqui). */
async function aguardarContainers(ids: string[], token: string): Promise<void> {
  const limiteMs = Date.now() + 60_000;
  const pendentes = new Set(ids);
  while (pendentes.size) {
    for (const id of [...pendentes]) {
      const s = await statusContainer(id, token);
      if (!s.ok) throw new Error(s.erro);
      if (s.status === 'FINISHED') pendentes.delete(id);
      else if (s.status === 'ERROR' || s.status === 'EXPIRED') throw new Error(`Container ${id} em ${s.status}.`);
    }
    if (!pendentes.size) return;
    if (Date.now() > limiteMs) throw new AindaProcessando('A Meta ainda não terminou de processar a mídia.');
    await espera(15_000);
  }
}

/** Publica um container. */
async function publicarContainer(igId: string, token: string, id: string): Promise<string> {
  const p = await publicarMidia(igId, token, id);
  if (!p.ok) throw new Error(p.erro);
  return p.id;
}

async function publicarItem(item: Item, igId: string, token: string): Promise<string> {
  // Tentativa anterior criou o container: o media_publish pode ter dado certo sem a resposta chegar.
  if (item.igContainerId) {
    const s = await statusContainer(item.igContainerId, token);
    if (!s.ok) throw new Error(s.erro);
    const acao = acaoContainerAnterior(s.status);
    if (acao === 'ja_publicado') {
      const m = await midiaComLegenda(igId, token, item.legenda);
      if (!m.ok) throw new Error(m.erro);
      if (!m.id) throw new Error(`Container ${item.igContainerId} já publicado, mas a mídia não foi achada; confira no Instagram.`);
      return m.id;
    }
    if (acao === 'publicar') {
      await aguardarContainers([item.igContainerId], token);
      return publicarContainer(igId, token, item.igContainerId);
    }
  }
  const q = await limite(igId, token);
  if (!q.ok) throw new Error(q.erro);
  if (q.usado >= q.total) throw new Error(`Limite de publicações da Meta atingido (${q.usado}/${q.total} em 24 h).`);
  const midias = item.formato.startsWith('reel') ? item.arquivos.filter((a) => a.tipo === 'video') : item.arquivos.filter((a) => a.tipo === 'imagem');
  if (!midias.length) throw new Error('Item sem arquivo para publicar.');
  // Link assinado direto da chave do item: a Meta baixa pelo Worker durante as 2 h.
  const urls = await Promise.all(midias.map((a) => linkPublico(a.chave, LINK_S)));
  const capa = capaDoReel(item);
  const { filhos, pai } = paramsDoItem(item, urls, capa ? await linkPublico(capa.chave, LINK_S) : undefined);
  const idsFilhos: string[] = [];
  for (const f of filhos) {
    const c = await criarContainer(igId, token, f);
    if (!c.ok) throw new Error(c.erro);
    idsFilhos.push(c.id);
  }
  if (idsFilhos.length) pai.children = idsFilhos.join(',');
  const c = await criarContainer(igId, token, pai);
  if (!c.ok) throw new Error(c.erro);
  await col().doc(item.id).update({ igContainerId: c.id, igContainerEm: agoraIso() });
  await aguardarContainers([...idsFilhos, c.id], token);
  return publicarContainer(igId, token, c.id);
}

/** AGENDADO com a hora vencida vira APROVADO. `agendadoPara` volta a null: a consulta só lê os vencidos. */
async function liberarAgendados(): Promise<void> {
  const vencidos = await col().where('agendadoPara', '<=', agoraIso()).get();
  for (const d of vencidos.docs) {
    await db().runTransaction(async (t) => {
      const atual = await t.get(d.ref);
      if (atual.get('status') === 'AGENDADO') t.update(d.ref, { status: 'APROVADO', agendadoPara: null, atualizadoEm: agoraIso() });
    });
  }
}

/**
 * Item sem Instagram: PUBLICADO quando todos os destinos fizeram a parte deles (a tarefa `youtube` envia e o YouTube
 * publica na hora agendada; a tarefa `tiktok` entrega o rascunho na hora de publicar).
 */
async function fecharSemInstagram(itens: Item[]): Promise<void> {
  for (const i of itens) {
    const ds = destinosDe(i);
    if ((ds.includes('youtube') && i.ytEstado !== 'enviado') || (ds.includes('tiktok') && i.tkEstado !== 'entregue')) continue;
    await db().runTransaction(async (t) => {
      const ref = col().doc(i.id);
      if ((await t.get(ref)).get('status') === 'APROVADO') t.update(ref, { status: 'PUBLICADO', publicadoEm: agoraIso(), atualizadoEm: agoraIso() });
    });
  }
}

export async function publicar(): Promise<string> {
  const perfil = await lerPerfil();
  await liberarAgendados();
  const todos = (await col().where('status', 'in', ['APROVADO', 'PUBLICANDO']).limit(50).get()).docs.map((d) => ({ ...(d.data() as Item), id: d.id }));
  await fecharSemInstagram(todos.filter((i) => !destinosDe(i).includes('instagram')));
  // Capa da IA ainda gerando: espera (a Meta só aceita a capa na criação do post).
  const candidatos = todos.filter((i) => destinosDe(i).includes('instagram') && !capaAguardando(i)).sort((a, b) => a.atualizadoEm.localeCompare(b.atualizadoEm));
  if (!candidatos.length) return 'nada a publicar';
  if (!perfil.tokenCifrado || !perfil.igUserId) {
    if (!limitesDe(db())) return 'sem token da Meta (Configurações)';
    // Cliente sem Instagram conectado: o item sai da fila (cada rodada relê a fila de todos) e volta pelo "Tentar de novo".
    for (const c of candidatos) await col().doc(c.id).update({ status: 'ERRO', erro: 'Instagram não conectado. Conecte em Configurações › Instagram e toque em "Tentar de novo".', atualizadoEm: agoraIso() });
    await alertar(`${candidatos.length} post(s) não publicados: o Instagram não está conectado.`, undefined, { link: '/configuracoes' });
    return 'sem token da Meta: itens em ERRO';
  }
  for (const c of candidatos) {
    const item = await travar(c.id);
    if (!item) continue;
    if (item.igMediaId) {
      await col().doc(item.id).update({ status: 'PUBLICADO', travaPublicacaoAte: null, atualizadoEm: agoraIso() });
      return `item ${item.id}: já publicado (${item.igMediaId})`;
    }
    try {
      const mediaId = await publicarItem(item, perfil.igUserId, decifrar(perfil.tokenCifrado, amb('POSTAI_CHAVE_CRIPTO')));
      // Grava antes de qualquer outra coisa: daqui em diante, nunca publicar de novo.
      await col().doc(item.id).update({ igMediaId: mediaId, publicadoEm: agoraIso(), status: 'PUBLICADO', travaPublicacaoAte: null, tentativas: 0, erro: null, atualizadoEm: agoraIso() });
      // Cliente com regra "comente QUERO": o post novo entra já na próxima leitura de comentários, e não em até 6 h.
      if (marcaAtual() !== PRINCIPAL) await db().doc('sistema/comentarios').set({ listaEm: null }, { merge: true });
      await avisar(`Item ${item.id} publicado no Instagram.`);
      return `item ${item.id}: publicado (${mediaId})`;
    } catch (e) {
      // Sem `igContainerEm` (container desta rodada ou item antigo): conta do agora.
      if (e instanceof AindaProcessando && Date.now() - Date.parse(item.igContainerEm ?? agoraIso()) < PROCESSAMENTO_MAX_MS) {
        await col().doc(item.id).update({ status: 'APROVADO', travaPublicacaoAte: null, atualizadoEm: agoraIso() });
        return `item ${item.id}: a Meta ainda processa; confere na próxima rodada`;
      }
      const erro = String(e instanceof Error ? e.message : e).slice(0, 500);
      const tentativas = item.tentativas + 1;
      const final = tentativas >= MAX_TENTATIVAS;
      await col().doc(item.id).update({ status: final ? 'ERRO' : 'APROVADO', travaPublicacaoAte: null, tentativas, erro, atualizadoEm: agoraIso() });
      if (final) await alertar(`Item ${item.id} não publicou depois de ${tentativas} tentativas: ${erro}`, item.id);
      return `item ${item.id}: falha ${tentativas}/${MAX_TENTATIVAS}: ${erro}`;
    }
  }
  return 'nada a publicar';
}
