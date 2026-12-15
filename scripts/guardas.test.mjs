// Guarda de acesso: nenhuma Server Action sem conferir quem é, e nenhum módulo lendo o banco sem passar pela marca.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const arquivos = ['app', 'lib', 'processador'].flatMap((d) =>
  readdirSync(new URL(`../${d}`, import.meta.url), { recursive: true }).map((f) => `${d}/${f.replaceAll('\\', '/')}`).filter((f) => /\.tsx?$/.test(f)),
);

/** Quem pode usar o banco sem marca, e por quê. */
const BANCO_GLOBAL = {
  'lib/firebase/admin.ts': 'define',
  'lib/contexto.ts': 'escolhe a marca da sessão',
  'lib/saude.ts': 'só o sinal de vida do processador',
  'lib/chavesPainel.ts': 'chaves do sistema',
  'lib/instagramPainel.ts': 'índice de perfis já conectados',
  'app/api/sessao/route.ts': 'confere admins no login',
  'lib/firebase/senha.ts': 'não apaga conta de admin',
  'lib/aprovacaoPublica.ts': 'a marca vem do token assinado',
  'lib/contaPainel.ts': 'cadastro do próprio cliente, sempre com o contexto da sessão',
};

test('dbAdmin só nos arquivos da lista', () => {
  const usam = arquivos.filter((f) => /\bdbAdmin\b/.test(ler(f)));
  assert.deepEqual(usam.filter((f) => !(f in BANCO_GLOBAL)), []);
});

test('no processador, dbGlobal só onde é do sistema', () => {
  const usam = arquivos.filter((f) => f.startsWith('processador/') && /\bdbGlobal\b/.test(ler(f)));
  const podem = ['chaves', 'custos', 'firestore', 'laco', 'marcas', 'tarefas/backup', 'tarefas/clientes', 'tarefas/whatsapp'].map((f) => `processador/${f}.ts`);
  assert.deepEqual(usam.filter((f) => !podem.includes(f)), []);
});

test("toda função exportada de 'use server' começa pela guarda", () => {
  const acoes = arquivos.filter((f) => /^'use server';/.test(ler(f)));
  assert.ok(acoes.length >= 6);
  const semGuarda = [];
  for (const f of acoes) {
    const s = ler(f);
    for (const m of s.matchAll(/export async function (\w+)\(/g)) {
      const corpo = s.slice(m.index).split('\n').slice(1, 4).join('\n');
      const guarda = f.includes('/admin/') ? /await (exigirAdmin|acaoAdmin)\(/ : /await (exigirAcao|exigirContexto|exigirLogin|acaoPublica)\(/;
      if (!guarda.test(corpo)) semGuarda.push(`${f}: ${m[1]}`);
    }
    assert.ok(!/export const \w+ = async/.test(s), `${f}: ação como const escapa deste teste`);
  }
  assert.deepEqual(semGuarda, []);
});
