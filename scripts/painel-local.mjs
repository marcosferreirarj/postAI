/**
 * Painel local sem login, para teste automatizado (Playwright + bypass do `next dev`; ver lib/acesso.ts).
 *   node --env-file=.env.local scripts/painel-local.mjs /configuracoes?aba=molde [saida.png]
 * Abre o caminho, imprime o status e o título, e salva a captura da página inteira.
 * Como módulo: `abrirPainel()` devolve { navegador, pagina } já com o cookie do bypass.
 * Precisa do `npm run dev` (porta 3001) com PAINEL_BYPASS_LOCAL no .env.local.
 */
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

export const BASE = process.env.PAINEL_LOCAL_URL ?? 'http://localhost:3001';

export async function abrirPainel() {
  const segredo = process.env.PAINEL_BYPASS_LOCAL;
  if (!segredo) throw new Error('PAINEL_BYPASS_LOCAL ausente: rode com --env-file=.env.local.');
  const navegador = await chromium.launch();
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-BR' });
  await contexto.addCookies([{ name: '__bypass_local', value: segredo, url: BASE, httpOnly: true, sameSite: 'Lax' }]);
  return { navegador, pagina: await contexto.newPage() };
}

/**
 * Espera o próximo aviso (toast) depois de `acao` e devolve o texto. Use em todo clique que gasta ou cria algo:
 * clicar de novo sem ler o aviso já criou um item em dobro.
 */
export async function clicarEsperandoAviso(pagina, acao, timeout = 120_000) {
  const antes = await pagina.locator('.toast').count();
  await acao();
  await pagina.waitForFunction((n) => document.querySelectorAll('.toast').length > n, antes, { timeout });
  return (await pagina.locator('.toast').last().innerText()).trim();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [caminho = '/', saida] = process.argv.slice(2);
  const { navegador, pagina } = await abrirPainel();
  try {
    const r = await pagina.goto(BASE + caminho, { waitUntil: 'networkidle' });
    console.log(`${r?.status()} ${pagina.url()} — ${await pagina.title()}`);
    if (pagina.url().includes('/login')) process.exitCode = 1;
    if (saida) await pagina.screenshot({ path: saida, fullPage: true });
  } finally {
    await navegador.close();
  }
}
