/**
 * kinamidia-worker — só a borda pública (arquitetura "VM processa, Worker na borda"):
 *   PUT/DELETE /arquivos/<chave>   upload no R2, com `Bearer ARQUIVOS_SEGREDO` (usado pelo processador da VM)
 *   GET/HEAD   /m/<chave>?e=&s=    download por link assinado (a Meta busca a mídia aqui); `&baixar=<nome>` manda como anexo
 *   PUT        /up/envios/<arq>?e=&s= envio direto do navegador do painel (JPEG, MP4, MOV, WebM), por link assinado só para envio
 *   POST       /whatsapp/<segredo> webhook da Evolution → grava em `entradaWhatsapp`
 *   cron 15 min                    vigia: processador sem sinal há 15 min → e-mail pela Resend (uma vez por parada)
 * Plano grátis: 10 ms de CPU por requisição; esperar `fetch`/R2 não conta CPU.
 */
import { alvoDeEnvio, conferirAssinatura } from '../../../lib/assinatura.ts';
import { PAINEL_URL_PADRAO, enviarResend, montarEmail } from '../../../lib/emails.ts';
import { criarDocumento, lerDocumento, tokenGoogle } from './firestoreRest.js';

const nada = (status) => new Response(null, { status });

/** Chave do R2 a partir do caminho: decodificada, sem `..`, sem partes vazias. */
function chaveDe(resto) {
  let chave;
  try { chave = decodeURIComponent(resto); } catch { return null; }
  const partes = chave.split('/');
  if (!chave || partes.some((p) => p === '' || p === '.' || p === '..')) return null;
  return chave;
}

async function igualSeguro(a, b) {
  const h = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let dif = 0;
  for (let i = 0; i < x.length; i++) dif |= x[i] ^ y[i];
  return dif === 0;
}

async function arquivos(req, env, resto) {
  const auth = req.headers.get('authorization') ?? '';
  if (!env.ARQUIVOS_SEGREDO || !(await igualSeguro(auth, `Bearer ${env.ARQUIVOS_SEGREDO}`))) return nada(401);
  const chave = chaveDe(resto);
  if (!chave) return nada(400);
  if (req.method === 'PUT') {
    await env.MIDIA.put(chave, req.body, { httpMetadata: { contentType: req.headers.get('content-type') ?? 'application/octet-stream' } });
    return nada(201);
  }
  if (req.method === 'DELETE') {
    await env.MIDIA.delete(chave);
    return nada(204);
  }
  return nada(405);
}

async function midia(req, env, resto, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return nada(405);
  const chave = chaveDe(resto);
  if (!chave || !(await conferirAssinatura(env.MIDIA_SEGREDO, chave, url.searchParams.get('e'), url.searchParams.get('s')))) return nada(403);
  const obj = req.method === 'HEAD' ? await env.MIDIA.head(chave) : await env.MIDIA.get(chave);
  if (!obj) return nada(404);
  const headers = { 'content-type': obj.httpMetadata?.contentType ?? 'application/octet-stream', 'content-length': String(obj.size), 'cache-control': 'private, max-age=300' };
  // Fora da assinatura: só muda o nome do arquivo salvo, por isso só letras, números, _ e -.
  const nome = url.searchParams.get('baixar')?.replace(/[^\w-]/g, '');
  if (nome) headers['content-disposition'] = `attachment; filename="${nome}${chave.match(/\.\w+$/)?.[0] ?? ''}"`;
  return new Response(req.method === 'HEAD' ? null : obj.body, { status: 200, headers });
}

// O link assinado é a autorização; a origem do painel não precisa ser fixada.
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'PUT', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' };
const TIPOS_ENVIO = ['image/jpeg', 'video/mp4', 'video/quicktime', 'video/webm'];

async function envio(req, env, resto, url) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const resposta = (status) => new Response(null, { status, headers: CORS });
  if (req.method !== 'PUT') return resposta(405);
  const chave = chaveDe(resto);
  if (!chave?.startsWith('envios/') || !(await conferirAssinatura(env.MIDIA_SEGREDO, alvoDeEnvio(chave), url.searchParams.get('e'), url.searchParams.get('s')))) return resposta(403);
  const tipo = req.headers.get('content-type') ?? '';
  if (!TIPOS_ENVIO.includes(tipo) || !req.body) return resposta(415);
  await env.MIDIA.put(chave, req.body, { httpMetadata: { contentType: tipo } });
  return resposta(201);
}

/** Contas novas chegam como `…@lid`; o número real vem em remoteJidAlt (Baileys) ou senderPn. */
function remetente(key) {
  const jid = String(key.remoteJid ?? '');
  return jid.endsWith('@lid') ? String(key.remoteJidAlt ?? key.senderPn ?? jid) : jid;
}

async function whatsapp(req, env, segredo) {
  if (req.method !== 'POST' || !env.WHATSAPP_WEBHOOK_SEGREDO || !(await igualSeguro(segredo, env.WHATSAPP_WEBHOOK_SEGREDO))) return nada(404);
  let evento;
  try { evento = await req.json(); } catch { return nada(200); }
  const d = evento?.data;
  if (evento?.event !== 'messages.upsert' || !d?.key || d.key.fromMe) return nada(200);
  const texto = d.message?.conversation ?? d.message?.extendedTextMessage?.text ?? '';
  const token = await tokenGoogle(env.FIREBASE_SA_JSON);
  await criarDocumento(env.FIREBASE_PROJECT_ID, 'entradaWhatsapp', { jid: remetente(d.key), texto, recebidoEm: new Date().toISOString() }, token);
  return nada(200);
}

const PARADO_MS = 15 * 60_000;

/** Lê `sistema/processador.vistoEm`; se passou de 15 min, avisa por e-mail. A chave da Resend é o último sinal: 1 e-mail por parada. */
export async function vigiarProcessador(env, agora = Date.now()) {
  if (!env.RESEND_API_KEY || !env.FIREBASE_SA_JSON) return 'sem RESEND_API_KEY';
  const token = await tokenGoogle(env.FIREBASE_SA_JSON);
  const [sis, cfg] = await Promise.all([lerDocumento(env.FIREBASE_PROJECT_ID, 'sistema/processador', token), lerDocumento(env.FIREBASE_PROJECT_ID, 'config/notificacoes', token)]);
  const visto = sis?.vistoEm;
  if (!visto) return 'sem sinal registrado';
  const parado = agora - Date.parse(visto);
  if (parado < PARADO_MS) return 'ok';
  if (!cfg?.email || cfg.eventos?.erro === false) return 'parado; sem destinatário ou evento desligado';
  const min = Math.floor(parado / 60_000);
  const e = montarEmail(
    [{ id: 'parado', tipo: 'erro', titulo: `Processador parado há ${min} min`, texto: `O último sinal da VM foi em ${new Date(visto).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. Gerações, publicações e aprovações pelo WhatsApp estão paradas até ele voltar.`, link: '/', lida: false, criadaEm: visto, email: { estado: 'pendente', envioId: null } }],
    env.PAINEL_URL || PAINEL_URL_PADRAO,
  );
  const r = await enviarResend({ chaveApi: env.RESEND_API_KEY, de: env.RESEND_FROM || 'postAI <onboarding@resend.dev>', para: cfg.email, ...e, chave: `parado_${visto.replace(/[^\w-]+/g, '_')}` });
  return r.ok ? `parado há ${min} min; e-mail enviado` : `parado há ${min} min; e-mail falhou: ${r.erro}`;
}

export default {
  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(vigiarProcessador(env).then((r) => console.log(`vigia: ${r}`), (e) => console.error(`vigia: ${String(e)}`)));
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    const [, rota, ...resto] = url.pathname.split('/');
    if (rota === 'arquivos') return arquivos(req, env, resto.join('/'));
    if (rota === 'm') return midia(req, env, resto.join('/'), url);
    if (rota === 'up') return envio(req, env, resto.join('/'), url);
    if (rota === 'whatsapp' && resto.length === 1) return whatsapp(req, env, resto[0]);
    return nada(404);
  },
};
