import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { finalDe, formatoTiktokOk, lerTesteGoogle, resolverChaves, segredoParaSalvar } from '../lib/chaves.ts';
import { cifrar } from '../lib/cripto.ts';

const K = randomBytes(32).toString('base64url');
const ENV = { YOUTUBE_CLIENT_ID: 'env-id', YOUTUBE_CLIENT_SECRET: 'env-seg', TIKTOK_CLIENT_KEY: 'env-tk', TIKTOK_CLIENT_SECRET: 'env-tks', GEMINI_API_KEY: 'env-gem' };

test('resolverChaves: painel primeiro, decifrado', () => {
  const doc = { youtubeId: 'p-id', youtubeSegredoCifrado: cifrar('p-seg', K), tiktokChave: 'p-tk', tiktokSegredoCifrado: cifrar('p-tks', K), geminiCifrado: cifrar('p-gem', K) };
  const c = resolverChaves(doc, ENV, K);
  assert.deepEqual(c.youtube, { id: 'p-id', segredo: 'p-seg', origem: 'painel' });
  assert.deepEqual(c.tiktok, { chave: 'p-tk', segredo: 'p-tks', origem: 'painel' });
  assert.deepEqual(c.gemini, { chave: 'p-gem', origem: 'painel' });
});

test('resolverChaves: sem documento usa o ambiente; sem nada, null', () => {
  const c = resolverChaves(undefined, ENV, K);
  assert.deepEqual(c.youtube, { id: 'env-id', segredo: 'env-seg', origem: 'ambiente' });
  assert.deepEqual(c.gemini, { chave: 'env-gem', origem: 'ambiente' });
  assert.deepEqual(resolverChaves(undefined, {}, K), { youtube: null, tiktok: null, gemini: null, mercadoPago: null, instagram: null });
});

test('resolverChaves: par incompleto ou chave de cripto errada caem no ambiente, sem misturar', () => {
  assert.deepEqual(resolverChaves({ youtubeId: 'p-id' }, ENV, K).youtube, { id: 'env-id', segredo: 'env-seg', origem: 'ambiente' });
  const outra = randomBytes(32).toString('base64url');
  const doc = { youtubeId: 'p-id', youtubeSegredoCifrado: cifrar('p-seg', K), geminiCifrado: cifrar('p-gem', K) };
  assert.equal(resolverChaves(doc, ENV, outra).youtube.origem, 'ambiente');
  assert.equal(resolverChaves(doc, ENV, undefined).gemini.chave, 'env-gem');
  assert.equal(resolverChaves(doc, {}, outra).youtube, null);
});

test('Mercado Pago e app da Meta: só do banco, cifrados', () => {
  const c = resolverChaves({ mercadoPagoCifrado: cifrar('APP_USR-1', K), instagramId: '99', instagramSegredoCifrado: cifrar('seg', K) }, {}, K);
  assert.deepEqual([c.mercadoPago, c.instagram], [{ token: 'APP_USR-1' }, { id: '99', segredo: 'seg' }]);
  assert.equal(resolverChaves({ instagramId: '99' }, {}, K).instagram, null);
});

test('finalDe e formatoTiktokOk', () => {
  assert.equal(finalDe('GOCSPX-abcd1234'), '…1234');
  assert.equal(formatoTiktokOk('awabc12345'), true);
  assert.equal(formatoTiktokOk('a b'), false);
});

test('lerTesteGoogle: invalid_grant = cliente certo; invalid_client = errado', () => {
  assert.equal(lerTesteGoogle(400, { error: 'invalid_grant' }).ok, true);
  assert.equal(lerTesteGoogle(400, { error: 'redirect_uri_mismatch' }).ok, true);
  assert.match(lerTesteGoogle(401, { error: 'invalid_client' }).erro, /ID ou segredo/);
  assert.match(lerTesteGoogle(500, {}).erro, /HTTP 500/);
});

test('segredoParaSalvar: vazio mantém o atual só se o ID não mudou', () => {
  assert.deepEqual(segredoParaSalvar('id1', '', { id: 'id1', segredo: 's-atual' }), { ok: true, segredo: 's-atual' });
  assert.deepEqual(segredoParaSalvar('id2', 's-novo', { id: 'id1', segredo: 's-atual' }), { ok: true, segredo: 's-novo' });
  assert.match(segredoParaSalvar('id2', '', { id: 'id1', segredo: 's-atual' }).erro, /cole o segredo/i);
  assert.match(segredoParaSalvar('id1', '', null).erro, /cole o segredo/i);
});
