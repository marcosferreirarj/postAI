'use server';

/** Server Actions do sino e das abas E-mail e Notificações. Toda ação começa por `exigirSessao()`. */

import { revalidatePath } from 'next/cache';
import { dbAdmin } from '@/lib/firebase/admin';
import { exigirSessao } from '@/lib/firebase/sessao';
import { NOTIFICACOES_PADRAO, notificar, type ConfigNotificacoes, type EventoEmail, type Notificacao } from '@/lib/notificacoes';

type R = { ok: true; msg?: string } | { ok: false; erro: string };
export type NotificacaoResumo = Pick<Notificacao, 'id' | 'tipo' | 'titulo' | 'texto' | 'link' | 'lida' | 'criadaEm'>;

/** As 20 mais recentes, para a lista do sino. */
export async function abrirNotificacoes(): Promise<NotificacaoResumo[]> {
  await exigirSessao();
  const s = await dbAdmin().collection('notificacoes').orderBy('criadaEm', 'desc').limit(20).get();
  return s.docs.map((d) => ({ id: d.id, tipo: d.get('tipo'), titulo: d.get('titulo'), texto: d.get('texto') ?? '', link: d.get('link') ?? null, lida: !!d.get('lida'), criadaEm: d.get('criadaEm') }));
}

/** Marca como lidas as notificações dadas, ou todas as não lidas (`ids` vazio). */
export async function marcarLidas(ids: string[] = []): Promise<R> {
  await exigirSessao();
  const db = dbAdmin();
  const refs = ids.length
    ? ids.slice(0, 100).map((id) => db.collection('notificacoes').doc(id))
    : (await db.collection('notificacoes').where('lida', '==', false).limit(400).get()).docs.map((d) => d.ref);
  const lote = db.batch();
  for (const r of refs) lote.update(r, { lida: true });
  await lote.commit();
  revalidatePath('/', 'layout');
  return { ok: true };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function salvarNotificacoes(c: ConfigNotificacoes): Promise<R> {
  await exigirSessao();
  const email = c.email.trim();
  if (email && !EMAIL.test(email)) return { ok: false, erro: 'E-mail inválido.' };
  if (!(c.resumo.dia >= 0 && c.resumo.dia <= 6) || !HHMM.test(c.resumo.hora)) return { ok: false, erro: 'Dia e hora do resumo inválidos.' };
  if (!(c.agrupamento.janelaMin >= 15 && c.agrupamento.janelaMin <= 720) || !(c.agrupamento.maxPorDia >= 1 && c.agrupamento.maxPorDia <= 24))
    return { ok: false, erro: 'Janela de 15 a 720 min e de 1 a 24 e-mails por dia.' };
  const eventos = Object.fromEntries((Object.keys(NOTIFICACOES_PADRAO.eventos) as EventoEmail[]).map((k) => [k, !!c.eventos[k]])) as ConfigNotificacoes['eventos'];
  await dbAdmin().doc('config/notificacoes').set({ email, eventos, resumo: { dia: Math.trunc(c.resumo.dia), hora: c.resumo.hora }, agrupamento: { janelaMin: Math.trunc(c.agrupamento.janelaMin), maxPorDia: Math.trunc(c.agrupamento.maxPorDia) } });
  revalidatePath('/configuracoes');
  return { ok: true, msg: 'Notificações salvas.' };
}

/** Vira uma notificação com e-mail pendente: o processador envia na rodada seguinte (até 5 min). */
export async function enviarEmailTeste(): Promise<R> {
  const claims = await exigirSessao();
  const cfg = (await dbAdmin().doc('config/notificacoes').get()).data() as Partial<ConfigNotificacoes> | undefined;
  if (!cfg?.email) return { ok: false, erro: 'Salve um e-mail antes de testar.' };
  await notificar(dbAdmin(), { tipo: 'erro', titulo: 'E-mail de teste do postAI', texto: `Pedido por ${claims.email ?? 'você'} no painel. Se chegou, as notificações por e-mail estão funcionando.`, link: '/configuracoes?aba=email', chave: `teste_${Date.now()}` });
  revalidatePath('/', 'layout');
  return { ok: true, msg: `Teste na fila: chega em ${cfg.email} em até 5 minutos.` };
}
