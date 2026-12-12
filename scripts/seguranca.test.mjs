// Links assinados do R2 (Worker) e criptografia do token da Meta.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { conferirAssinatura, urlAssinada } from '../lib/assinatura.ts';
import { cifrar, decifrar } from '../lib/cripto.ts';

test('link assinado: válido, adulterado, vencido, outro segredo', async () => {
  const url = await urlAssinada('https://w', 'seg', 'publicacao/1/a.jpg', 3600, 1000);
  const u = new URL(url);
  const e = u.searchParams.get('e');
  const s = u.searchParams.get('s');
  assert.equal(u.pathname, '/m/publicacao/1/a.jpg');
  assert.equal(e, '4600');
  assert.ok(await conferirAssinatura('seg', 'publicacao/1/a.jpg', e, s, 2000));
  assert.ok(!(await conferirAssinatura('seg', 'publicacao/1/b.jpg', e, s, 2000)));
  assert.ok(!(await conferirAssinatura('seg', 'publicacao/1/a.jpg', e, s, 4601)));
  assert.ok(!(await conferirAssinatura('outro', 'publicacao/1/a.jpg', e, s, 2000)));
  assert.ok(!(await conferirAssinatura('seg', 'publicacao/1/a.jpg', '9999', s, 2000)));
  assert.ok(!(await conferirAssinatura('seg', 'x', null, null, 0)));
});

test('token cifrado: ida e volta, adulterado, chave errada, chave curta', () => {
  const k = randomBytes(32).toString('base64url');
  const c = cifrar('token-123', k);
  assert.match(c, /^v1\./);
  assert.notEqual(cifrar('token-123', k), c); // IV aleatório
  assert.equal(decifrar(c, k), 'token-123');
  const partes = c.split('.');
  partes[3] = Buffer.from('xx').toString('base64url');
  assert.throws(() => decifrar(partes.join('.'), k));
  assert.throws(() => decifrar(c, randomBytes(32).toString('base64url')));
  assert.throws(() => cifrar('t', 'curta'));
});
