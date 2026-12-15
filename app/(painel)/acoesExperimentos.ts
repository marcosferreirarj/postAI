'use server';

/** Experimentos A/B (plano §4.8). Um por vez (decisão de 11/12/2026): criar recusa se já houver um rodando. */

import { revalidatePath } from 'next/cache';
import { banco, exigirAcao } from '@/lib/contexto';
import { calcularResultado, validarExperimento, type Experimento } from '@/lib/experimentos';
import type { Agenda, Item, Tema } from '@/lib/tipos';

type R = { ok: true; msg?: string } | { ok: false; erro: string };
export type NovoExperimento = Pick<Experimento, 'variavel' | 'fila' | 'A' | 'B' | 'metrica' | 'duracao'>;

const col = async () => (await banco()).collection('experimentos');

export async function criarExperimento(n: NovoExperimento): Promise<R> {
  await exigirAcao('experimentos');
  const e: NovoExperimento = { variavel: n.variavel, fila: n.fila, A: String(n.A ?? '').trim(), B: String(n.B ?? '').trim(), metrica: n.metrica, duracao: { tipo: n.duracao?.tipo === 'publicacoes' ? 'publicacoes' : 'semanas', valor: Math.trunc(Number(n.duracao?.valor)) } };
  const erros = validarExperimento(e);
  if (erros.length) return { ok: false, erro: erros.join(' ') };
  const db = await banco();
  const exps = db.collection('experimentos');
  const criado = await db.runTransaction(async (t) => {
    const rodando = await t.get(exps.where('estado', '==', 'rodando').limit(1));
    if (!rodando.empty) return false;
    const ref = exps.doc();
    t.create(ref, { ...e, janelaH: 72, estado: 'rodando', inicio: new Date().toISOString(), fim: null, contagem: { A: 0, B: 0 }, ultimoItemEm: null, resultado: null } satisfies Omit<Experimento, 'id'>);
    return true;
  });
  if (!criado) return { ok: false, erro: 'Já há um experimento rodando: encerre-o antes (um por vez).' };
  revalidatePath('/experimentos');
  return { ok: true, msg: 'Experimento criado: os próximos itens da agenda dessa fila alternam A e B.' };
}

async function itensDo(id: string): Promise<Item[]> {
  return (await (await banco()).collection('itens').where('experimento.id', '==', id).get()).docs.map((d) => ({ ...(d.data() as Item), id: d.id }));
}

/** Encerra antes do prazo, com o resultado do que já foi medido. */
export async function encerrarExperimento(id: string): Promise<R> {
  await exigirAcao('experimentos');
  const ref = (await col()).doc(String(id));
  const d = await ref.get();
  if (!d.exists || d.get('estado') !== 'rodando') return { ok: false, erro: 'Esse experimento não está rodando.' };
  const e = { ...(d.data() as Experimento), id: d.id };
  const resultado = calcularResultado(e, await itensDo(e.id));
  await ref.update({ estado: 'encerrado', fim: new Date().toISOString(), resultado });
  revalidatePath('/experimentos');
  return { ok: true, msg: resultado.explicacao };
}

/** Aplica o vencedor só no ajuste da variável: horário na agenda, formato nos temas, gancho/CTA/hashtags no perfil. */
export async function aplicarVencedor(id: string): Promise<R> {
  await exigirAcao('experimentos');
  const db = await banco();
  const ref = (await col()).doc(String(id));
  const d = await ref.get();
  const e = { ...(d.data() as Experimento), id: d.id };
  const r = e.resultado;
  if (!d.exists || !r?.vencedor) return { ok: false, erro: 'Esse experimento não tem vencedor.' };
  if (r.aplicadoEm) return { ok: false, erro: 'O vencedor já foi aplicado.' };
  const [vence, perde] = r.vencedor === 'A' ? [e.A, e.B] : [e.B, e.A];
  let feito = '';
  if (e.variavel === 'horario') {
    const agendas = (await db.collection('agendas').where('fila', '==', e.fila).get()).docs;
    for (const a of agendas) {
      const h = (a.data() as Agenda).horarios;
      if (h.includes(perde)) await a.ref.update({ horarios: [...new Set(h.map((x) => (x === perde ? vence : x)))].sort() });
    }
    feito = `Agendas de ${e.fila}: ${perde} → ${vence}.`;
  } else if (e.variavel === 'formato') {
    const temas = (await db.collection('temas').where('fila', '==', e.fila).get()).docs;
    for (const t of temas) if ((t.data() as Tema).formatoPadrao !== vence) await t.ref.update({ formatoPadrao: vence });
    feito = `Temas de ${e.fila} agora usam ${vence}.`;
  } else {
    const campo = { gancho: 'estiloGancho', cta: 'cta', hashtags: 'qtdHashtags' }[e.variavel];
    await db.doc('config/perfil').set({ [campo]: e.variavel === 'hashtags' ? Number(vence) : vence }, { merge: true });
    feito = `Perfil atualizado (${campo}: ${vence}).`;
  }
  await ref.update({ 'resultado.aplicadoEm': new Date().toISOString() });
  revalidatePath('/', 'layout');
  return { ok: true, msg: `Vencedor aplicado. ${feito}` };
}
