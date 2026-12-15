/** As tarefas do processador e o intervalo de cada uma. */
import { comDono } from './firestore.ts';
import { capaTodas, emTodas, emailClientes, pedidosClientes, pipelineJusto, publicarTodas, regrasClientes } from './laco.ts';
import { backup } from './tarefas/backup.ts';
import { clientes } from './tarefas/clientes.ts';
import { comentarios } from './tarefas/comentarios.ts';
import { insights } from './tarefas/insights.ts';
import { lote } from './tarefas/lote.ts';
import { token } from './tarefas/token.ts';
import { despacho } from './tarefas/despacho.ts';
import { email } from './tarefas/email.ts';
import { saude } from './tarefas/saude.ts';
import { tiktok } from './tarefas/tiktok.ts';
import { whatsapp } from './tarefas/whatsapp.ts';
import { youtube } from './tarefas/youtube.ts';

const MIN = 60_000;
const HORA = 60 * MIN;
/** Tarefa da marca do dono e, depois, das marcas dos clientes. */
const deTodas = (nome: string, fn: () => Promise<string>) => async () => `${await comDono(fn)}; clientes: ${await emTodas(nome, fn)}`;
const doDono = (fn: () => Promise<string>) => () => comDono(fn);

/**
 * A marca do dono segue nos intervalos de antes do SaaS. As dos clientes: geração, publicação e capa por consulta em
 * grupo (processador/laco.ts); agenda, comentários e resumo em rodadas espaçadas, pela cota de leituras do Firestore.
 */
export const TAREFAS: Record<string, { intervalo: number; rodar: () => Promise<string> }> = {
  saude: { intervalo: MIN, rodar: doDono(saude) },
  despacho: { intervalo: 5 * MIN, rodar: doDono(() => despacho()) },
  despachoClientes: { intervalo: 30 * MIN, rodar: () => emTodas('despacho', () => despacho()) },
  whatsapp: { intervalo: 30_000, rodar: whatsapp },
  pipeline: { intervalo: 30_000, rodar: () => pipelineJusto() },
  // Capa, YouTube e TikTok a cada 2 min: cota de leituras do Firestore (cada rodada vazia custa 1 leitura).
  capa: { intervalo: 2 * MIN, rodar: capaTodas },
  publicar: { intervalo: MIN, rodar: publicarTodas },
  email: { intervalo: 5 * MIN, rodar: doDono(() => email()) },
  emailClientes: { intervalo: 5 * MIN, rodar: emailClientes },
  resumoClientes: { intervalo: HORA, rodar: () => emTodas('email', () => email()) },
  comentarios: { intervalo: 2 * MIN, rodar: doDono(() => comentarios()) },
  pedidosClientes: { intervalo: 2 * MIN, rodar: pedidosClientes },
  comentariosClientes: { intervalo: 15 * MIN, rodar: () => emTodas('comentarios', () => comentarios()) },
  regrasClientes: { intervalo: 5 * MIN, rodar: regrasClientes },
  lote: { intervalo: 10 * MIN, rodar: doDono(() => lote()) },
  youtube: { intervalo: 2 * MIN, rodar: doDono(youtube) },
  tiktok: { intervalo: 2 * MIN, rodar: doDono(tiktok) },
  insights: { intervalo: 24 * HORA, rodar: deTodas('insights', insights) },
  token: { intervalo: 24 * HORA, rodar: deTodas('token', () => token()) },
  clientes: { intervalo: HORA, rodar: () => clientes() },
  backup: { intervalo: 24 * HORA, rodar: backup },
};
