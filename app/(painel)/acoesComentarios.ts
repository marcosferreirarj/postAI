'use server';

/**
 * Server Actions dos comentários. O painel nunca fala com a Meta: grava o pedido no comentário e liga
 * `sistema/comentarios.pedidos`; o processador executa na próxima rodada (até 2 minutos).
 */

import { revalidatePath } from 'next/cache';
import { dbAdmin } from '@/lib/firebase/admin';
import { exigirSessao } from '@/lib/firebase/sessao';
import { conferirResposta, type Comentario } from '@/lib/comentarios';
import { comGastoPainel, lerAutonomiaCache, lerPerfil } from '@/lib/dados';
import { lerChaves } from '@/lib/chavesPainel';
import { MODELOS, gerarJson, usarChaveGemini } from '@/processador/gemini';
import { SCHEMA_RESPOSTA, promptResposta } from '@/processador/prompts';

type R<T = object> = ({ ok: true; msg?: string } & T) | { ok: false; erro: string };

usarChaveGemini(async () => (await lerChaves()).gemini?.chave);

const ID = /^[0-9]{5,30}$/;

async function ler(id: string): Promise<Comentario | null> {
  if (!ID.test(id)) return null;
  const d = await dbAdmin().collection('comentarios').doc(id).get();
  return d.exists ? (d.data() as Comentario) : null;
}

const pedir = () => dbAdmin().doc('sistema/comentarios').set({ pedidos: true }, { merge: true });

/** Gera uma sugestão (≈ R$ 0,02, conta na categoria "respostas"). Não publica. */
export async function sugerirResposta(id: string): Promise<R<{ texto: string }>> {
  await exigirSessao();
  const c = await ler(id);
  if (!c) return { ok: false, erro: 'Comentário não encontrado.' };
  const [cfg, perfil, item] = await Promise.all([lerAutonomiaCache(), lerPerfil(), dbAdmin().collection('itens').doc(c.item).get()]);
  const r = await comGastoPainel(
    0.02,
    'resposta',
    MODELOS.texto,
    () => gerarJson<{ resposta: string }>(promptResposta({ comentario: c.texto, autor: c.autor, legendaPost: String(item.get('legenda') ?? ''), maxCaracteres: cfg.respostas.maxCaracteres, proibidas: cfg.respostas.proibidas }, perfil), SCHEMA_RESPOSTA),
    { item: c.item, categoria: 'respostas' },
  );
  if (!r.ok) return r;
  const texto = String(r.dados.resposta ?? '').trim();
  await dbAdmin().collection('comentarios').doc(id).update({ resposta: { texto, origem: 'sugestao', estado: 'rascunho', replyId: null, travaAte: null, acaoAutoId: null, erro: null } });
  revalidatePath('/comentarios');
  return { ok: true, texto };
}

/** Publica a resposta (sugestão editada ou escrita à mão). */
export async function publicarResposta(id: string, texto: string): Promise<R> {
  await exigirSessao();
  const c = await ler(id);
  if (!c) return { ok: false, erro: 'Comentário não encontrado.' };
  const t = texto.trim();
  if (!t) return { ok: false, erro: 'Escreva a resposta.' };
  if (t.length > 2200) return { ok: false, erro: 'Resposta longa demais (máximo 2.200 caracteres).' };
  if (c.resposta && ['enviando', 'enviada'].includes(c.resposta.estado)) return { ok: false, erro: 'Esse comentário já foi respondido.' };
  // O limite de caracteres da IA não vale para você; as palavras proibidas valem.
  const cfg = await lerAutonomiaCache();
  const conf = conferirResposta(t, { ...cfg, respostas: { ...cfg.respostas, maxCaracteres: 2200 } });
  if (!conf.ok) return { ok: false, erro: conf.motivo };
  const origem = c.resposta?.origem === 'sugestao' ? 'sugestao' : 'manual';
  await dbAdmin().collection('comentarios').doc(id).update({ resposta: { texto: t, origem, estado: 'publicar', replyId: null, travaAte: null, acaoAutoId: null, erro: null } });
  await pedir();
  revalidatePath('/comentarios');
  return { ok: true, msg: 'Resposta na fila: sai no Instagram em até 2 minutos.' };
}

export async function ignorarComentario(id: string): Promise<R> {
  await exigirSessao();
  if (!(await ler(id))) return { ok: false, erro: 'Comentário não encontrado.' };
  await dbAdmin().collection('comentarios').doc(id).update({ estado: 'ignorado' });
  revalidatePath('/comentarios');
  revalidatePath('/');
  return { ok: true, msg: 'Comentário ignorado.' };
}

/** Apaga a nossa resposta no Instagram ou mostra de novo um comentário oculto (o processador executa). */
export async function desfazerNoComentario(id: string, tipo: 'resposta' | 'ocultarComentario'): Promise<R> {
  await exigirSessao();
  const c = await ler(id);
  if (!c) return { ok: false, erro: 'Comentário não encontrado.' };
  if (tipo === 'resposta' && !c.resposta?.replyId) return { ok: false, erro: 'Não há resposta publicada para apagar.' };
  if (tipo === 'ocultarComentario' && !c.oculto) return { ok: false, erro: 'O comentário não está oculto.' };
  await dbAdmin().collection('comentarios').doc(id).update({ desfazer: tipo });
  await pedir();
  revalidatePath('/comentarios');
  return { ok: true, msg: tipo === 'resposta' ? 'A resposta será apagada em até 2 minutos.' : 'O comentário volta a aparecer em até 2 minutos.' };
}
