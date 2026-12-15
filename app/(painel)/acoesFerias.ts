'use server';

/**
 * Modo férias (plano §4.7). Prever não grava nada; ativar recalcula a previsão e recusa se algum mês não couber.
 * Modo A cria agora todos os itens (cada um com a hora da sua vaga); modo B deixa o despacho gerar no ritmo das vagas.
 */

import { revalidatePath } from 'next/cache';
import { banco, exigirAcao } from '@/lib/contexto';
import { dataSp } from '@/lib/agenda';
import { decidirItem } from '@/lib/aprovacao';
import { distribuirVagas, estimativaFila, horariosDeFerias, mesesQueNaoCabem, previsaoPorMes, validarFerias, type Ferias, type VagaFerias } from '@/lib/ferias';
import { lerAutonomiaCache, lerMesDeCusto, lerOrcamento, listarAgendas, listarTemas } from '@/lib/dados';
import { ocuparVaga } from '@/lib/limites';
import { escondeValores } from '@/lib/bancoMarca';
import { itemNovo, type Fila, type Item, type Tema } from '@/lib/tipos';

type R<T = object> = ({ ok: true; msg?: string } & T) | { ok: false; erro: string };
export interface PedidoFerias {
  inicio: string;
  fim: string;
  posts: number;
  videos: number;
  modo: 'A' | 'B';
  notaMinima: number;
}
export interface Previsao {
  porMes: Record<string, number>;
  comprometido: Record<string, number>;
  naoCabem: string[];
  limite: number;
  vagas: number;
  horarios: Record<Fila, string[]>;
}

const limpo = (p: PedidoFerias): PedidoFerias => ({ inicio: String(p.inicio), fim: String(p.fim), posts: Math.trunc(Number(p.posts)), videos: Math.trunc(Number(p.videos)), modo: p.modo === 'B' ? 'B' : 'A', notaMinima: Number(p.notaMinima) });

async function calcular(p: PedidoFerias): Promise<{ erro: string } | { previsao: Previsao; vagas: VagaFerias[]; temas: Tema[] }> {
  const erros = validarFerias(p, dataSp(new Date()));
  if (erros.length) return { erro: erros.join(' ') };
  const db = await banco();
  const [agendas, temas, auto, orc, { competencia: atual, mes }, conta] = await Promise.all([listarAgendas(), listarTemas(), lerAutonomiaCache(), lerOrcamento(), lerMesDeCusto(), db.doc('insightsConta/atual').get()]);
  const horarios = horariosDeFerias(agendas, (conta.get('online') as number[][] | undefined) ?? null);
  const vagas = distribuirVagas(p.inicio, p.fim, { post: p.posts, video: p.videos }, horarios);
  const duas = auto.duasVersoes.modo !== 'desligado';
  const porMes = previsaoPorMes(vagas, { post: estimativaFila(temas, 'post', duas), video: estimativaFila(temas, 'video', duas) });
  // Mês corrente: real + reservado; meses à frente começam vazios.
  const comprometido = { [atual]: mes.real + mes.reservado };
  return { previsao: { porMes, comprometido, naoCabem: mesesQueNaoCabem(porMes, comprometido, orc.teto), limite: orc.teto * 0.95, vagas: vagas.length, horarios }, vagas, temas };
}

export async function preverFerias(p: PedidoFerias): Promise<R<{ previsao: Previsao }>> {
  await exigirAcao();
  const c = await calcular(limpo(p));
  return 'erro' in c ? { ok: false, erro: c.erro } : { ok: true, previsao: c.previsao };
}

export async function ativarFerias(p0: PedidoFerias): Promise<R> {
  await exigirAcao();
  const p = limpo(p0);
  const c = await calcular(p);
  if ('erro' in c) return { ok: false, erro: c.erro };
  if (c.previsao.naoCabem.length) return { ok: false, erro: escondeValores(await banco()) ? 'Passa do limite de uso do mês: diminua as publicações.' : `Não cabe no orçamento em ${c.previsao.naoCabem.join(' e ')}: diminua as publicações ou aumente o teto em Custos.` };
  const db = await banco();
  const ref = db.doc('config/ferias');
  if ((await ref.get()).get('ativo')) return { ok: false, erro: 'Já há férias ativas: encerre antes de criar outras.' };
  const id = `f${Date.now()}`;
  const ferias: Ferias = { id, ativo: true, ...p, vagas: c.vagas, previsao: { porMes: c.previsao.porMes }, criadoEm: new Date().toISOString(), encerrarEm: null, encerradoEm: null };
  // Modo A: todos os itens agora, um tema por vaga em rodízio (maior prioridade primeiro).
  const porFila = (f: Fila) => c.temas.filter((t) => t.ativo && t.fila === f).sort((a, b) => b.prioridade - a.prioridade);
  if (p.modo === 'A' && c.vagas.some((v) => !porFila(v.fila).length)) return { ok: false, erro: 'Falta tema ativo numa das filas (posts ou Reels): crie em Ideias › Temas.' };
  const criados = await db.runTransaction(async (t) => {
    if ((await t.get(ref)).get('ativo')) return -1;
    const contador = db.doc('sistema/contadores');
    let n = ((await t.get(contador)).get('item') as number | undefined) ?? 0;
    // Modo A gera tudo agora: conta no limite do mês corrente (no canal dark não há limite).
    const quantas = (f: Fila) => (p.modo === 'A' ? c.vagas.filter((v) => v.fila === f).length : 0);
    const doPlano = { post: await ocuparVaga(db, t, 'post', quantas('post')), video: await ocuparVaga(db, t, 'video', quantas('video')) };
    for (const v of Object.values(doPlano)) if (!v.ok) return v.erro;
    t.set(ref, ferias);
    if (p.modo !== 'A') return 0;
    const campos: Record<Fila, Partial<Item>> = { post: {}, video: {} };
    for (const f of ['post', 'video'] as const) {
      const v = doPlano[f];
      if (!v.ok) continue;
      campos[f] = v.campos;
      if (quantas(f)) v.gravar();
    }
    const giro: Record<Fila, number> = { post: 0, video: 0 };
    for (const v of c.vagas) {
      const lista = porFila(v.fila);
      const tema = lista[giro[v.fila]++ % lista.length]!;
      n++;
      const item = itemNovo({ codigo: n, fila: v.fila, formato: tema.formatoPadrao, status: 'RASCUNHO', origem: 'agenda', instante: new Date().toISOString(), temaId: tema.id, tema: tema.tema, briefing: tema.briefing, destinos: tema.destinos, prints: tema.prints });
      t.set(db.collection('itens').doc(String(n)), { ...item, ...campos[v.fila], ferias: id, feriasQuando: v.quando, chaveIdempotencia: v.chave } satisfies Omit<Item, 'id'>);
    }
    t.set(contador, { item: n }, { merge: true });
    return c.vagas.length;
  });
  if (typeof criados === 'string') return { ok: false, erro: criados };
  if (criados < 0) return { ok: false, erro: 'Já há férias ativas.' };
  revalidatePath('/', 'layout');
  return { ok: true, msg: p.modo === 'A' ? `Férias ativadas: ${criados} itens entraram na geração. Revise e aprove antes de sair.` : `Férias ativadas: a IA gera e aprova sozinha (nota ≥ ${p.notaMinima}) no ritmo das vagas.` };
}

/** As agendas voltam na próxima rodada do despacho (até 5 minutos), que também manda o resumo. */
export async function encerrarFerias(): Promise<R> {
  await exigirAcao();
  const ref = (await banco()).doc('config/ferias');
  if (!(await ref.get()).get('ativo')) return { ok: false, erro: 'Não há férias ativas.' };
  await ref.update({ encerrarEm: new Date().toISOString() });
  revalidatePath('/', 'layout');
  return { ok: true, msg: 'Encerrando: as agendas voltam em até 5 minutos e o resumo chega por e-mail.' };
}

/** Modo A: aprova mantendo a hora da vaga (se já passou, vai para a próxima vaga livre). */
async function aprovarUm(i: Item, email: string) {
  const quando = i.feriasQuando && Date.parse(i.feriasQuando) > Date.now() ? i.feriasQuando : null;
  return decidirItem((await banco()), i.codigo, 'aprovar', '', email, 'painel', quando ? 'data' : 'proximo', quando);
}

export async function aprovarFerias(codigos: number[] | 'todos', notaMinima = 0): Promise<R> {
  const s = await exigirAcao();
  const f = (await (await banco()).doc('config/ferias').get()).data() as Ferias | undefined;
  if (!f?.ativo) return { ok: false, erro: 'Não há férias ativas.' };
  const itens = (await (await banco()).collection('itens').where('ferias', '==', f.id).get()).docs.map((d) => ({ ...(d.data() as Item), id: d.id }));
  const alvo = itens.filter((i) => i.status === 'PENDENTE_APROVACAO' && (codigos === 'todos' ? (i.nota ?? 0) >= notaMinima : codigos.includes(i.codigo)));
  let ok = 0;
  const falhas: string[] = [];
  for (const i of alvo) {
    const d = await aprovarUm(i, s.email);
    if (d.aceita) ok++;
    else falhas.push(`#${i.codigo}: ${d.erro}`);
  }
  revalidatePath('/', 'layout');
  if (!alvo.length) return { ok: false, erro: 'Nenhum item esperando aprovação com essa nota.' };
  return { ok: true, msg: `${ok} aprovado(s) com a data da vaga.${falhas.length ? ` Não deu: ${falhas.join('; ')}` : ''}` };
}
