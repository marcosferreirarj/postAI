import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enviarPartes, erroTiktok, horaDoTiktok, iniciarRascunho, lerSituacao, planoDePartes, renovar, urlAutorizacao } from '../lib/tiktok.ts';
import { validarDestinos } from '../lib/youtube.ts';

test('planoDePartes: exemplo oficial, arquivo pequeno, médio e grande', () => {
  // Exemplo da documentação: 50.000.123 bytes em partes de 10.000.000 → 5 partes, a última com o resto.
  const p = planoDePartes(50_000_123);
  assert.equal(p.parte, 10_000_000);
  assert.equal(p.total, 5);
  assert.deepEqual(p.faixas.at(-1), [40_000_000, 50_000_122]);
  assert.equal(p.faixas.at(-1)[1] - p.faixas.at(-1)[0] + 1, 10_000_123);
  assert.deepEqual(planoDePartes(3_000_000), { parte: 3_000_000, total: 1, faixas: [[0, 2_999_999]] });
  assert.deepEqual(planoDePartes(9_999_999).faixas, [[0, 9_999_998]]);
  const grande = planoDePartes(100 * 1024 * 1024);
  assert.equal(grande.total, 10);
  // Faixas contíguas e a última abaixo de 128 MB.
  for (let i = 1; i < grande.faixas.length; i++) assert.equal(grande.faixas[i][0], grande.faixas[i - 1][1] + 1);
  assert.ok(grande.faixas.at(-1)[1] - grande.faixas.at(-1)[0] + 1 < 128 * 1024 * 1024);
});

test('urlAutorizacao: escopos, estado e redirect', () => {
  const u = new URL(urlAutorizacao('ck', 'https://x/configuracoes/tiktok', 'abc'));
  assert.equal(u.origin + u.pathname, 'https://www.tiktok.com/v2/auth/authorize/');
  assert.equal(u.searchParams.get('client_key'), 'ck');
  assert.equal(u.searchParams.get('scope'), 'user.info.basic,video.upload');
  assert.equal(u.searchParams.get('state'), 'abc');
  assert.equal(u.searchParams.get('response_type'), 'code');
});

test('lerSituacao e horaDoTiktok', () => {
  assert.equal(lerSituacao('SEND_TO_USER_INBOX'), 'entregue');
  assert.equal(lerSituacao('PUBLISH_COMPLETE'), 'entregue');
  assert.equal(lerSituacao('PROCESSING_UPLOAD'), 'processando');
  assert.equal(lerSituacao('FAILED'), 'falhou');
  assert.equal(lerSituacao(''), 'falhou');
  assert.ok(horaDoTiktok('APROVADO') && horaDoTiktok('PUBLICADO') && horaDoTiktok('ERRO'));
  assert.ok(!horaDoTiktok('AGENDADO') && !horaDoTiktok('PENDENTE_APROVACAO'));
});

test('erroTiktok: formato da API e do OAuth', () => {
  assert.equal(erroTiktok(200, { error: { code: 'ok', message: '' } }), null);
  assert.match(erroTiktok(401, { error: { code: 'access_token_invalid', message: 'x' } }), /HTTP 401: access_token_invalid/);
  assert.match(erroTiktok(400, { error: 'invalid_grant', error_description: 'expired' }), /invalid_grant expired/);
  assert.equal(erroTiktok(200, { access_token: 'a' }), null);
});

test('validarDestinos: TikTok só com vídeo, qualquer combinação', () => {
  assert.deepEqual(validarDestinos(['tiktok'], 'reel_hibrido'), { ok: true, destinos: ['tiktok'] });
  assert.deepEqual(validarDestinos(['tiktok', 'instagram', 'youtube'], 'reel_omni').destinos, ['instagram', 'youtube', 'tiktok']);
  assert.match(validarDestinos(['tiktok'], 'imagem').erro, /TikTok só recebe vídeo/);
});

async function comFetch(responder, fn) {
  const original = globalThis.fetch;
  const pedidos = [];
  globalThis.fetch = async (url, init) => {
    pedidos.push({ url: String(url), init });
    return responder(String(url), init, pedidos.length);
  };
  try {
    return await fn(pedidos);
  } finally {
    globalThis.fetch = original;
  }
}

test('renovar: devolve o refresh NOVO e as validades; erro sem vazar token', async () => {
  const agora = Date.now();
  await comFetch(
    () => Response.json({ access_token: 'acc2', expires_in: 7200, refresh_token: 'ref2', refresh_expires_in: 15_552_000 }),
    async (pedidos) => {
      const r = await renovar('ref1', 'ck', 'seg');
      assert.equal(r.ok, true);
      assert.equal(r.refresh, 'ref2');
      assert.ok(r.acessoVenceEm >= agora + 7_200_000);
      assert.ok(Date.parse(r.refreshVenceEm) >= agora + 15_552_000_000);
      const corpo = new URLSearchParams(pedidos[0].init.body);
      assert.equal(corpo.get('grant_type'), 'refresh_token');
      assert.equal(corpo.get('refresh_token'), 'ref1');
    },
  );
  await comFetch(
    () => Response.json({ error: 'invalid_grant', error_description: 'Refresh token is invalid or expired.' }, { status: 400 }),
    async () => {
      const r = await renovar('ref-secreto', 'ck', 'seg');
      assert.equal(r.ok, false);
      assert.match(r.erro, /reconecte/);
      assert.ok(!r.erro.includes('ref-secreto'));
    },
  );
});

test('iniciarRascunho: corpo do FILE_UPLOAD e limite de 5 pendentes', async () => {
  await comFetch(
    () => Response.json({ data: { publish_id: 'v_inbox_file~1', upload_url: 'https://up' }, error: { code: 'ok', message: '' } }),
    async (pedidos) => {
      const r = await iniciarRascunho('tok', 50_000_123);
      assert.deepEqual(r, { ok: true, publishId: 'v_inbox_file~1', uploadUrl: 'https://up' });
      assert.deepEqual(JSON.parse(pedidos[0].init.body), { source_info: { source: 'FILE_UPLOAD', video_size: 50_000_123, chunk_size: 10_000_000, total_chunk_count: 5 } });
      assert.equal(pedidos[0].init.headers.authorization, 'Bearer tok');
    },
  );
  await comFetch(
    () => Response.json({ error: { code: 'spam_risk_too_many_pending_share', message: 'cap' } }, { status: 403 }),
    async () => {
      const r = await iniciarRascunho('tok', 1000);
      assert.equal(r.ok, false);
      assert.equal(r.limite, true);
    },
  );
});

test('enviarPartes: partes em ordem com Content-Range; 206 até a última, 201 no fim', async () => {
  const bytes = new Uint8Array(25_000_000);
  await comFetch(
    (_url, _init, n) => new Response(null, { status: n === 2 ? 201 : 206 }),
    async (pedidos) => {
      assert.deepEqual(await enviarPartes('https://up', bytes, 'video/mp4'), { ok: true });
      assert.equal(pedidos.length, 2);
      assert.equal(pedidos[0].init.headers['content-range'], 'bytes 0-9999999/25000000');
      assert.equal(pedidos[1].init.headers['content-range'], 'bytes 10000000-24999999/25000000');
      assert.equal(pedidos[1].init.body.length, 15_000_000);
    },
  );
  await comFetch(
    () => new Response(null, { status: 403 }),
    async () => {
      const r = await enviarPartes('https://up', bytes, 'video/mp4');
      assert.match(r.erro, /parte 1\/2.*vencido/);
    },
  );
});
