import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consultarEnvio, enviarBytes, lerSituacao, metadadosShort, urlAutorizacao, validarDestinos } from '../lib/youtube.ts';
import { decidir } from '../lib/fluxo.ts';
import { destinosDe } from '../lib/tipos.ts';

test('validarDestinos: ao menos um, YouTube só para vídeo, ordem fixa', () => {
  assert.deepEqual(validarDestinos(['youtube', 'instagram'], 'reel_hibrido'), { ok: true, destinos: ['instagram', 'youtube'] });
  assert.deepEqual(validarDestinos(['youtube', 'x'], 'reel_omni'), { ok: true, destinos: ['youtube'] });
  assert.match(validarDestinos([], 'reel_hibrido').erro, /pelo menos um/);
  assert.match(validarDestinos(['youtube'], 'carrossel').erro, /só recebe vídeo/);
  assert.deepEqual(validarDestinos(['instagram'], 'imagem').destinos, ['instagram']);
});

test('destinosDe: item antigo sem destinos é só Instagram', () => {
  assert.deepEqual(destinosDe({}), ['instagram']);
  assert.deepEqual(destinosDe({ destinos: [] }), ['instagram']);
  assert.deepEqual(destinosDe({ destinos: ['youtube'] }), ['youtube']);
});

test('metadadosShort: agenda nativa só com folga, título e selo de IA', () => {
  const agora = new Date('2026-12-10T12:00:00Z');
  const base = { legenda: '\nCafé <coado> em 3 passos\n#cafe', tituloYoutube: '', feitoComIa: undefined, agendadoPara: null };
  const m = metadadosShort(base, agora);
  assert.equal(m.snippet.title, 'Café coado em 3 passos');
  assert.ok(!m.snippet.description.includes('<'));
  assert.deepEqual(m.status, { privacyStatus: 'public', selfDeclaredMadeForKids: false, containsSyntheticMedia: true });

  const futuro = metadadosShort({ ...base, tituloYoutube: 'T'.repeat(150), feitoComIa: false, agendadoPara: '2026-12-11T09:00:00-03:00' }, agora);
  assert.equal(futuro.snippet.title.length, 100);
  assert.equal(futuro.status.privacyStatus, 'private');
  assert.equal(futuro.status.publishAt, '2026-12-11T12:00:00.000Z');
  assert.equal(futuro.status.containsSyntheticMedia, false);

  // Menos de 15 min: não dá tempo de agendar, publica na hora.
  const perto = metadadosShort({ ...base, agendadoPara: '2026-12-10T12:10:00Z' }, agora);
  assert.equal(perto.status.privacyStatus, 'public');
  assert.equal(perto.status.publishAt, undefined);
  assert.equal(metadadosShort({ ...base, legenda: '   ' }, agora).snippet.title, 'Short');
});

test('urlAutorizacao: offline + consent (refresh token) e estado', () => {
  const u = new URL(urlAutorizacao('cid', 'https://x/configuracoes/youtube', 'abc'));
  assert.equal(u.searchParams.get('access_type'), 'offline');
  assert.equal(u.searchParams.get('prompt'), 'consent');
  assert.equal(u.searchParams.get('state'), 'abc');
  assert.equal(u.searchParams.get('scope'), 'https://www.googleapis.com/auth/youtube');
});

test('lerSituacao: pronto, parcial, sem nada, vencida, erro', () => {
  assert.deepEqual(lerSituacao(200, null, { id: 'v1' }), { videoId: 'v1' });
  assert.deepEqual(lerSituacao(308, 'bytes=0-999', {}), { recebidos: 1000 });
  assert.deepEqual(lerSituacao(308, null, {}), { recebidos: 0 });
  assert.deepEqual(lerSituacao(410, null, {}), { vencida: true });
  assert.equal(lerSituacao(403, null, { error: { message: 'quota' } }), null);
});

test('retomada: consulta a sessão e manda só o que falta, com Content-Range', async () => {
  const original = globalThis.fetch;
  const pedidos = [];
  globalThis.fetch = async (url, init) => {
    pedidos.push({ url, headers: init.headers, tamanho: init.body?.length ?? 0 });
    if (!init.body) return new Response(null, { status: 308, headers: { range: 'bytes=0-5' } });
    return Response.json({ id: 'vid9' }, { status: 200 });
  };
  try {
    const bytes = new Uint8Array(10);
    const c = await consultarEnvio('https://sessao', 'tok', bytes.length);
    assert.deepEqual(c, { ok: true, situacao: { recebidos: 6 } });
    assert.equal(pedidos[0].headers['content-range'], 'bytes */10');
    const e = await enviarBytes('https://sessao', 'tok', bytes, 'video/mp4', 6);
    assert.deepEqual(e, { ok: true, videoId: 'vid9' });
    assert.equal(pedidos[1].headers['content-range'], 'bytes 6-9/10');
    assert.equal(pedidos[1].tamanho, 4);
    assert.ok(!JSON.stringify(e).includes('tok'));
  } finally {
    globalThis.fetch = original;
  }
});

test('aprovar continua a única transição para APROVADO', () => {
  assert.equal(decidir('PENDENTE_APROVACAO', 'aprovar'), 'APROVADO');
  assert.equal(decidir('APROVADO', 'aprovar'), null);
});
