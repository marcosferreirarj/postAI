/**
 * kinamidia-processador — o trabalho em segundo plano, na VM. Uma tarefa por vez, cada uma no seu intervalo.
 *   node processador/index.ts                 laço contínuo
 *   node processador/index.ts --uma-vez nome  roda só essa tarefa e sai
 */
import { alertar } from './alerta.ts';
import { chaves } from './chaves.ts';
import { comDono } from './firestore.ts';
import { usarChaveGemini } from './gemini.ts';
import { TAREFAS } from './tarefas.ts';

usarChaveGemini(async () => (await chaves()).gemini?.chave);

async function rodar(nome: string): Promise<void> {
  const inicio = Date.now();
  try {
    console.log(`${new Date().toISOString()} ${nome}: ${await TAREFAS[nome]!.rodar()} (${Date.now() - inicio} ms)`);
  } catch (e) {
    await comDono(() => alertar(`Tarefa ${nome} falhou: ${String(e instanceof Error ? e.message : e).slice(0, 300)}`, undefined, { tipo: 'sistema' }));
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
