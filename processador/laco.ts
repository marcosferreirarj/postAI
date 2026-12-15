/**
 * Quem trabalha em cada rodada. A marca do dono roda nos intervalos de sempre; as dos clientes só entram quando uma
 * consulta em grupo acha trabalho (ou em rodadas espaçadas), para a cota grátis do Firestore aguentar várias marcas.
 */
import type { Query } from 'firebase-admin/firestore';
import { marcaDoCaminho, type InfoMarca } from '../lib/bancoMarca.ts';
import { PRINCIPAL } from '../lib/clientes.ts';
import { agoraIso, comDono, comMarca, dbGlobal } from './firestore.ts';
import { alertar } from './alerta.ts';
import { marcaAtiva, marcasAtivas } from './marcas.ts';
import { capa } from './tarefas/capa.ts';
import { comentarios } from './tarefas/comentarios.ts';
import { email } from './tarefas/email.ts';
import { pipeline } from './tarefas/pipeline.ts';
import { publicar } from './tarefas/publicar.ts';

const texto = (e: unknown) => String(e instanceof Error ? e.message : e).slice(0, 300);

/** Roda `fn` na marca. Falha de uma marca vira alerta para o dono e não segura as outras. */
async function naMarca(tarefa: string, m: InfoMarca, fn: () => Promise<string>): Promise<string> {
  try {
    return `[${m.id}] ${await comMarca(m, fn)}`;
  } catch (e) {
    const erro = texto(e);
    await comDono(() => alertar(`Tarefa ${tarefa} falhou na marca ${m.id}: ${erro}`, undefined, { tipo: 'sistema', link: null }));
    return `[${m.id}] falhou: ${erro}`;
  }
}

/** Todas as marcas de clientes, uma a uma. */
export async function emTodas(tarefa: string, fn: () => Promise<string>): Promise<string> {
  const r: string[] = [];
  for (const m of await marcasAtivas()) r.push(await naMarca(tarefa, m, fn));
  return r.join('; ') || 'nenhuma marca de cliente';
}

// shortcut: até 200 documentos por consulta em grupo; com mais itens em espera ao mesmo tempo, paginar.
const marcasDe = async (...consultas: Query[]): Promise<string[]> => {
  try {
    const r = await Promise.all(consultas.map((q) => q.limit(200).get()));
    return [...new Set(r.flatMap((s) => s.docs.map((d) => marcaDoCaminho(d.ref.path))))];
  } catch (e) {
    // Índice de grupo ausente não pode parar o canal do dono: segue só com ele e avisa.
    await comDono(() => alertar(`Busca de trabalho dos clientes falhou (confira os índices do Firestore): ${texto(e)}`, undefined, { tipo: 'sistema', chave: `sistema_grupo_${agoraIso().slice(0, 10)}` }));
    return [PRINCIPAL];
  }
};
const itens = () => dbGlobal().collectionGroup('itens');

async function infos(ids: string[]): Promise<InfoMarca[]> {
  const r: InfoMarca[] = [];
  for (const id of ids) {
    const m = id === PRINCIPAL ? { id, limites: null } : await marcaAtiva(id);
    if (m) r.push(m);
  }
  return r;
}

const atendida = new Map<string, number>();
let vez = 0;
let pausaAte = 0;
const PAUSA_MS = 2 * 60_000;

/**
 * Fila justa: cada rodada avança uma etapa de uma marca, a que está há mais tempo sem ser atendida. Quando só há itens
 * de clientes que não podem andar (filas pausadas, sem orçamento), a procura passa a cada 2 min.
 */
export async function pipelineJusto(agora = Date.now()): Promise<string> {
  if (agora < pausaAte) return 'esperando';
  const achadas = await infos(await marcasDe(itens().where('status', 'in', ['GERANDO', 'RASCUNHO', 'REFAZER'])));
  if (!achadas.length) return 'nada a fazer';
  achadas.sort((a, b) => (atendida.get(a.id) ?? 0) - (atendida.get(b.id) ?? 0));
  const paradas: string[] = [];
  for (const m of achadas) {
    const r = await naMarca('pipeline', m, pipeline);
    if (/\] (nada a fazer|sem orçamento|item \d+: sem orçamento)/.test(r)) {
      paradas.push(r);
      continue;
    }
    atendida.set(m.id, ++vez);
    return r;
  }
  if (!achadas.some((m) => m.id === PRINCIPAL)) pausaAte = agora + PAUSA_MS;
  return paradas.join('; ');
}

/** Uma publicação por marca com post na hora. */
export async function publicarTodas(): Promise<string> {
  const ids = await marcasDe(itens().where('status', 'in', ['APROVADO', 'PUBLICANDO']), itens().where('agendadoPara', '<=', agoraIso()));
  const r: string[] = [];
  for (const m of await infos(ids)) r.push(await naMarca('publicar', m, publicar));
  return r.join('; ') || 'nada a publicar';
}

export async function capaTodas(): Promise<string> {
  const r: string[] = [];
  for (const m of await infos(await marcasDe(itens().where('capaEstado', 'in', ['pendente', 'gerando'])))) r.push(await naMarca('capa', m, capa));
  return r.join('; ') || 'nenhuma capa a gerar';
}

/** E-mails das marcas com aviso pendente. O resumo semanal sai por `emTodas`, de hora em hora. */
export async function emailClientes(): Promise<string> {
  // Sem a chave, ou sem cliente, os pendentes só se acumulam (os do dono também): reler todos a cada 5 min estouraria a cota grátis.
  if (!process.env.RESEND_API_KEY || !(await marcasAtivas()).length) return 'nada a enviar';
  const ids = (await marcasDe(dbGlobal().collectionGroup('notificacoes').where('email.estado', '==', 'pendente'))).filter((id) => id !== PRINCIPAL);
  const r: string[] = [];
  for (const m of await infos(ids)) r.push(await naMarca('email', m, () => email()));
  return r.join('; ') || 'nada a enviar';
}

/** Pedidos do painel (publicar resposta, apagar, mostrar) das marcas de clientes. */
export async function pedidosClientes(): Promise<string> {
  const ids = (await marcasDe(dbGlobal().collectionGroup('sistema').where('pedidos', '==', true))).filter((id) => id !== PRINCIPAL);
  const r: string[] = [];
  for (const m of await infos(ids)) r.push(await naMarca('comentarios', m, () => comentarios()));
  return r.join('; ') || 'sem pedidos';
}

/** Marcas com regra "comente QUERO" ligada: comentários a cada 5 min, e não a cada 15. */
export async function regrasClientes(): Promise<string> {
  const ids = (await marcasDe(dbGlobal().collectionGroup('sistema').where('regras', '==', true))).filter((id) => id !== PRINCIPAL);
  const r: string[] = [];
  for (const m of await infos(ids)) r.push(await naMarca('comentarios', m, () => comentarios()));
  return r.join('; ') || 'nenhuma regra ligada';
}

/** Testes. */
export const zerarLaco = () => {
  atendida.clear();
  vez = 0;
  pausaAte = 0;
};
