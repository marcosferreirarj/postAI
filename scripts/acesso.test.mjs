// node --test scripts/ — regras de acesso do painel.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listaPermitida, podeEntrar } from '../lib/acesso.ts';

const google = (email, verificado = true) => ({ email, email_verified: verificado, firebase: { sign_in_provider: 'google.com' } });
const lista = listaPermitida(' Eu@Gmail.com , ');

test('allowlist', () => {
  assert.deepEqual(lista, ['eu@gmail.com']);
  assert.ok(podeEntrar(google('EU@gmail.com'), lista));
  assert.ok(!podeEntrar(google('outro@gmail.com'), lista));
  assert.ok(!podeEntrar(google('eu@gmail.com', false), lista));
  assert.ok(!podeEntrar({ ...google('eu@gmail.com'), firebase: { sign_in_provider: 'password' } }, lista));
  assert.ok(!podeEntrar(null, lista));
  assert.ok(!podeEntrar(google('eu@gmail.com'), listaPermitida(undefined)));
});

test('bypassLocalValido: só no next dev, com o segredo exato (≥ 32)', async () => {
  const { bypassLocalValido } = await import('../lib/acesso.ts');
  const s = 'a'.repeat(40);
  assert.equal(bypassLocalValido({ NODE_ENV: 'development', PAINEL_BYPASS_LOCAL: s }, s), true);
  assert.equal(bypassLocalValido({ NODE_ENV: 'production', PAINEL_BYPASS_LOCAL: s }, s), false, 'produção nunca');
  assert.equal(bypassLocalValido({ NODE_ENV: 'development', PAINEL_BYPASS_LOCAL: s }, s.slice(1) + 'b'), false, 'segredo errado');
  assert.equal(bypassLocalValido({ NODE_ENV: 'development', PAINEL_BYPASS_LOCAL: s }, undefined), false, 'sem cookie');
  assert.equal(bypassLocalValido({ NODE_ENV: 'development', PAINEL_BYPASS_LOCAL: 'curto' }, 'curto'), false, 'segredo curto');
  assert.equal(bypassLocalValido({ NODE_ENV: 'development' }, ''), false, 'sem variável');
});
