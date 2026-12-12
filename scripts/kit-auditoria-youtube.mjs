// Gera os anexos da auditoria da API do YouTube com o Chrome (ou Edge) do PC, sem login:
// prints da política de privacidade e da tela de entrada, e o PDF dos termos.
// Uso: node scripts/kit-auditoria-youtube.mjs [endereço]   (padrão: https://usepostai.vercel.app)

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const base = (process.argv[2] ?? 'https://usepostai.vercel.app').replace(/\/$/, '');
const saida = resolve('auditoria-youtube');
const navegador = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((c) => c && existsSync(c));
if (!navegador) throw new Error('Chrome ou Edge não encontrado. Indique o caminho em CHROME=...');

for (const p of ['/privacidade', '/termos', '/login']) {
  const r = await fetch(base + p, { redirect: 'manual' });
  if (r.status !== 200) throw new Error(`${base}${p} respondeu ${r.status}. Fez o deploy do painel?`);
}

mkdirSync(saida, { recursive: true });
// Perfil novo a cada chamada: sem sessão (a tela de entrada aparece) e sem interferir no Chrome aberto.
const chrome = (args) => {
  const perfil = mkdtempSync(join(tmpdir(), 'kit-yt-'));
  try {
    execFileSync(navegador, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${perfil}`, ...args], { stdio: 'ignore', timeout: 60_000 });
  } finally {
    rmSync(perfil, { recursive: true, force: true });
  }
};

const arquivos = {
  '1-politica-de-privacidade.png': ['--window-size=1280,1100', `--screenshot=${join(saida, '1-politica-de-privacidade.png')}`, `${base}/privacidade`],
  '2-pagina-inicial.png': ['--window-size=1280,900', `--screenshot=${join(saida, '2-pagina-inicial.png')}`, `${base}/login`],
  '3-termos-de-uso.pdf': ['--no-pdf-header-footer', `--print-to-pdf=${join(saida, '3-termos-de-uso.pdf')}`, `${base}/termos`],
};
for (const [nome, args] of Object.entries(arquivos)) {
  rmSync(join(saida, nome), { force: true });
  chrome(args);
  if (!existsSync(join(saida, nome)) || statSync(join(saida, nome)).size < 1000) throw new Error(`${nome} não foi gerado.`);
  console.log(`ok  ${join(saida, nome)}`);
}
