// Separação por marca: caminho de cada coleção, isolamento, limites do plano, fila justa, WhatsApp e cota de leituras.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { bancoDaMarca, chaveFixa, envioDaMarca, envioParaMarca, marcaDoCaminho } from '../lib/bancoMarca.ts';
import { decidirItem } from '../lib/aprovacao.ts';
import { LEITURAS_DIA, emailId, novoId, pode, semValores, validarLimites, PLANOS_PADRAO } from '../lib/clientes.ts';
import { devolverVaga, ocuparVaga } from '../lib/limites.ts';
import { competencia } from '../lib/orcamento.ts';
import { tentarDeNovo } from '../lib/gastos.ts';
import { comMarca, db, usarBanco } from '../processador/firestore.ts';
import { esquecerMarcas, marcaAtiva, marcasAtivas } from '../processador/marcas.ts';
import { emTodas, pipelineJusto, publicarTodas, zerarLaco } from '../processador/laco.ts';
import { esquecerPerfil } from '../processador/perfil.ts';
import { despacho } from '../processador/tarefas/despacho.ts';
import { whatsapp } from '../processador/tarefas/whatsapp.ts';
import { TAREFAS } from '../processador/tarefas.ts';

const L = PLANOS_PADRAO.loja;
const MES = competencia(new Date());
const LIMITES = { posts: 2, reels: 1, refacoes: 1, marcas: 1, tetoIa: 30, anuncios: false };

test('sem marca definida, o banco do processador lança', () => {
  assert.throws(() => db(), /sem marca/);
});

function banco(marcas = [], docs = {}) {
  const f = new FakeFirestore();
  for (const m of marcas) {
    f.docs.set(`clientes/c-${m}`, { nome: m, tipo: 'loja', status: 'ativo', limites: LIMITES });
    f.docs.set(`marcas/${m}`, { clienteId: `c-${m}`, nome: m });
  }
  for (const [p, d] of Object.entries(docs)) f.docs.set(p, d);
  usarBanco(f);
  esquecerMarcas();
  zerarLaco();
  return f;
}
const item = (n, extra = {}) => ({ codigo: n, fila: 'post', formato: 'carrossel', status: 'PENDENTE_APROVACAO', tentativas: 0, reservaRestante: 0, atualizadoEm: '2026-12-01T00:00:00Z', arquivos: [], ...extra });

test('bancoDaMarca: principal é o próprio banco; as outras ficam em marcas/{id}, menos o que é do sistema', () => {
  const f = new FakeFirestore();
  assert.equal(bancoDaMarca(f, { id: 'principal', limites: null }), f);
  const b = bancoDaMarca(f, { id: 'loja-a', limites: L });
  assert.equal(b.doc('config/perfil').path, 'marcas/loja-a/config/perfil');
  assert.equal(b.collection('itens').doc('7').path, 'marcas/loja-a/itens/7');
  assert.equal(b.doc('sistema/despacho').path, 'marcas/loja-a/sistema/despacho');
  for (const d of ['config/chaves', 'sistema/contadores', 'sistema/processador', 'catalogoModelos/x']) assert.equal(b.doc(d).path, d);
  assert.equal(b.collection('catalogoModelos').colecao, 'catalogoModelos');
  assert.throws(() => b.collectionGroup('itens'), /todas as marcas/);
  for (const ruim of ['', 'a/b', '../x', 'A']) assert.throws(() => bancoDaMarca(f, { id: ruim, limites: L }));
});

test('arquivos: logo e envios de cada marca; chave de outra marca é recusada', () => {
  assert.equal(chaveFixa('principal', 'marca/logo'), 'marca/logo');
  assert.equal(chaveFixa('a', 'marca/logo'), 'marcas/a/marca/logo');
  assert.equal(envioParaMarca('principal', 'envios/u.jpg'), 'envios/u.jpg');
  assert.equal(envioParaMarca('a', 'envios/u.jpg'), 'envios/a/u.jpg');
  assert.equal(envioDaMarca('a', 'envios/a/u.jpg'), 'envios/u.jpg');
  for (const ruim of ['envios/u.jpg', 'envios/b/u.jpg', 'envios/a/../b/u.jpg', 'marca/logo']) assert.equal(envioDaMarca('a', ruim), null);
  assert.equal(envioDaMarca('principal', 'envios/a/u.jpg'), null);
  assert.equal(marcaDoCaminho('itens/7'), 'principal');
  assert.equal(marcaDoCaminho('marcas/a/itens/7'), 'a');
});

test('cliente: ids, e-mail, recursos por tipo e textos sem valores', () => {
  assert.match(novoId('Loja da Júlia!'), /^loja-da-julia-[a-z0-9]{4,6}$/);
  assert.equal(emailId(' Ana@X.com '), 'ana@x.com');
  for (const ruim of ['', 'a', 'a@b', 'a/b@c.d', 'a b@c.d']) assert.equal(emailId(ruim), null);
  const loja = { tipo: 'loja', limites: L };
  for (const r of ['custos', 'piloto', 'experimentos', 'omni', 'youtube', 'tiktok', 'chaves', 'molde', 'marcas', 'link_aprovacao', 'anuncios', 'robo']) assert.equal(pode(loja, r), false, r);
  assert.ok(pode({ tipo: 'loja', limites: { ...L, anuncios: true } }, 'anuncios'));
  assert.ok(pode({ tipo: 'agencia', limites: L }, 'link_aprovacao'));
  const dono = { tipo: 'canal_dark', limites: null };
  for (const r of ['uso', 'marcas', 'link_whatsapp', 'conversas', 'anuncios']) assert.equal(pode(dono, r), false, r);
  assert.equal(semValores('Item pronto.'), 'Item pronto.');
  assert.equal(semValores('3 publicados; custo R$ 1,20; 2 comentários.'), '3 publicados; 2 comentários.');
  assert.match(semValores('80% do teto: R$ 48 de R$ 59'), /limite de uso/);
  assert.equal(validarLimites(L), null);
  assert.ok(validarLimites({ ...L, posts: 1.5 }));
  assert.ok(validarLimites({ ...L, tetoIa: 0 }));
});

test('limites: conta por fila, recusa além do plano, devolve a vaga uma vez e reconta no tentar de novo', async () => {
  const f = banco(['a'], { 'marcas/a/itens/1': item(1, { vagaMes: MES, status: 'ERRO', etapa: 'roteiro' }), [`marcas/a/usoMes/${MES}`]: { post: 2, video: 0 } });
  const b = bancoDaMarca(f, { id: 'a', limites: LIMITES });
  const r = await f.runTransaction((t) => ocuparVaga(b, t, 'post'));
  assert.match(r.erro, /2 posts por mês/);
  await devolverVaga(b, '1');
  await devolverVaga(b, '1');
  assert.equal(f.ler(`marcas/a/usoMes/${MES}`).post, 1);
  assert.equal(f.ler('marcas/a/itens/1').vagaMes, null);
  assert.deepEqual(await tentarDeNovo(b, 1, 30), { ok: true });
  assert.equal(f.ler(`marcas/a/usoMes/${MES}`).post, 2);
  assert.equal(f.ler('marcas/a/itens/1').vagaMes, MES);
  // Canal dark: nenhuma leitura nem gravação a mais.
  const antes = f.docsLidos;
  const dono = await f.runTransaction((t) => ocuparVaga(f, t, 'post'));
  dono.gravar();
  assert.deepEqual(dono.campos, {});
  assert.equal(f.docsLidos, antes);
});

test('refação: a segunda é recusada na marca com limite, e livre no canal dark', async () => {
  const f = banco(['a'], { 'marcas/a/itens/1': item(1), 'itens/2': item(2, { refacoes: 9 }) });
  const b = bancoDaMarca(f, { id: 'a', limites: LIMITES });
  assert.equal((await decidirItem(b, 1, 'refazer', 'x', 'eu', 'painel')).aceita, true);
  await b.doc('itens/1').update({ status: 'PENDENTE_APROVACAO' });
  const d = await decidirItem(b, 1, 'refazer', 'y', 'eu', 'painel');
  assert.equal(d.aceita, false);
  assert.match(d.erro, /já usou a refação/);
  assert.equal((await decidirItem(f, 2, 'refazer', 'x', 'eu', 'painel')).aceita, true);
  assert.equal('refacoes' in f.ler('itens/2') && f.ler('itens/2').refacoes, 9);
});

test('marcasAtivas: fora as bloqueadas e as sem limite; marca nova aparece em 1 min', async () => {
  const f = banco(['a', 'b', 'c']);
  f.docs.set('clientes/c-b', { tipo: 'loja', status: 'bloqueado', limites: LIMITES });
  f.docs.set('clientes/c-c', { tipo: 'loja', status: 'ativo', limites: null });
  const t = Date.now();
  assert.deepEqual((await marcasAtivas(t)).map((m) => m.id), ['a']);
  f.docs.set('clientes/c-d', { status: 'teste', limites: LIMITES });
  f.docs.set('marcas/d', { clienteId: 'c-d' });
  assert.equal(await marcaAtiva('d', t + 1000), null);
  assert.equal((await marcaAtiva('d', t + 61_000)).id, 'd');
});

test('despacho de uma marca: lê e grava só nela, numera no contador único e respeita o plano', async () => {
  const agora = new Date('2026-12-14T12:00:00Z');
  const agenda = { fila: 'post', ativo: true, dias: [0, 1, 2, 3, 4, 5, 6], horarios: ['11:00', '12:00', '13:00'] };
  const f = banco(['a', 'b'], {
    'sistema/contadores': { item: 40 },
    'marcas/a/agendas/x': agenda,
    'marcas/a/temas/t': { fila: 'post', ativo: true, tema: 'Pão', formatoPadrao: 'imagem', briefing: '' },
    'temas/t': { fila: 'post', ativo: true, tema: 'DO DONO', formatoPadrao: 'imagem' },
    'marcas/b/temas/t': { fila: 'post', ativo: true, tema: 'OUTRA', formatoPadrao: 'imagem' },
  });
  const antes = new Map([...f.docs].filter(([p]) => !p.startsWith('marcas/a/') && p !== 'sistema/contadores'));
  f.docs.set('marcas/a/sistema/despacho', { ultimaJanela: new Date(agora.getTime() - 5 * 3_600_000).toISOString() });
  await comMarca({ id: 'a', limites: LIMITES }, () => despacho(agora));
  const itens = f.lista('marcas/a/itens');
  assert.deepEqual(itens.map((i) => [i.codigo, i.tema, i.vagaMes]), [[41, 'Pão', '2026-12'], [42, 'Pão', '2026-12']]);
  assert.equal(f.ler('marcas/a/usoMes/2026-12').post, 2);
  assert.match(f.lista('marcas/a/notificacoes').map((n) => n.titulo).join(), /A agenda de posts parou/);
  assert.deepEqual(new Map([...f.docs].filter(([p]) => !p.startsWith('marcas/a/') && p !== 'sistema/contadores')), antes);
});

test('fila justa: alterna entre as marcas; item sem orçamento não trava as outras', async () => {
  const f = banco(['a', 'b'], {
    'marcas/a/itens/1': item(1, { status: 'GERANDO', etapa: 'x' }),
    'marcas/b/itens/2': item(2, { status: 'GERANDO', etapa: 'x' }),
    'itens/3': item(3, { status: 'RASCUNHO' }),
    'config/perfil': { filasPausadas: ['post'] },
  });
  esquecerPerfil();
  // Etapa sem executor: cada rodada conta uma falha no item, sem chamar a IA.
  const vezes = [];
  for (let i = 0; i < 4; i++) vezes.push(/\[(\w+)\]/.exec(await pipelineJusto())[1]);
  assert.deepEqual(vezes.slice().sort(), ['a', 'a', 'b', 'b']);
  assert.notEqual(vezes[0], vezes[1]);
  assert.equal(f.ler('marcas/a/itens/1').tentativas, 2);
  assert.equal(f.ler('itens/3').status, 'RASCUNHO');
});

test('publicar: cliente sem Instagram conectado vira ERRO com aviso, sem mexer nas outras marcas', async () => {
  const f = banco(['a', 'b'], { 'marcas/a/itens/1': item(1, { status: 'AGENDADO', agendadoPara: '2026-01-01T00:00:00.000Z' }), 'marcas/b/itens/2': item(2) });
  await publicarTodas();
  assert.equal(f.ler('marcas/a/itens/1').status, 'ERRO');
  assert.match(f.ler('marcas/a/itens/1').erro, /não conectado/);
  assert.equal(f.ler('marcas/b/itens/2').status, 'PENDENTE_APROVACAO');
});

test('WhatsApp: o comando vale na marca dona do post; número de outra marca é recusado', async () => {
  const enviados = [];
  globalThis.fetch = async (u, i) => (enviados.push(JSON.parse(i.body)), new Response('{}'));
  Object.assign(process.env, { EVOLUTION_URL: 'http://evo', EVOLUTION_APIKEY: 'x' });
  const manda = (f, n, jid, texto) => f.docs.set(`entradaWhatsapp/${n}`, { jid: `${jid}@s.whatsapp.net`, texto, recebidoEm: String(n) });
  const f = banco(['zap1', 'zap2', 'zap3'], {
    'marcas/zap1/config/perfil': { numeroWhatsapp: '5521999990001' },
    'marcas/zap2/config/perfil': { numeroWhatsapp: '5521999990001' },
    'marcas/zap3/config/perfil': { numeroWhatsapp: '5521999990003' },
    'marcas/zap2/itens/8': item(8),
    'marcas/zap3/itens/9': item(9),
  });
  manda(f, 1, '5521999990001', 'R 8 mais curto');
  manda(f, 2, '5521999990001', 'A 9');
  manda(f, 3, '5521999990077', 'A 9');
  await whatsapp();
  assert.equal(f.ler('marcas/zap2/itens/8').status, 'REFAZER');
  assert.equal(f.ler('marcas/zap3/itens/9').status, 'PENDENTE_APROVACAO');
  assert.equal(f.lista('entradaWhatsapp').length, 0);
  assert.equal(enviados.length, 2);
  assert.match(enviados[1].text, /não está pendente/);
});

test('falha numa marca avisa o dono e não impede a seguinte', async () => {
  const f = banco(['a', 'b']);
  const r = await emTodas('x', async () => {
    if (db().marca.id === 'a') throw new Error('caiu');
    return 'feito';
  });
  assert.match(r, /\[a\] falhou: caiu; \[b\] feito/);
  assert.match(f.lista('logs')[0].texto, /marca a: caiu/);
});

test('e-mails dos clientes: sem chave da Resend ou sem cliente, não relê os avisos parados', async () => {
  const docs = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`notificacoes/n${i}`, { email: { estado: 'pendente' } }]));
  for (const [chave, marcas] of [['', ['a']], ['x', []]]) {
    process.env.RESEND_API_KEY = chave;
    const f = banco(marcas, docs);
    assert.equal(await TAREFAS.emailClientes.rodar(), 'nada a enviar');
    assert.ok(f.docsLidos < 5, `${f.docsLidos}`);
  }
});

test('cota: 10 marcas de clientes paradas gastam menos de 25 mil leituras por dia a mais', async () => {
  process.env.RESEND_API_KEY = 'x';
  globalThis.fetch = async () => new Response('{}');
  const nomes = Array.from({ length: 10 }, (_, i) => `m${i}`);
  const docs = {};
  for (const m of nomes) {
    docs[`marcas/${m}/config/perfil`] = { numeroWhatsapp: '1', tokenCifrado: '' };
    docs[`marcas/${m}/agendas/x`] = { ativa: false, horarios: [] };
  }
  const umDia = async (f) => {
    let total = 0;
    for (const [nome, t] of Object.entries(TAREFAS)) {
      if (['backup', 'saude', 'insights', 'token'].includes(nome)) continue; // uma vez por dia, ou só gravação
      for (const aquecer of [true, false]) {
        const antes = f.docsLidos;
        await t.rodar();
        if (!aquecer) total += ((f.docsLidos - antes) * 86_400_000) / t.intervalo;
      }
    }
    return total;
  };
  const dono = await umDia(banco());
  const com10 = await umDia(banco(nomes, docs));
  const listas = 96 * 20;
  console.log(`leituras por dia: dono ${dono}, com 10 marcas ${com10 + listas}`);
  assert.ok(com10 + listas - dono < 25_000, `${com10 + listas - dono}`);
  assert.ok(com10 + listas < 50_000);
  // O /admin mostra esta estimativa: mudou um intervalo ou uma consulta, atualize LEITURAS_DIA.
  assert.ok(Math.abs(LEITURAS_DIA.dono + 10 * LEITURAS_DIA.porMarca - com10 - listas) < 1500);
});
