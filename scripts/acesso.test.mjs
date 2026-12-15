// node --test scripts/ — regras de acesso do painel.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listaPermitida, loginDeAdmin, loginValido } from '../lib/acesso.ts';

const claims = (provedor, verificado = true, email = 'eu@gmail.com') => ({ email, email_verified: verificado, firebase: { sign_in_provider: provedor } });

test('login: Google ou senha, sempre com e-mail confirmado; admin só com Google', () => {
  assert.deepEqual(listaPermitida(' Eu@Gmail.com , '), ['eu@gmail.com']);
  assert.ok(loginValido(claims('google.com')));
  assert.ok(loginValido(claims('password')));
  for (const ruim of [null, claims('google.com', false), claims('password', false), claims('anonymous'), claims('password', true, ''), {}]) assert.ok(!loginValido(ruim));
  assert.ok(loginDeAdmin(claims('google.com')));
  assert.ok(!loginDeAdmin(claims('password')), 'senha nunca abre /admin');
  assert.ok(!loginDeAdmin(claims('google.com', false)));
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
