/**
 * Teste de ponta a ponta do SaaS no emulador do Firebase: nada toca em produção (projeto `demo-*`, chaves falsas, Worker
 * e Evolution falsos). Precisa do Java e do `firebase` CLI; a verificação da Cloudflare usa as chaves oficiais de teste.
 *   npm run e2e            roda tudo e grava as capturas em .e2e/
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { getFirestore } from 'firebase-admin/firestore';
import { initializeApp } from 'firebase-admin/app';
import { CLIENTE_PRINCIPAL } from '../lib/clientes.ts';
import { competencia } from '../lib/orcamento.ts';

const PROJETO = process.env.GCLOUD_PROJECT ?? '';
if (!PROJETO.startsWith('demo-') || !process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Rode com `npm run e2e`: só no emulador.');

const PORTA = 3005;
const BASE = `http://localhost:${PORTA}`;
const PASTA = '.e2e';
const DONO = 'dono@teste.com';
const BYPASS = 'b'.repeat(40);
mkdirSync(PASTA, { recursive: true });

/** Situação da Meta e do Mercado Pago falsos (scripts/e2e-redes.mjs) e o que o painel pediu a eles. */
const redes = (estado) => writeFileSync(`${PASTA}/redes.json`, JSON.stringify(estado));
const pedidos = () => (existsSync(`${PASTA}/redes.log`) ? readFileSync(`${PASTA}/redes.log`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
rmSync(`${PASTA}/redes.log`, { force: true });
redes({ pago: false, cliente: '' });

const JPG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
const worker = createServer((req, res) => {
  const status = req.method === 'PUT' ? 201 : req.method === 'DELETE' ? 204 : 200;
  res.writeHead(status, { 'content-type': 'image/jpeg' }).end(req.method === 'GET' ? JPG : undefined);
}).listen(0);
const WORKER_URL = `http://localhost:${worker.address().port}`;

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
export const AMBIENTE = {
  ...process.env,
  NODE_OPTIONS: `--import ${pathToFileURL(resolve('scripts/e2e-redes.mjs'))}`,
  E2E_REDES: resolve(PASTA),
  FIREBASE_PROJECT_ID: PROJETO,
  FIREBASE_CLIENT_EMAIL: `teste@${PROJETO}.iam.gserviceaccount.com`,
  FIREBASE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  NEXT_PUBLIC_FIREBASE_API_KEY: 'falsa',
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJETO,
  PAINEL_EMAILS: DONO,
  PAINEL_BYPASS_LOCAL: BYPASS,
  POSTAI_CHAVE_CRIPTO: Buffer.alloc(32, 7).toString('base64url'),
  WORKER_URL,
  MIDIA_SEGREDO: 'segredo-de-teste',
  ARQUIVOS_SEGREDO: 'segredo-de-teste',
  EVOLUTION_URL: WORKER_URL,
  EVOLUTION_APIKEY: 'x',
  GEMINI_API_KEY: '',
  RESEND_API_KEY: '',
  YOUTUBE_CLIENT_ID: '',
  YOUTUBE_CLIENT_SECRET: '',
  TIKTOK_CLIENT_KEY: '',
  TIKTOK_CLIENT_SECRET: '',
};

initializeApp({ projectId: PROJETO });
const db = getFirestore();

const item = (n, x = {}) => ({
  codigo: n, fila: 'post', formato: 'carrossel', status: 'PENDENTE_APROVACAO', etapa: null, tema: 'Pães', temaId: null, legenda: `Legenda do post ${n} #pao`, nota: 8.5, reescritas: 0, tentativas: 0,
  arquivos: [{ chave: `imagens/${n}/capa.jpg`, tipo: 'imagem' }, { chave: `imagens/${n}/lamina-1.jpg`, tipo: 'imagem' }], destinos: ['instagram'], agendadoPara: null, publicadoEm: null,
  criadoEm: '2026-12-10T12:00:00.000Z', atualizadoEm: '2026-12-10T12:00:00.000Z', reservaRestante: 0, problemasRubrica: [], textoAlt: '', ...x,
});

/** Dados do canal dark parecidos com os de verdade: servem também para comparar telas (scripts/e2e-comparar.mjs). */
export async function semearDono() {
  const mes = competencia(new Date());
  const { id, ...dono } = CLIENTE_PRINCIPAL;
  const docs = {
    [`admins/${DONO}`]: { em: '2026-12-13' },
    [`clientes/${id}`]: dono,
    'config/perfil': { username: 'canal', igUserId: '1', numeroWhatsapp: '5521999990000', tokenCifrado: 'x', tokenExpiraEm: '2027-02-01T00:00:00.000Z', sobreNegocio: 'Curiosidades' },
    'config/orcamento': { teto: 60, alertas: [50, 80, 95] },
    [`custosMes/${mes}`]: { real: 12.34, reservado: 1.2, alertasEnviados: [] },
    'temas/t1': { tema: 'Ilhas', briefing: 'x', formatoPadrao: 'reel_omni', fila: 'video', prioridade: 3, ativo: true, destinos: ['instagram', 'youtube'], pauta: [], criadoEm: '2026-12-01T00:00:00.000Z', usos: 0 },
    'agendas/a1': { fila: 'post', dias: [1, 3, 5], horarios: ['09:00'], ativo: true },
    'itens/11': item(11, { formato: 'reel_omni', fila: 'video', destinos: ['instagram', 'youtube'], arquivos: [{ chave: 'videos/11/reel.mp4', tipo: 'video' }] }),
    'itens/12': item(12),
    'custos/c1': { item: '12', custo: 1.2, etapa: 'capa', em: '2026-12-10T12:00:00.000Z', mes },
  };
  for (const [p, d] of Object.entries(docs)) await db.doc(p).set(d);
}

/** `next dev` com o ambiente isolado; devolve a função que o encerra. */
export async function subirPainel(pasta = process.cwd(), porta = PORTA) {
  const p = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', String(porta)], { cwd: pasta, env: AMBIENTE, stdio: ['ignore', 'pipe', 'pipe'] });
  let saida = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (saida += d));
  for (let i = 0; i < 120; i++) {
    if (p.exitCode !== null) throw new Error(`next dev saiu:\n${saida}`);
    if (await fetch(`http://localhost:${porta}/login`).then((r) => r.ok, () => false)) return { parar: () => p.kill(), log: () => saida };
    await new Promise((r) => setTimeout(r, 1000));
  }
  p.kill();
  throw new Error(`next dev não respondeu:\n${saida}`);
}

export async function comoDono(navegador, porta = PORTA) {
  const c = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  await c.addCookies([{ name: '__bypass_local', value: BYPASS, url: `http://localhost:${porta}`, httpOnly: true, sameSite: 'Lax' }]);
  return c;
}

/** Erros do React e do Next no navegador (hidratação, chave repetida…), por página. */
const consoleRuim = [];
const ouvir = (c) =>
  c.on('console', (m) => {
    if (m.type() === 'error' && !/caret-color|Failed to load resource|turnstile|challenges\.cloudflare|preload/i.test(m.text())) consoleRuim.push(`${m.page()?.url()}: ${m.text().slice(-900)}`);
  });

const passos = [];
const passo = async (nome, fn) => {
  await fn();
  passos.push(nome);
  console.log(`ok  ${nome}`);
};

async function senhaPeloConvite(email, senha) {
  const r = await (await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJETO}/oobCodes`)).json();
  const codigo = r.oobCodes.filter((c) => c.email === email && c.requestType === 'PASSWORD_RESET').at(-1);
  assert.ok(codigo, `convite de ${email} não saiu`);
  const t = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ oobCode: codigo.oobCode, newPassword: senha }) });
  assert.ok(t.ok, await t.text());
}

async function main() {
  await semearDono();
  const painel = await subirPainel();
  const navegador = await chromium.launch();
  const foto = (pg, nome) => pg.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: true });
  const entrar = async (email, senha) => {
    const c = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-BR' });
    ouvir(c);
    const pg = await c.newPage();
    await pg.goto(`${BASE}/login`);
    await pg.fill('input[name=email]', email);
    await pg.fill('input[name=senha]', senha);
    await pg.locator('button[type=submit]:not([disabled])').click({ timeout: 60_000 });
    return { c, pg };
  };
  const criar = async (pg, { nome, tipo, email }) => {
    await pg.goto(`${BASE}/admin/clientes/novo`);
    await pg.getByRole('button', { name: tipo === 'loja' ? 'Loja' : 'Agência', exact: true }).click();
    await pg.fill('input[name=nome]', nome);
    await pg.fill('input[name=email]', email);
    await pg.fill('input[name=whatsapp]', '5521988887777');
    await pg.getByRole('button', { name: 'Criar e mandar o convite' }).click();
    await pg.waitForURL(/admin\/clientes\/(?!novo)/);
    return new URL(pg.url()).pathname.split('/').at(-1);
  };

  try {
    const dono = await comoDono(navegador);
    ouvir(dono);
    const pd = await dono.newPage();
    let loja, agencia, marcaLoja;

    await passo('dono: painel completo e link do Admin', async () => {
      await pd.goto(BASE);
      for (const t of ['Custos', 'Piloto automático', 'Experimentos', 'Admin']) await pd.getByRole('link', { name: t, exact: true }).first().waitFor();
      assert.equal(await pd.getByRole('link', { name: 'Uso do plano' }).count(), 0);
      await foto(pd, 'dono-inicio');
    });

    let acaoDoDono;
    await passo('admin: lista, novo cliente loja e agência', async () => {
      await pd.goto(`${BASE}/admin`);
      await pd.getByText('Meu canal').first().waitFor();
      loja = await criar(pd, { nome: 'Padaria do Zé', tipo: 'loja', email: 'ze@padaria.com' });
      await foto(pd, 'admin-cliente');
      agencia = await criar(pd, { nome: 'Agência Norte', tipo: 'agencia', email: 'ana@norte.com' });
      await pd.goto(`${BASE}/admin`);
      await foto(pd, 'admin-lista');
      marcaLoja = (await db.collection('marcas').where('clienteId', '==', loja).get()).docs[0].id;
      // Guarda a chamada de uma ação só do dono, para repetir com a sessão da loja.
      await pd.goto(`${BASE}/custos`);
      const campo = pd.locator('input[type=number]').first();
      const espera = pd.waitForRequest((r) => r.method() === 'POST' && !!r.headers()['next-action']);
      await campo.fill('61');
      await campo.blur();
      const r = await espera;
      acaoDoDono = { id: r.headers()['next-action'], corpo: r.postData(), tipo: r.headers()['content-type'] };
      await pd.waitForTimeout(1500);
      assert.equal((await db.doc('config/orcamento').get()).get('teto'), 61);
    });

    await db.doc(`marcas/${marcaLoja}/itens/57`).set(item(57));
    await db.doc(`marcas/${marcaLoja}/custos/c9`).set({ item: '57', custo: 1.2, etapa: 'capa', em: '2026-12-10T12:00:00.000Z', mes: competencia(new Date()) });

    await passo('login: senha errada e conta criada por fora não entram', async () => {
      const { c, pg } = await entrar('ze@padaria.com', 'errada-123');
      await pg.getByRole('alert').first().waitFor();
      assert.match(pg.url(), /login/);
      await c.close();
      await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'intruso@x.com', password: 'senha-123', returnSecureToken: true }) });
      const i = await entrar('intruso@x.com', 'senha-123');
      await i.pg.getByRole('alert').first().waitFor();
      await i.c.close();
      const semCaptcha = await fetch(`${BASE}/api/sessao/senha`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'ze@padaria.com', senha: 'x' }) });
      assert.equal(semCaptcha.status, 400);
    });

    let cz, pz;
    await passo('loja: convite, senha, aceite dos termos e Início', async () => {
      await senhaPeloConvite('ze@padaria.com', 'senha-do-ze-1');
      ({ c: cz, pg: pz } = await entrar('ze@padaria.com', 'senha-do-ze-1'));
      await pz.waitForURL(/\/aceite/);
      await foto(pz, 'loja-aceite');
      await pz.check('input[name=li]');
      await pz.getByRole('button', { name: 'Aceitar e continuar' }).click();
      await pz.getByRole('heading', { name: 'Início' }).waitFor();
      assert.ok((await db.doc(`clientes/${loja}`).get()).get('aceite').em);
      await foto(pz, 'loja-inicio');
    });

    const TELAS_LOJA = ['/', '/aprovacoes', '/calendario', '/ideias', '/ideias?aba=temas', '/ideias?aba=fila', '/ideias?aba=remix', '/biblioteca', '/resultados', '/comentarios', '/agendas', '/agendas?aba=ferias', '/uso', '/ajuda/instagram', ...['instagram', 'whatsapp', 'email', 'notificacoes', 'marca', 'tom'].map((a) => `/configuracoes?aba=${a}`)];
    await passo('loja: nenhuma tela mostra custo, YouTube, TikTok nem os posts do dono', async () => {
      for (const t of TELAS_LOJA) {
        const r = await pz.goto(BASE + t, { waitUntil: 'networkidle' });
        assert.equal(r.status(), 200, t);
        assert.equal(new URL(pz.url()).pathname, t.split('?')[0], `${t} redirecionou`);
        const tela = await pz.locator('body').innerText();
        for (const p of [/R\$/, /YouTube/, /TikTok/, /Piloto automático/, /Omni/i, /Ilhas/, /@canal/]) assert.doesNotMatch(tela, p, `${t}: ${p}`);
        // O que vai escondido no HTML também conta: custo e teto do dono ou da marca.
        assert.doesNotMatch(await r.text(), /"teto":(?!0)|"gasto":(?!0)|12[.,]34/, `${t}: valor no HTML`);
        await foto(pz, `loja${t.replace(/[^\w]+/g, '-')}`);
      }
    });

    await passo('loja: telas e ações proibidas são recusadas pelo servidor', async () => {
      for (const t of ['/custos', '/piloto', '/experimentos', '/marcas', '/ajuda/youtube', '/ajuda/tiktok']) {
        await pz.goto(BASE + t);
        assert.equal(new URL(pz.url()).pathname, '/', t);
      }
      await pz.goto(`${BASE}/admin`);
      assert.match(pz.url(), /admin\/entrar/);
      await foto(pz, 'admin-recusado');
      await cz.request.post(`${BASE}/custos`, { headers: { 'next-action': acaoDoDono.id, 'content-type': acaoDoDono.tipo, origin: BASE, accept: 'text/x-component' }, data: acaoDoDono.corpo.replace('61', '999'), maxRedirects: 0 });
      assert.equal((await db.doc('config/orcamento').get()).get('teto'), 61);
      assert.notEqual((await db.doc(`marcas/${marcaLoja}/config/orcamento`).get()).get('teto'), 999);
    });

    await passo('loja: aprova o post e cria o link do WhatsApp', async () => {
      await pz.goto(`${BASE}/aprovacoes?item=57`, { waitUntil: 'networkidle' });
      await pz.locator('#btn-aprovar').click();
      await pz.locator('.toast').first().waitFor();
      assert.equal((await db.doc(`marcas/${marcaLoja}/itens/57`).get()).get('status'), 'AGENDADO');
      await pz.goto(`${BASE}/configuracoes?aba=whatsapp`);
      await pz.getByRole('button', { name: 'Criar o link' }).click();
      await pz.getByText(`${WORKER_URL}/w/`).first().waitFor();
      await foto(pz, 'loja-link');
    });

    await passo('agência: duas marcas, troca e aprovação por link', async () => {
      await senhaPeloConvite('ana@norte.com', 'senha-da-ana-1');
      const { c: ca, pg: pa } = await entrar('ana@norte.com', 'senha-da-ana-1');
      await pa.waitForURL(/\/aceite/);
      await pa.check('input[name=li]');
      await pa.getByRole('button', { name: 'Aceitar e continuar' }).click();
      await pa.getByRole('heading', { name: 'Início' }).waitFor();
      await pa.goto(`${BASE}/marcas`);
      await pa.fill('input[name=nome]', 'Bar do Léo');
      await pa.getByRole('button', { name: 'Criar marca' }).click();
      await pa.getByRole('row', { name: /Bar do Léo/ }).waitFor();
      await foto(pa, 'agencia-marcas');
      const bar = (await db.collection('marcas').where('nome', '==', 'Bar do Léo').get()).docs[0].id;
      await db.doc(`marcas/${bar}/itens/58`).set(item(58));
      await pa.getByRole('row', { name: /Bar do Léo/ }).getByRole('button', { name: 'Abrir' }).click();
      await pa.waitForURL(`${BASE}/`);
      assert.equal(await pa.locator('#side select').inputValue(), bar);
      await ca.grantPermissions(['clipboard-read', 'clipboard-write']);
      await pa.goto(`${BASE}/aprovacoes?item=58`, { waitUntil: 'networkidle' });
      await pa.getByRole('button', { name: 'Link para o cliente' }).click();
      await pa.getByText('Link copiado').first().waitFor();
      await foto(pa, 'agencia-aprovacoes');
      const link = await pa.evaluate(() => navigator.clipboard.readText());
      const fora = await (await navegador.newContext({ viewport: { width: 390, height: 844 } })).newPage();
      await fora.goto(link.replace('.58.', '.57.'));
      await fora.getByText('Link vencido').first().waitFor();
      await fora.goto(link);
      await foto(fora, 'aprovar-link');
      await fora.getByRole('button', { name: 'Pedir ajuste' }).click();
      await fora.fill('input', 'Léo');
      await fora.fill('textarea', 'Trocar a foto do chope');
      await fora.getByRole('button', { name: 'Enviar pedido' }).click();
      await fora.getByText('Pedido enviado').first().waitFor();
      const d = await db.doc(`marcas/${bar}/itens/58`).get();
      assert.deepEqual([d.get('status'), d.get('refacoes'), d.get('comentarioRefazer')], ['REFAZER', 1, 'Trocar a foto do chope']);
      const [reg] = (await db.collection(`marcas/${bar}/aprovacoes`).get()).docs;
      assert.deepEqual([reg.get('canal'), reg.get('origem')], ['link', 'Léo']);
      await db.doc(`marcas/${bar}/itens/58`).update({ status: 'PENDENTE_APROVACAO' });
      await fora.reload();
      await fora.fill('input', 'Léo');
      await fora.getByRole('button', { name: 'Aprovar' }).click();
      await fora.getByText('Post aprovado').first().waitFor();
      await ca.close();
    });

    await passo('Instagram direto: admin liga o app, loja conecta pela tela da Meta', async () => {
      await pd.goto(`${BASE}/admin/integracoes`);
      await pd.fill('input[name=id]', '123456789');
      await pd.fill('input[name=segredo]', 'a'.repeat(32));
      await pd.getByRole('button', { name: 'Guardar', exact: true }).click();
      await pd.getByText('App da Meta ligado').first().waitFor();
      await foto(pd, 'admin-integracoes');
      await pz.goto(`${BASE}/configuracoes?aba=instagram`, { waitUntil: 'networkidle' });
      await foto(pz, 'loja-instagram-direto');
      await cz.route('https://www.instagram.com/**', (r) => {
        const u = new URL(r.request().url());
        return r.fulfill({ status: 302, headers: { location: `${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}` } });
      });
      // Estado de outra origem não conecta nada.
      await pz.goto(`${BASE}/configuracoes/instagram?code=abc&state=falso`);
      assert.equal((await db.doc(`marcas/${marcaLoja}/config/perfil`).get()).get('tokenCifrado'), undefined);
      await pz.goto(`${BASE}/configuracoes?aba=instagram`, { waitUntil: 'networkidle' });
      await pz.getByRole('button', { name: 'Conectar com o Instagram' }).click();
      await pz.getByText('Instagram conectado: @padariadoze').first().waitFor();
      const perfil = await db.doc(`marcas/${marcaLoja}/config/perfil`).get();
      assert.equal(perfil.get('igUserId'), '178900');
      assert.ok(!String(perfil.get('tokenCifrado')).includes('LONGO'));
    });

    await passo('conversas: regra de comentário, Direct lido na hora e resposta', async () => {
      await db.doc(`marcas/${marcaLoja}/itens/56`).set(item(56, { status: 'PUBLICADO', igMediaId: '17900001', publicadoEm: new Date().toISOString(), tema: 'Bolo de cenoura' }));
      await pz.goto(`${BASE}/conversas?aba=regras`, { waitUntil: 'networkidle' });
      await pz.fill('input[name=palavras]', 'quero, eu quero');
      await pz.selectOption('select[name=item]', '56');
      await pz.fill('textarea[name=texto]', 'Oi! Me chama aqui:');
      await pz.getByRole('button', { name: 'Criar e ligar' }).click();
      await pz.getByText('Regra ligada').first().waitFor();
      await foto(pz, 'loja-regras');
      const [r] = (await db.doc(`marcas/${marcaLoja}/config/regrasDm`).get()).get('lista');
      assert.deepEqual([r.palavras, r.item, r.link, r.ativa], [['quero', 'eu quero'], '56', true, true]);
      assert.equal((await db.doc(`marcas/${marcaLoja}/sistema/comentarios`).get()).get('regras'), true);
      await pz.getByRole('button', { name: 'Desligar' }).click();
      await pz.getByText('Regra desligada.').first().waitFor();
      assert.equal((await db.doc(`marcas/${marcaLoja}/sistema/comentarios`).get()).get('regras'), false);
      await pz.goto(`${BASE}/conversas`, { waitUntil: 'networkidle' });
      await pz.getByRole('link', { name: /ana\.cliente/ }).click();
      await pz.getByText('Tem bolo de cenoura?').first().waitFor();
      await pz.fill('textarea', 'Tem sim!');
      await pz.getByRole('button', { name: 'Enviar' }).click();
      await pz.getByText('Mensagem enviada.').first().waitFor();
      await foto(pz, 'loja-direct');
      assert.deepEqual(pedidos().filter((x) => x.p.endsWith('/messages')).at(-1).corpo, { recipient: { id: '55501' }, message: { text: 'Tem sim!' } });
    });

    await passo('anúncios: fora do plano é recusado; no plano, cria pausado e só liga com o total confirmado', async () => {
      await pz.goto(`${BASE}/anuncios`);
      assert.equal(new URL(pz.url()).pathname, '/');
      await db.doc(`clientes/${loja}`).update({ 'limites.anuncios': true });
      await pz.goto(`${BASE}/anuncios`, { waitUntil: 'networkidle' });
      await foto(pz, 'loja-anuncios-conectar');
      await pz.fill('input[name=token]', 'EAA' + 'x'.repeat(40));
      await pz.getByRole('button', { name: 'Validar e guardar' }).click();
      await pz.getByRole('button', { name: 'Usar estas' }).click();
      await pz.getByRole('heading', { name: 'Novo anúncio' }).waitFor();
      await pz.waitForLoadState('networkidle');
      await pz.fill('#busca-cidade', 'nit');
      await pz.getByRole('button', { name: 'Buscar' }).last().click();
      await pz.getByRole('button', { name: /Niterói/ }).click();
      await pz.check('input[name=categoria]');
      await pz.getByRole('button', { name: 'Criar pausado' }).click();
      await pz.getByText('Anúncio criado e pausado').first().waitFor();
      assert.ok(!pedidos().some((x) => x.corpo?.status === 'ACTIVE'), 'nada ligado sem confirmação');
      await pz.getByRole('button', { name: 'Ligar', exact: true }).click();
      await pz.getByRole('dialog').getByText('R$ 112,15').first().waitFor();
      await foto(pz, 'loja-anuncios-confirmar');
      await pz.getByRole('button', { name: /gastar até/ }).click();
      await pz.getByText('Anúncio ligado').first().waitFor();
      assert.equal(pedidos().filter((x) => x.corpo?.status === 'ACTIVE').at(-1).p, '/v27.0/90001');
      await pz.getByRole('button', { name: 'Pausar' }).click();
      await pz.getByText('Anúncio pausado').first().waitFor();
      await foto(pz, 'loja-anuncios');
    });

    await passo('loja no celular: nenhuma tela passa da largura', async () => {
      const pc = await cz.newPage();
      await pc.setViewportSize({ width: 390, height: 844 });
      const largas = [];
      for (const t of [...TELAS_LOJA, '/conversas', '/conversas?c=conv1', '/conversas?aba=regras', '/anuncios', '/assinatura']) {
        await pc.goto(BASE + t, { waitUntil: 'networkidle' });
        const sobra = await pc.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (sobra > 0) largas.push(`${t}: +${sobra}px`);
        if (/conversas|anuncios|^\/$/.test(t)) await foto(pc, `celular${t.replace(/[^\w]+/g, '-')}`);
      }
      await pc.close();
      assert.deepEqual(largas, []);
    });

    await passo('assinatura: teste vencido → paga → volta a usar com os limites do plano; cancela', async () => {
      await pd.goto(`${BASE}/admin/integracoes`);
      await pd.fill('input[name=token]', 'APP_USR-teste');
      await pd.getByRole('button', { name: 'Testar e guardar' }).click();
      await pd.getByText('Mercado Pago ligado').first().waitFor();
      redes({ pago: false, cliente: loja });
      await db.doc(`clientes/${loja}`).update({ status: 'bloqueado', motivoBloqueio: 'teste', 'limites.posts': 3 });
      await pz.goto(BASE);
      await pz.getByRole('link', { name: 'Ver o plano e pagar' }).click();
      await pz.getByRole('button', { name: 'Ir para o pagamento' }).waitFor();
      await foto(pz, 'loja-assinar');
      await cz.route('https://www.mercadopago.com.br/**', (r) => r.fulfill({ contentType: 'text/html', body: 'checkout falso' }));
      await pz.getByRole('button', { name: 'Ir para o pagamento' }).click();
      await pz.getByText('checkout falso').first().waitFor();
      const p = pedidos().filter((x) => x.p === '/preapproval').at(-1).corpo;
      assert.deepEqual([p.external_reference, p.auto_recurring.transaction_amount, p.status, p.back_url], [loja, 197, 'pending', `${BASE}/assinatura?volta=1`]);
      await pz.goto(`${BASE}/assinatura?volta=1`);
      await pz.getByText('Ainda não recebemos a confirmação').first().waitFor();
      redes({ pago: true, cliente: loja });
      await pz.reload();
      await pz.getByRole('heading', { name: 'Sua assinatura' }).waitFor();
      await foto(pz, 'loja-assinatura');
      const c = (await db.doc(`clientes/${loja}`).get()).data();
      assert.deepEqual([c.status, c.limites.posts, c.assinatura.status], ['ativo', 12, 'authorized']);
      await pz.goto(BASE);
      await pz.getByRole('heading', { name: 'Início' }).waitFor();
      await pz.goto(`${BASE}/assinatura`);
      await pz.getByText('Cancelar a assinatura').click();
      await pz.getByRole('button', { name: 'Confirmar o cancelamento' }).click();
      await pz.getByText('Assinatura cancelada').first().waitFor();
      assert.equal((await db.doc(`clientes/${loja}`).get()).get('assinatura').status, 'cancelled');
    });

    await passo('cadastro aberto: fechado recusa; ligado cria o teste e o convite leva ao painel', async () => {
      const fora = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' });
      ouvir(fora);
      const pg = await fora.newPage();
      await pg.goto(`${BASE}/criar-conta`);
      await pg.getByText('são por convite').first().waitFor();
      await pd.goto(`${BASE}/admin/planos`);
      await pd.check('input[name=cadastroAberto]');
      await pd.getByRole('button', { name: 'Salvar planos' }).click();
      await pd.getByText('Planos salvos').first().waitFor();
      await foto(pd, 'admin-planos');
      await pg.goto(`${BASE}/criar-conta`);
      await pg.fill('input[name=nome]', 'Bar da Lia');
      await pg.fill('input[name=email]', 'lia@bar.com');
      await pg.fill('input[name=whatsapp]', '21 97777-6666');
      await foto(pg, 'criar-conta');
      await pg.locator('button[type=submit]:not([disabled])').click({ timeout: 60_000 });
      await pg.getByText('Mandamos um link').first().waitFor();
      await fora.close();
      await senhaPeloConvite('lia@bar.com', 'senha-da-lia-1');
      const l = await entrar('lia@bar.com', 'senha-da-lia-1');
      await l.pg.waitForURL(/\/aceite/);
      await l.c.close();
    });

    await passo('admin vê como o cliente, só leitura', async () => {
      await pd.goto(`${BASE}/admin/clientes/${loja}`);
      await pd.getByRole('button', { name: 'Ver como o cliente' }).click();
      await pd.getByText('Vendo como Padaria do Zé').first().waitFor();
      await foto(pd, 'admin-ver-como');
      await pd.goto(`${BASE}/configuracoes?aba=tom`);
      await pd.fill('textarea[name=sobreNegocio]', 'não pode gravar');
      await pd.getByRole('button', { name: 'Salvar' }).click();
      await pd.getByText('nada é gravado neste modo').first().waitFor();
      assert.equal((await db.doc(`marcas/${marcaLoja}/config/perfil`).get()).get('sobreNegocio'), undefined);
      await pd.getByRole('button', { name: 'Voltar ao admin' }).click();
      await pd.waitForURL(/admin\/clientes/);
    });

    await passo('admin bloqueia: o cliente vê só o aviso; exclusão corta o acesso', async () => {
      await pd.selectOption('select[name=status]', 'bloqueado');
      await pd.getByRole('button', { name: 'Salvar' }).click();
      await pd.getByRole('heading', { name: 'Excluir cliente' }).waitFor();
      await pz.goto(`${BASE}/aprovacoes`);
      assert.match(pz.url(), /bloqueado/);
      await foto(pz, 'loja-bloqueado');
      await pd.fill('input[name=confirma]', 'Padaria do Zé');
      await pd.getByRole('button', { name: 'Excluir tudo' }).click();
      await pd.waitForURL(/\/admin\?/);
      await pz.goto(BASE);
      assert.match(pz.url(), /login/);
      assert.ok((await db.doc(`clientes/${loja}`).get()).get('exclusao'));
    });

    const erros = painel.log().split('\n').filter((l) => /⨯|Error:/.test(l) && !/stream closed early/.test(l));
    assert.deepEqual(erros, [], 'erros no servidor');
    assert.deepEqual([...new Set(consoleRuim)], [], 'erros no navegador');
    console.log(`\n${passos.length} passos ok. Capturas em ${PASTA}/`);
  } catch (e) {
    console.error(painel.log().slice(-1500));
    let n = 0;
    for (const c of navegador.contexts()) for (const pg of c.pages()) await pg.screenshot({ path: `${PASTA}/falha-${++n}.png` }).catch(() => {});
    throw e;
  } finally {
    await navegador.close();
    painel.parar();
    worker.close();
  }
}

if (process.argv[1]?.endsWith('e2e.mjs')) await main().then(() => process.exit(0), (e) => (console.error(e), process.exit(1)));
