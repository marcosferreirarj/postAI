/**
 * O canal dark está igual ao de antes? Abre cada tela do dono na versão atual e numa cópia antiga do código, com os
 * mesmos dados no emulador, e compara o texto e os controles.
 *   firebase emulators:exec --project demo-postai --only auth,firestore "node scripts/e2e-comparar.mjs <pasta da versão antiga>"
 * Pasta antiga: `git worktree add <pasta> <commit>` e `npm ci` nela (o Turbopack recusa `node_modules` por atalho).
 */
import { chromium } from 'playwright';
import { comoDono, semearDono, subirPainel } from './e2e.mjs';

const antiga = process.argv[2];
if (!antiga) throw new Error('Informe a pasta da versão antiga.');
const TELAS = ['/', '/aprovacoes?item=12', '/aprovacoes?item=11', '/calendario', '/ideias', '/ideias?aba=temas', '/ideias?aba=fila', '/ideias?aba=remix', '/ideias/t1', '/biblioteca', '/resultados', '/comentarios', '/agendas', '/agendas?aba=ferias', '/piloto', '/custos', '/experimentos', '/ajuda/instagram', '/ajuda/youtube', '/ajuda/tiktok', ...['instagram', 'whatsapp', 'email', 'notificacoes', 'marca', 'molde', 'prints', 'tom', 'youtube', 'tiktok', 'chaves'].map((a) => `/configuracoes?aba=${a}`)];

/** Texto visível, campos, links e tamanho de cada bloco. */
async function retrato(porta, navegador) {
  const pg = await (await comoDono(navegador, porta)).newPage();
  const r = {};
  for (const t of TELAS) {
    await pg.goto(`http://localhost:${porta}${t}`, { waitUntil: 'networkidle' });
    r[t] = await pg.evaluate(() =>
      [...document.querySelectorAll('body *')]
        .filter((e) => !e.closest('nextjs-portal, script, style') && (!e.children.length || ['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SECTION'].includes(e.tagName)))
        .map((e) => {
          const b = e.getBoundingClientRect();
          return [e.tagName, (e.innerText ?? '').replace(/\s+/g, ' ').trim(), e.getAttribute('href') ?? '', e.getAttribute('name') ?? '', `${Math.round(b.width)}x${Math.round(b.height)}`].join('|');
        }),
    );
  }
  return r;
}

await semearDono();
const navegador = await chromium.launch();
const limpar = (l) => l.replace(/ACTION_ID_\w+/g, 'ACTION_ID').replace(/localhost:\d+/g, 'localhost').replace(/(e=|s=)[\w-]+/g, '$1').replace(/há \d+ min|visto agora/g, '');
const nova = await subirPainel(process.cwd(), 3005);
const b = await retrato(3005, navegador);
nova.parar();
const velha = await subirPainel(antiga, 3006);
const a = await retrato(3006, navegador);
velha.parar();
let difs = 0;
for (const t of TELAS) {
  const x = a[t].map(limpar);
  const y = b[t].map(limpar);
  const saiu = x.filter((l) => !y.includes(l));
  const entrou = y.filter((l) => !x.includes(l));
  if (saiu.length || entrou.length) {
    difs++;
    console.log(`\n${t}\n${saiu.map((l) => `  - ${l.slice(0, 220)}`).join('\n')}\n${entrou.map((l) => `  + ${l.slice(0, 220)}`).join('\n')}`);
  }
}
console.log(`\n${TELAS.length - difs} de ${TELAS.length} telas iguais`);
process.exit(0);
