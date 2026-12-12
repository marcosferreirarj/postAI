/**
 * kinamidia-processador — o trabalho em segundo plano, na VM. Uma tarefa por vez, cada uma no seu intervalo.
 *   node processador/index.ts                 laço contínuo
 *   node processador/index.ts --uma-vez nome  roda só essa tarefa e sai
 */
import { alertar } from './alerta.ts';
import { chaves } from './chaves.ts';
import { usarChaveGemini } from './gemini.ts';
import { backup } from './tarefas/backup.ts';
import { capa } from './tarefas/capa.ts';
import { comentarios } from './tarefas/comentarios.ts';
import { insights } from './tarefas/insights.ts';
import { lote } from './tarefas/lote.ts';
import { token } from './tarefas/token.ts';
import { despacho } from './tarefas/despacho.ts';
import { email } from './tarefas/email.ts';
import { pipeline } from './tarefas/pipeline.ts';
import { publicar } from './tarefas/publicar.ts';
import { saude } from './tarefas/saude.ts';
import { tiktok } from './tarefas/tiktok.ts';
import { whatsapp } from './tarefas/whatsapp.ts';
import { youtube } from './tarefas/youtube.ts';

usarChaveGemini(async () => (await chaves()).gemini?.chave);

const MIN = 60_000;
const TAREFAS: Record<string, { intervalo: number; rodar: () => Promise<string> }> = {
  saude: { intervalo: MIN, rodar: saude },
  despacho: { intervalo: 5 * MIN, rodar: () => despacho() },
  whatsapp: { intervalo: 30_000, rodar: whatsapp },
  pipeline: { intervalo: 30_000, rodar: pipeline },
  // Capa, YouTube e TikTok a cada 2 min: cota de leituras do Firestore (cada rodada vazia custa 1 leitura).
  capa: { intervalo: 2 * MIN, rodar: capa },
  publicar: { intervalo: MIN, rodar: publicar },
  email: { intervalo: 5 * MIN, rodar: () => email() },
  comentarios: { intervalo: 2 * MIN, rodar: () => comentarios() },
  lote: { intervalo: 10 * MIN, rodar: () => lote() },
  youtube: { intervalo: 2 * MIN, rodar: youtube },
  tiktok: { intervalo: 2 * MIN, rodar: tiktok },
  insights: { intervalo: 24 * 60 * MIN, rodar: insights },
  token: { intervalo: 24 * 60 * MIN, rodar: () => token() },
  backup: { intervalo: 24 * 60 * MIN, rodar: backup },
};

async function rodar(nome: string): Promise<void> {
  const inicio = Date.now();
  try {
    console.log(`${new Date().toISOString()} ${nome}: ${await TAREFAS[nome]!.rodar()} (${Date.now() - inicio} ms)`);
  } catch (e) {
    await alertar(`Tarefa ${nome} falhou: ${String(e instanceof Error ? e.message : e).slice(0, 300)}`, undefined, { tipo: 'sistema' });
  }
}

const i = process.argv.indexOf('--uma-vez');
if (i >= 0) {
  const nome = process.argv[i + 1] ?? '';
  if (!TAREFAS[nome]) {
    console.error(`Tarefa desconhecida: ${nome}. Opções: ${Object.keys(TAREFAS).join(', ')}`);
    process.exit(2);
  }
  await rodar(nome);
  process.exit(0);
}

let parar = false;
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => (parar = true));
const ultima = new Map<string, number>();
console.log(`processador: tarefas ${Object.keys(TAREFAS).join(', ')}`);
while (!parar) {
  for (const [nome, t] of Object.entries(TAREFAS)) {
    if (parar) break;
    if (Date.now() - (ultima.get(nome) ?? 0) < t.intervalo) continue;
    ultima.set(nome, Date.now());
    await rodar(nome);
  }
  await new Promise((r) => setTimeout(r, 5_000));
}
process.exit(0);
