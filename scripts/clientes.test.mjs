// Cadastro do SaaS: criar, editar, marcas, bloqueio por data, exclusão completa, link de aprovação e link do WhatsApp.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { PLANOS_PADRAO } from '../lib/clientes.ts';
import { avisoDeCobranca, situacaoDevida, somarDias } from '../lib/cobranca.ts';
import { criarCliente, criarMarca, editarCliente, lerConfigSaas, pedirExclusao } from '../lib/gestaoClientes.ts';
import { criarTokenAprovacao, lerTokenAprovacao } from '../lib/linkAprovacao.ts';
import { validarLink } from '../lib/linkWhatsapp.ts';
import { decidirItem } from '../lib/aprovacao.ts';
import { bancoDaMarca } from '../lib/bancoMarca.ts';
import { usarBanco } from '../processador/firestore.ts';
import { esquecerMarcas } from '../processador/marcas.ts';
import { clientes } from '../processador/tarefas/clientes.ts';

const { preco: _, ...LOJA } = PLANOS_PADRAO.loja;
const { preco: __, ...AGENCIA } = PLANOS_PADRAO.agencia;
const dados = (x = {}) => ({ nome: 'Padaria do Zé', tipo: 'loja', email: 'Ze@Padaria.com', whatsapp: '55 21 99999-8888', status: 'ativo', limites: LOJA, testeAte: null, pagoAte: null, ...x });

test('criar cliente: cadastro, marca com teto e contatos, acesso; e-mail repetido é recusado', async () => {
  const f = new FakeFirestore();
  const r = await criarCliente(f, dados(), 'adm@x.com', ['dono@x.com']);
  assert.ok(r.ok);
  const c = f.ler(`clientes/${r.id}`);
  assert.equal(c.email, 'ze@padaria.com');
  assert.equal(f.ler('usuarios/ze@padaria.com').clienteId, r.id);
  assert.equal(f.ler(`marcas/${r.id}`).clienteId, r.id);
  assert.equal(f.ler(`marcas/${r.id}/config/orcamento`).teto, LOJA.tetoIa);
  assert.equal(f.ler(`marcas/${r.id}/config/notificacoes`).email, 'ze@padaria.com');
  assert.equal(f.ler(`marcas/${r.id}/config/perfil`).numeroWhatsapp, '5521999998888');
  assert.equal(f.lista('config').length, 0, 'nada do cliente cai na raiz');
  assert.match((await criarCliente(f, dados({ nome: 'Outra' }), 'adm', [])).erro, /já entra em outro/);
  assert.match((await criarCliente(f, dados({ email: 'dono@x.com' }), 'adm', ['dono@x.com'])).erro, /canal dark/);
  for (const ruim of [{ nome: 'a' }, { tipo: 'canal_dark' }, { email: 'x' }, { whatsapp: '123' }, { limites: { ...LOJA, posts: -1 } }, { testeAte: '1/2' }]) assert.equal((await criarCliente(f, dados({ email: 'n@n.com', ...ruim }), 'adm', [])).ok, false, JSON.stringify(ruim));
});

test('editar: teto novo vale na marca, e-mail muda de dono, histórico guarda o que mudou', async () => {
  const f = new FakeFirestore();
  const { id } = await criarCliente(f, dados(), 'adm', []);
  assert.equal((await editarCliente(f, id, dados(), 'adm', [])).mudou, false);
  const r = await editarCliente(f, id, dados({ email: 'novo@p.com', status: 'bloqueado', limites: { ...LOJA, tetoIa: 50 } }), 'adm', []);
  assert.equal(r.emailAntigo, 'ze@padaria.com');
  assert.equal(f.ler('usuarios/ze@padaria.com'), undefined);
  assert.equal(f.ler('usuarios/novo@p.com').clienteId, id);
  assert.equal(f.ler(`marcas/${id}/config/orcamento`).teto, 50);
  assert.equal(f.ler(`clientes/${id}`).motivoBloqueio, 'admin');
  assert.match(f.lista(`clientes/${id}/historico`).map((h) => h.texto).join('|'), /Teto de IA: 32,45 → 50,00/);
  assert.equal((await editarCliente(f, 'principal', dados(), 'adm', [])).ok, false);
});

test('marcas: agência vai até o limite; loja fica com uma', async () => {
  const f = new FakeFirestore();
  const a = await criarCliente(f, dados({ tipo: 'agencia', limites: { ...AGENCIA, marcas: 2 } }), 'adm', []);
  assert.ok((await criarMarca(f, a.id, 'Bar do Léo', 'a')).ok);
  assert.match((await criarMarca(f, a.id, 'Terceira', 'a')).erro, /2 marcas/);
  assert.match((await editarCliente(f, a.id, dados({ tipo: 'loja' }), 'adm', [])).erro, /já tem 2 marcas/);
  const l = await criarCliente(f, dados({ email: 'l@l.com', limites: { ...LOJA, marcas: 9 } }), 'adm', []);
  assert.equal(f.ler(`clientes/${l.id}`).limites.marcas, 1);
});

test('datas: tolerância de 7 dias, teste vencido, e bloqueio do admin não é desfeito', () => {
  const ativo = { status: 'ativo', pagoAte: '2026-12-01' };
  assert.equal(somarDias('2026-12-28', 7), '2027-01-04');
  assert.equal(situacaoDevida(ativo, '2026-12-08'), null);
  assert.deepEqual(situacaoDevida(ativo, '2026-12-09'), { status: 'bloqueado', motivoBloqueio: 'cobranca' });
  assert.deepEqual(situacaoDevida({ status: 'bloqueado', motivoBloqueio: 'cobranca', pagoAte: '2027-01-01' }, '2026-12-09'), { status: 'ativo', motivoBloqueio: null });
  assert.equal(situacaoDevida({ status: 'bloqueado', motivoBloqueio: 'admin', pagoAte: '2027-01-01' }, '2026-12-09'), null);
  assert.equal(situacaoDevida({ status: 'ativo', pagoAte: null, testeAte: '2026-01-01' }, '2026-12-09'), null, 'sem cobrança nunca bloqueia');
  assert.deepEqual(situacaoDevida({ status: 'teste', testeAte: '2026-12-08' }, '2026-12-09'), { status: 'bloqueado', motivoBloqueio: 'teste' });
  assert.equal(situacaoDevida({ status: 'teste', testeAte: '2026-12-09' }, '2026-12-09'), null);
  assert.equal(situacaoDevida({ status: 'teste', testeAte: null }, '2026-12-09'), null);
  assert.deepEqual(situacaoDevida({ status: 'teste', testeAte: '2026-12-01', pagoAte: '2027-01-09' }, '2026-12-09'), { status: 'ativo', motivoBloqueio: null });
  assert.match(avisoDeCobranca(ativo, '2026-12-02').texto, /08\/12\/2026/);
  assert.equal(avisoDeCobranca(ativo, '2026-12-01'), null);
  assert.ok(avisoDeCobranca({ status: 'teste', testeAte: '2026-12-10' }, '2026-12-09'));
});

test('exclusão: só bloqueado e com o nome; apaga dados e arquivos do cliente e mais nada', async () => {
  process.env.WORKER_URL = 'https://w';
  process.env.ARQUIVOS_SEGREDO = 'x';
  const f = new FakeFirestore();
  usarBanco(f);
  esquecerMarcas();
  const { id } = await criarCliente(f, dados(), 'adm', []);
  const outro = await criarCliente(f, dados({ nome: 'Outra', email: 'o@o.com' }), 'adm', []);
  assert.match((await pedirExclusao(f, id, 'Padaria do Zé', 'adm')).erro, /Bloqueie/);
  await editarCliente(f, id, dados({ status: 'bloqueado' }), 'adm', []);
  assert.match((await pedirExclusao(f, id, 'padaria', 'adm')).erro, /não confere/);
  f.docs.set(`marcas/${id}/itens/57`, { arquivos: [{ chave: `envios/${id}/a.jpg`, tipo: 'imagem' }] });
  f.docs.set(`perfisIg/9`, { marca: id });
  f.docs.set(`links/padaria`, { marca: id });
  f.docs.set('itens/58', { arquivos: [] });
  assert.deepEqual((await pedirExclusao(f, id, 'Padaria do Zé', 'adm')).emails, ['ze@padaria.com']);
  // Worker fora do ar: nada do banco some, e a próxima rodada recomeça.
  globalThis.fetch = async () => new Response(null, { status: 500 });
  await assert.rejects(clientes());
  assert.ok(f.ler(`marcas/${id}/itens/57`));
  const apagadas = [];
  globalThis.fetch = async (u) => (apagadas.push(decodeURIComponent(String(u).split('/arquivos/')[1])), new Response(null, { status: 204 }));
  assert.match(await clientes(), /excluído/);
  assert.deepEqual([...f.docs.keys()].filter((k) => k.includes(id)), []);
  assert.ok(apagadas.includes(`envios/${id}/a.jpg`) && apagadas.includes(`marcas/${id}/marca/logo`) && apagadas.includes('videos/57/reel.mp4'));
  assert.ok(!apagadas.some((k) => k.includes('/58/') || k === 'marca/logo'));
  assert.ok(f.ler('itens/58') && f.ler(`clientes/${outro.id}`) && f.ler(`marcas/${outro.id}/config/perfil`));
  assert.equal(f.lista('auditoria')[0].alvo, id);
});

test('processador: teste vencido bloqueia e entra no histórico; aviso sai uma vez', async () => {
  const f = new FakeFirestore();
  usarBanco(f);
  esquecerMarcas();
  const { id } = await criarCliente(f, dados({ status: 'teste', testeAte: '2026-12-10' }), 'adm', []);
  await clientes(new Date('2026-12-09T15:00:00Z'));
  await clientes(new Date('2026-12-09T16:00:00Z'));
  assert.equal(f.lista(`marcas/${id}/notificacoes`).length, 1);
  await clientes(new Date('2026-12-11T15:00:00Z'));
  assert.equal(f.ler(`clientes/${id}`).motivoBloqueio, 'teste');
});

test('link de aprovação: vale só para o post e a marca, por 7 dias; refação além do plano é recusada', async () => {
  const agora = 1_800_000_000;
  const t = await criarTokenAprovacao('s', 'loja-a', 57, agora);
  assert.deepEqual(await lerTokenAprovacao('s', t, agora + 7 * 86_400), { marca: 'loja-a', codigo: 57 });
  assert.equal(await lerTokenAprovacao('s', t, agora + 7 * 86_400 + 1), null);
  for (const ruim of [t.replace('.57.', '.58.'), t.replace('loja-a', 'loja-b'), t + 'x', '', 'a.b.c.d']) assert.equal(await lerTokenAprovacao('s', ruim, agora), null);
  assert.equal(await lerTokenAprovacao('outro', t, agora), null);
  const f = new FakeFirestore();
  const b = bancoDaMarca(f, { id: 'loja-a', limites: { ...LOJA, refacoes: 1 } });
  f.docs.set('marcas/loja-a/itens/57', { codigo: 57, status: 'PENDENTE_APROVACAO', fila: 'post' });
  assert.ok((await decidirItem(b, 57, 'refazer', 'logo maior', 'Ana', 'link')).aceita);
  f._update('marcas/loja-a/itens/57', { status: 'PENDENTE_APROVACAO' });
  assert.match((await decidirItem(b, 57, 'refazer', 'de novo', 'Ana', 'link')).erro, /já usou/);
  const [reg] = f.lista('marcas/loja-a/aprovacoes');
  assert.deepEqual([reg.canal, reg.origem, reg.comentario], ['link', 'Ana', 'logo maior']);
});

test('link do WhatsApp e planos: validação e padrão', async () => {
  assert.deepEqual(validarLink({ slug: ' Padaria-Ze ', telefone: '+55 21 99999-8888', mensagem: ' Oi ' }).link, { slug: 'padaria-ze', telefone: '5521999998888', mensagem: 'Oi' });
  for (const slug of ['ab', 'a b c', '-abc', 'ação', 'a/b/c']) assert.equal(validarLink({ slug, telefone: '5521999998888', mensagem: '' }).ok, false, slug);
  const c = await lerConfigSaas(new FakeFirestore());
  assert.equal(c.cadastroAberto, false);
  assert.equal(c.planos.loja.posts, 12);
});
