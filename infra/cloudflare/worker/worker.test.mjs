// Worker de borda: upload autenticado no R2, download por link assinado, webhook da Evolution.
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { test } from 'node:test';
import { urlAssinada, urlEnvio } from '../../../lib/assinatura.ts';
import { assinarJwt, criarDocumento, tokenGoogle } from './firestoreRest.js';
import worker, { vigiarProcessador } from './worker.js';

function r2Falso() {
  const m = new Map();
  return {
    m,
    async put(chave, corpo, op) { m.set(chave, { dados: new Uint8Array(await new Response(corpo).arrayBuffer()), tipo: op?.httpMetadata?.contentType }); },
    async get(chave) { const o = m.get(chave); return o ? { body: o.dados, httpMetadata: { contentType: o.tipo }, size: o.dados.length } : null; },
    async head(chave) { const o = m.get(chave); return o ? { httpMetadata: { contentType: o.tipo }, size: o.dados.length } : null; },
    async delete(chave) { m.delete(chave); },
  };
}

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: 'w@p.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const env = () => ({ MIDIA: r2Falso(), ARQUIVOS_SEGREDO: 'arq', MIDIA_SEGREDO: 'mid', WHATSAPP_WEBHOOK_SEGREDO: 'zap', FIREBASE_SA_JSON: SA, FIREBASE_PROJECT_ID: 'proj' });
const req = (url, init) => new Request(`https://w${url}`, init);

function espiarFetch() {
  const chamadas = [];
  globalThis.fetch = async (url, init) => {
    chamadas.push({ url: String(url), init });
    if (String(url).includes('oauth2')) return Response.json({ access_token: 'tok', expires_in: 3600 });
    return Response.json({ name: 'doc' });
  };
  return chamadas;
}

test('PUT /arquivos exige o segredo e grava com content-type', async () => {
  const e = env();
  assert.equal((await worker.fetch(req('/arquivos/a/b.jpg', { method: 'PUT', body: 'x' }), e)).status, 401);
  const r = await worker.fetch(req('/arquivos/a/b.jpg', { method: 'PUT', body: 'jpeg!', headers: { authorization: 'Bearer arq', 'content-type': 'image/jpeg' } }), e);
  assert.equal(r.status, 201);
  assert.equal(e.MIDIA.m.get('a/b.jpg').tipo, 'image/jpeg');
  assert.equal((await worker.fetch(req('/arquivos/a%2F..%2Fx', { method: 'PUT', body: 'x', headers: { authorization: 'Bearer arq' } }), e)).status, 400);
  assert.equal((await worker.fetch(req('/arquivos/a/b.jpg', { method: 'DELETE', headers: { authorization: 'Bearer arq' } }), e)).status, 204);
  assert.equal(e.MIDIA.m.size, 0);
});

test('GET /m serve só com link válido', async () => {
  const e = env();
  await e.MIDIA.put('publicacao/1/a.jpg', 'jpeg!', { httpMetadata: { contentType: 'image/jpeg' } });
  const ok = new URL(await urlAssinada('https://w', 'mid', 'publicacao/1/a.jpg', 600));
  const r = await worker.fetch(req(ok.pathname + ok.search), e);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.equal(await r.text(), 'jpeg!');
  assert.equal(r.headers.get('content-disposition'), null, 'a Meta e as miniaturas recebem sem anexo');
  const anexo = await worker.fetch(req(`${ok.pathname}${ok.search}&baixar=${encodeURIComponent('postAI-1-1"\r\n;x')}`), e);
  assert.equal(anexo.headers.get('content-disposition'), 'attachment; filename="postAI-1-1x.jpg"');
  assert.equal((await worker.fetch(req(`${ok.pathname}?baixar=a`), e)).status, 403, 'baixar não dispensa a assinatura');
  const h = await worker.fetch(req(ok.pathname + ok.search, { method: 'HEAD' }), e);
  assert.equal(h.status, 200);
  assert.equal(h.headers.get('content-length'), '5');
  assert.equal((await worker.fetch(req(ok.pathname.replace('a.jpg', 'b.jpg') + ok.search), e)).status, 403);
  const vencido = new URL(await urlAssinada('https://w', 'mid', 'publicacao/1/a.jpg', 10, 1000));
  assert.equal((await worker.fetch(req(vencido.pathname + vencido.search), e)).status, 403);
  const inexistente = new URL(await urlAssinada('https://w', 'mid', 'publicacao/9.jpg', 600));
  assert.equal((await worker.fetch(req(inexistente.pathname + inexistente.search), e)).status, 404);
});

test('PUT /up: só com link de envio válido, só em envios/, só JPEG/MP4/MOV/WebM, com CORS', async () => {
  const e = env();
  const put = (u, tipo = 'image/jpeg') => worker.fetch(req(u.pathname + u.search, { method: 'PUT', body: 'jpeg!', headers: { 'content-type': tipo } }), e);
  const ok = new URL(await urlEnvio('https://w', 'mid', 'envios/a.jpg', 600));
  const r = await put(ok);
  assert.equal(r.status, 201);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  assert.equal(e.MIDIA.m.get('envios/a.jpg').tipo, 'image/jpeg');
  assert.equal((await put(ok, 'text/html')).status, 415);
  // Animação da logo em WebM (com transparência).
  const webm = new URL(await urlEnvio('https://w', 'mid', 'envios/b.webm', 600));
  assert.equal((await put(webm, 'video/webm')).status, 201);
  const pre = await worker.fetch(req(ok.pathname, { method: 'OPTIONS' }), e);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-methods'), 'PUT');
  // Link de download não serve para enviar, e o de envio não serve para baixar.
  const baixar = new URL(await urlAssinada('https://w', 'mid', 'envios/a.jpg', 600));
  assert.equal((await put(new URL(`https://w/up/envios/a.jpg${baixar.search}`))).status, 403);
  assert.equal((await worker.fetch(req(`/m/envios/a.jpg${ok.search}`), e)).status, 403);
  // Fora de envios/ (ex.: a logo da marca) é recusado mesmo assinado.
  assert.equal((await put(new URL(await urlEnvio('https://w', 'mid', 'marca/logo', 600)))).status, 403);
  assert.equal((await put(new URL(await urlEnvio('https://w', 'mid', 'envios/b.jpg', 10, 1000)))).status, 403, 'vencido');
});

test('webhook: segredo errado 404, fromMe ignorado, mensagem gravada no Firestore', async () => {
  const chamadas = espiarFetch();
  const e = env();
  const corpo = (fromMe, texto) => JSON.stringify({ event: 'messages.upsert', data: { key: { remoteJid: '5521999@s.whatsapp.net', fromMe }, message: { conversation: texto } } });
  assert.equal((await worker.fetch(req('/whatsapp/errado', { method: 'POST', body: corpo(false, 'A 1') }), e)).status, 404);
  assert.equal((await worker.fetch(req('/whatsapp/zap', { method: 'POST', body: corpo(true, 'A 1') }), e)).status, 200);
  assert.equal(chamadas.length, 0);
  assert.equal((await worker.fetch(req('/whatsapp/zap', { method: 'POST', body: '{"event":"connection.update"}' }), e)).status, 200);
  assert.equal(chamadas.length, 0);
  assert.equal((await worker.fetch(req('/whatsapp/zap', { method: 'POST', body: corpo(false, 'A 1') }), e)).status, 200);
  const doc = chamadas.find((c) => c.url.includes('/documents/entradaWhatsapp'));
  assert.ok(doc, 'gravou em entradaWhatsapp');
  assert.ok(doc.url.startsWith('https://firestore.googleapis.com/v1/projects/proj/databases/(default)/documents/'));
  const campos = JSON.parse(doc.init.body).fields;
  assert.equal(campos.texto.stringValue, 'A 1');
  assert.equal(campos.jid.stringValue, '5521999@s.whatsapp.net');
  assert.equal(doc.init.headers.authorization, 'Bearer tok');
});

test('rotas desconhecidas → 404', async () => {
  assert.equal((await worker.fetch(req('/'), env())).status, 404);
});

test('JWT RS256 da conta de serviço confere com a chave pública', async () => {
  const jwt = await assinarJwt(SA, 1000);
  const [h, p, s] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'RS256', typ: 'JWT' });
  const carga = JSON.parse(Buffer.from(p, 'base64url'));
  assert.equal(carga.iss, 'w@p.iam.gserviceaccount.com');
  assert.equal(carga.scope, 'https://www.googleapis.com/auth/datastore');
  assert.equal(carga.aud, 'https://oauth2.googleapis.com/token');
  assert.equal(carga.exp - carga.iat, 3600);
  const v = createVerify('RSA-SHA256');
  v.update(`${h}.${p}`);
  assert.ok(v.verify(publicKey, Buffer.from(s, 'base64url')));
});

test('tokenGoogle reusa o token até 5 min antes de vencer', async () => {
  const chamadas = espiarFetch();
  // outra conta: o cache é por conta, e o teste do webhook já guardou um token para SA
  const SA2 = JSON.stringify({ ...JSON.parse(SA), client_email: 'outra@p.iam.gserviceaccount.com' });
  assert.equal(await tokenGoogle(SA2, 5000), 'tok');
  assert.equal(await tokenGoogle(SA2, 5000 + 3000), 'tok');
  assert.equal(chamadas.filter((c) => c.url.includes('oauth2')).length, 1);
  await tokenGoogle(SA2, 5000 + 3400);
  assert.equal(chamadas.filter((c) => c.url.includes('oauth2')).length, 2);
  await criarDocumento('proj', 'col', { a: 'b' }, 'tok');
});

test('webhook: remetente @lid usa o número de remoteJidAlt/senderPn', async () => {
  const chamadas = espiarFetch();
  const corpo = (key) => JSON.stringify({ event: 'messages.upsert', data: { key: { fromMe: false, ...key }, message: { extendedTextMessage: { text: 'R 2 mais curto' } } } });
  await worker.fetch(req('/whatsapp/zap', { method: 'POST', body: corpo({ remoteJid: '9876@lid', remoteJidAlt: '5521999@s.whatsapp.net' }) }), env());
  await worker.fetch(req('/whatsapp/zap', { method: 'POST', body: corpo({ remoteJid: '9876@lid', senderPn: '5521888@s.whatsapp.net' }) }), env());
  const jids = chamadas.filter((c) => c.url.includes('entradaWhatsapp')).map((c) => JSON.parse(c.init.body).fields);
  assert.deepEqual(jids.map((f) => f.jid.stringValue), ['5521999@s.whatsapp.net', '5521888@s.whatsapp.net']);
  assert.equal(jids[0].texto.stringValue, 'R 2 mais curto');
});

test('vigia: processador sem sinal há 15 min → 1 e-mail com a chave da parada; com sinal recente, nada', async () => {
  const visto = '2026-12-14T18:00:00.000Z';
  const chamadas = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    chamadas.push({ url: u, init });
    if (u.includes('oauth2')) return Response.json({ access_token: 'tok', expires_in: 3600 });
    if (u.endsWith('sistema/processador')) return Response.json({ fields: { vistoEm: { stringValue: visto } } });
    if (u.endsWith('config/notificacoes')) return Response.json({ fields: { email: { stringValue: 'dono@exemplo.com' }, eventos: { mapValue: { fields: { erro: { booleanValue: true } } } } } });
    if (u.includes('resend')) return Response.json({ id: 're_1' });
    return new Response(null, { status: 404 });
  };
  const e = { ...env(), RESEND_API_KEY: 're_k' };
  assert.equal(await vigiarProcessador(e, Date.parse(visto) + 10 * 60_000), 'ok');
  assert.equal(chamadas.filter((c) => c.url.includes('resend')).length, 0);
  assert.match(await vigiarProcessador(e, Date.parse(visto) + 20 * 60_000), /e-mail enviado/);
  const envio = chamadas.find((c) => c.url.includes('resend'));
  assert.equal(envio.init.headers['idempotency-key'], 'parado_2026-12-14T18_00_00_000Z');
  assert.ok(envio.init.headers['user-agent']);
  assert.deepEqual(JSON.parse(envio.init.body).to, ['dono@exemplo.com']);
  assert.equal(await vigiarProcessador({ ...env() }, Date.now()), 'sem RESEND_API_KEY');
});

test('GET /w: leva ao WhatsApp e conta gente uma vez; robô e repetição não contam', async () => {
  const chamadas = [];
  globalThis.fetch = async (url, init) => {
    chamadas.push({ url: String(url), init });
    if (String(url).includes('oauth2')) return Response.json({ access_token: 'tok', expires_in: 3600 });
    if (String(url).endsWith('links/padaria')) return Response.json({ fields: { marca: { stringValue: 'padaria-x1' }, telefone: { stringValue: '5521999998888' }, mensagem: { stringValue: 'Oi & tudo?' } } });
    if (String(url).includes('/links/')) return new Response(null, { status: 404 });
    return Response.json({});
  };
  const espera = [];
  const ctx = { waitUntil: (p) => espera.push(p) };
  const ir = (caminho, ua = 'Mozilla/5.0 Instagram 300', ip = '1.1.1.1') => worker.fetch(req(caminho, { headers: { 'user-agent': ua, 'cf-connecting-ip': ip } }), env(), ctx);
  const r = await ir('/w/padaria');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://wa.me/5521999998888?text=Oi%20%26%20tudo%3F');
  await ir('/w/padaria');
  await ir('/w/padaria', 'facebookexternalhit/1.1', '2.2.2.2');
  assert.equal((await ir('/w/padaria/57', undefined, '3.3.3.3')).status, 302);
  await Promise.all(espera);
  const somas = chamadas.filter((c) => c.url.endsWith(':commit')).map((c) => JSON.parse(c.init.body).writes[0]);
  assert.equal(somas.length, 2);
  assert.match(somas[0].update.name, /marcas\/padaria-x1\/cliquesLink\/\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(somas.map((s) => s.updateTransforms.map((t) => t.fieldPath)), [['total', 'bio'], ['total', 'p57']]);
  for (const ruim of ['/w/nao-existe', '/w/A', '/w/padaria/x', '/w/padaria/1/2', '/w/..%2Fx']) assert.equal((await ir(ruim)).status, 404, ruim);
});
