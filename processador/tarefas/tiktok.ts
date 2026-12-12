/**
 * Manda ao TikTok, como rascunho, 1 item com `tkEstado` pendente cuja hora de publicar chegou (o TikTok não agenda).
 * Depois confere os `processando` até o rascunho chegar à caixa do app e manda a legenda no WhatsApp (a API não leva legenda).
 * O `tkPublishId` fica no item antes dos bytes: numa nova tentativa, a situação dele diz se o rascunho já chegou.
 */
import { cifrar, decifrar } from '../../lib/cripto.ts';
import { MAX_TENTATIVAS } from '../../lib/pipeline.ts';
import type { Item } from '../../lib/tipos.ts';
import { enviarPartes, horaDoTiktok, iniciarRascunho, lerSituacao, renovar, situacao } from '../../lib/tiktok.ts';
import { alertar, avisar } from '../alerta.ts';
import { amb } from '../ambiente.ts';
import { chavesTiktok } from '../chaves.ts';
import { agoraIso, db } from '../firestore.ts';
import { baixarArquivo } from '../midia.ts';
import { lerPerfil } from '../perfil.ts';

const MIN = 60_000;
/** Trava do envio e prazo do processamento no TikTok. */
const TRAVA_MS = 30 * MIN;
/** Limite de 5 rascunhos pendentes: tenta de novo depois disso. */
const ESPERA_LIMITE_MS = 60 * MIN;
const col = () => db().collection('itens');
const daqui = (ms: number) => new Date(Date.now() + ms).toISOString();

let acesso: { token: string; venceEm: number } | null = null;

/**
 * Token de acesso (vale 2 h). Renovar troca o refresh: o novo é gravado antes de o token ser usado, e só se o painel
 * não reconectou no meio (aí o refresh do painel vale). `forcar` renova mesmo com o token em memória válido.
 */
export async function acessoTiktok(forcar = false): Promise<string> {
  if (!forcar && acesso && acesso.venceEm - 5 * MIN > Date.now()) return acesso.token;
  const chave = amb('POSTAI_CHAVE_CRIPTO');
  const ref = db().doc('config/perfil');
  const cifrado = ((await ref.get()).get('tkRefreshCifrado') as string | undefined) ?? '';
  if (!cifrado) throw new Error('TikTok não conectado.');
  const tk = await chavesTiktok();
  const t = await renovar(decifrar(cifrado, chave), tk.chave, tk.segredo);
  if (!t.ok) throw new Error(t.erro);
  await db().runTransaction(async (tx) => {
    if ((await tx.get(ref)).get('tkRefreshCifrado') === cifrado) tx.update(ref, { tkRefreshCifrado: cifrar(t.refresh, chave), tkRefreshVenceEm: t.refreshVenceEm });
  });
  acesso = { token: t.acesso, venceEm: t.acessoVenceEm };
  return t.acesso;
}

async function travar(id: string): Promise<Item | null> {
  return db().runTransaction(async (t) => {
    const ref = col().doc(id);
    const d = await t.get(ref);
    if (!d.exists) return null;
    const item = { ...(d.data() as Item), id };
    const livre = !item.tkTravaAte || item.tkTravaAte < agoraIso();
    if (!(item.tkEstado === 'pendente' || item.tkEstado === 'enviando') || !livre || !horaDoTiktok(item.status)) return null;
    t.update(ref, { tkEstado: 'enviando', tkTravaAte: daqui(TRAVA_MS) });
    return item;
  });
}

async function entregue(item: Item): Promise<string> {
  await col().doc(item.id).update({ tkEstado: 'entregue', tkTravaAte: null, tkTentativas: 0, tkErro: null });
  const ia = item.feitoComIa !== false ? ', ligue "Conteúdo gerado por IA"' : '';
  await avisar(`Item ${item.id} chegou como rascunho no TikTok. Abra a notificação no app, cole a legenda abaixo${ia} e publique.`);
  if (item.legenda.trim()) await avisar(item.legenda);
  return `item ${item.id}: rascunho entregue no TikTok`;
}

async function falhar(item: Item, e: unknown): Promise<string> {
  const erro = String(e instanceof Error ? e.message : e).slice(0, 500);
  const tentativas = (item.tkTentativas ?? 0) + 1;
  const final = tentativas >= MAX_TENTATIVAS;
  // `tkPublishId` fica: a próxima tentativa confere se aquele rascunho chegou antes de mandar outro.
  await col().doc(item.id).update({ tkEstado: final ? 'erro' : 'pendente', tkTravaAte: null, tkTentativas: tentativas, tkErro: erro });
  if (final) await alertar(`Item ${item.id} não chegou ao TikTok depois de ${tentativas} tentativas: ${erro}`, item.id);
  return `item ${item.id}: TikTok falha ${tentativas}/${MAX_TENTATIVAS}: ${erro}`;
}

async function enviarItem(item: Item): Promise<string> {
  const token = await acessoTiktok();
  // A tentativa anterior caiu depois de abrir o envio: se o rascunho já chegou, não manda outro.
  if (item.tkPublishId) {
    const s = await situacao(token, item.tkPublishId);
    if (s.ok && lerSituacao(s.status) === 'entregue') return entregue(item);
  }
  const arq = item.arquivos.find((a) => a.tipo === 'video');
  if (!arq) throw new Error('Item sem vídeo para o TikTok.');
  const bytes = await baixarArquivo(arq.chave);
  const n = await iniciarRascunho(token, bytes.length);
  if (!n.ok) {
    if (!('limite' in n)) throw new Error(n.erro);
    // Não conta como falha: espera você abrir os rascunhos; avisa uma vez.
    await col().doc(item.id).update({ tkEstado: 'pendente', tkTravaAte: daqui(ESPERA_LIMITE_MS), tkErro: n.erro });
    if (item.tkErro !== n.erro) await alertar(`Item ${item.id}: ${n.erro}`, item.id);
    return `item ${item.id}: limite de rascunhos do TikTok`;
  }
  await col().doc(item.id).update({ tkPublishId: n.publishId });
  const e = await enviarPartes(n.uploadUrl, bytes, arq.mime);
  if (!e.ok) throw new Error(e.erro);
  await col().doc(item.id).update({ tkEstado: 'processando', tkTravaAte: daqui(TRAVA_MS) });
  return `item ${item.id}: no TikTok, processando`;
}

async function enviar(): Promise<string> {
  const candidatos = (await col().where('tkEstado', 'in', ['pendente', 'enviando']).limit(20).get()).docs
    .filter((d) => horaDoTiktok(d.get('status') as string))
    .map((d) => d.id);
  for (const id of candidatos) {
    const item = await travar(id);
    if (!item) continue;
    try {
      return await enviarItem(item);
    } catch (e) {
      return falhar(item, e);
    }
  }
  return 'nada a enviar ao TikTok';
}

/** `processando` → `entregue` quando o TikTok põe o rascunho na caixa; recusa ou demora demais conta como falha. */
async function conferir(): Promise<string> {
  const itens = (await col().where('tkEstado', '==', 'processando').limit(10).get()).docs.map((d) => ({ ...(d.data() as Item), id: d.id }));
  const feitos: string[] = [];
  for (const item of itens) {
    try {
      const s = await situacao(await acessoTiktok(), item.tkPublishId ?? '');
      if (!s.ok) throw new Error(s.erro);
      const r = lerSituacao(s.status);
      if (r === 'entregue') feitos.push(await entregue(item));
      else if (r === 'falhou') feitos.push(await falhar(item, `TikTok recusou o vídeo: ${s.motivo || s.status}`));
      else if (item.tkTravaAte && item.tkTravaAte < agoraIso()) feitos.push(await falhar(item, `TikTok ainda processando depois de ${TRAVA_MS / MIN} min`));
    } catch (e) {
      // Rede ou token: tenta conferir de novo na próxima rodada, até o prazo.
      if (item.tkTravaAte && item.tkTravaAte < agoraIso()) feitos.push(await falhar(item, e));
    }
  }
  return feitos.join('; ') || 'nada processando no TikTok';
}

export async function tiktok(): Promise<string> {
  if (!(await lerPerfil()).tkRefreshCifrado) return 'sem TikTok conectado (Configurações)';
  return `${await conferir()}; ${await enviar()}`;
}
