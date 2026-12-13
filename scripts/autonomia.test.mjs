// Fase 2 da v2: duas versões (regras puras, escolha e renarração), aprovação automática, veto e comandos do WhatsApp,
// sobre o Firestore em memória. Nenhuma chamada externa.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { decidirItem } from '../lib/aprovacao.ts';
import { aplicarPreset, podeAprovarSozinho } from '../lib/autonomia.ts';
import { aprovarSozinho, vetar } from '../lib/autoaprovacao.ts';
import { escolherVersao } from '../lib/gastos.ts';
import { ESTIMATIVA_RENARRAR, competencia } from '../lib/orcamento.ts';
import { conferirAssinatura } from '../lib/assinatura.ts';
import { proximaEtapa } from '../lib/pipeline.ts';
import { SIMILARIDADE_MAX, melhorVersao, similaridade, textoNarracao } from '../lib/versoes.ts';
import { lerComando } from '../lib/whatsappComando.ts';
import { linkDoPronto } from '../processador/midia.ts';
import { mensagemPronto } from '../processador/tarefas/pipeline.ts';

const MES = `custosMes/${competencia(new Date())}`;
const V = (letra, legenda, nota = null, gancho = `Gancho ${letra}`) => ({ letra, gancho, legenda, angulo: letra === 'A' ? 'pergunta' : 'número', nota });
const item = (o = {}) => ({ codigo: 12, fila: 'post', formato: 'carrossel', status: 'PENDENTE_APROVACAO', nota: 8.7, legenda: 'x', roteiro: 'r', comentarioRefazer: '', destinos: ['instagram'], arquivos: [], reservaRestante: 0, ...o });
function banco(docs = {}) {
  const db = new FakeFirestore();
  for (const [p, d] of Object.entries(docs)) db.docs.set(p, d);
  return db;
}

// ---------- puro ----------

test('versões: similaridade de trigramas, melhor nota e texto narrado', () => {
  assert.equal(similaridade('Café coado sem amargor', 'Café coado sem amargor'), 1);
  assert.ok(similaridade('Seu café coado amarga? O erro está na água', 'Três hábitos para dormir melhor hoje') < 0.2);
  assert.ok(similaridade('Escalde o filtro antes de passar o café hoje!', 'Escalde o filtro antes de passar o café.') > SIMILARIDADE_MAX);
  assert.equal(melhorVersao([V('A', 'a', 7.8), V('B', 'b', 8.1)]).letra, 'B');
  assert.equal(melhorVersao([V('A', 'a', 8), V('B', 'b', 8)]).letra, 'A');
  assert.deepEqual(textoNarracao({ roteiro: 'Corpo.' }), { texto: 'Corpo.', letra: null });
  const vs = [V('A', 'a'), V('B', 'b')];
  assert.deepEqual(textoNarracao({ roteiro: 'Corpo.', versoes: vs }), { texto: 'Gancho A Corpo.', letra: 'A' });
  assert.deepEqual(textoNarracao({ roteiro: 'Corpo.', versoes: vs, versaoEscolhida: { letra: 'B' } }), { texto: 'Gancho B Corpo.', letra: 'B' });
});

test('renarrar pula o Omni e a capa', () => {
  assert.equal(proximaEtapa('reel_omni', 'tts', true), 'render');
  assert.equal(proximaEtapa('reel_omni', 'render', true), 'pronto');
  assert.equal(proximaEtapa('reel_omni', 'tts'), 'omni_iniciar');
  assert.equal(proximaEtapa('reel_omni', 'render'), 'capa');
});

test('aprovação automática: 8,4 com mínimo 8,5 não aprova; 8,5 aprova; escolha, refação e pausa seguram', () => {
  const eq = aplicarPreset('equilibrado');
  assert.equal(podeAprovarSozinho(item({ nota: 8.4 }), eq).ok, false);
  assert.deepEqual(podeAprovarSozinho(item({ nota: 8.5 }), eq), { ok: true, regra: 'Posts ≥ 8,5', acao: 'agendar', nota: 8.5 });
  assert.equal(podeAprovarSozinho(item({ fila: 'video', formato: 'reel_omni' }), eq).ok, false, 'vídeo desligado no equilibrado');
  assert.match(podeAprovarSozinho(item({ versoes: [V('A', 'a'), V('B', 'b')], versaoEscolhida: null }), eq).motivo, /escolha/);
  assert.match(podeAprovarSozinho(item({ comentarioRefazer: 'mais curto' }), eq).motivo, /refação/);
  assert.match(podeAprovarSozinho(item(), eq, ['post']).motivo, /pausada/);
  assert.equal(podeAprovarSozinho(item(), aplicarPreset('conferir')).ok, false);
});

test('WhatsApp: A 12 B escolhe a versão, V 12 veta', () => {
  assert.deepEqual(lerComando('A 12 B'), { acao: 'aprovar', codigo: 12, motivo: '', letra: 'B' });
  assert.deepEqual(lerComando('a12 a'), { acao: 'aprovar', codigo: 12, motivo: '', letra: 'A' });
  assert.deepEqual(lerComando('V 12'), { acao: 'vetar', codigo: 12, motivo: '' });
  assert.equal(lerComando('A 12 C'), null);
  assert.equal(lerComando('V 12 agora'), null);
});

test('mensagem de "pronto" com duas versões mostra A e B e como escolher', () => {
  const m = mensagemPronto(item({ id: '12', versoes: [V('A', 'Primeira linha A\nsegunda', 7.8), V('B', 'Linha B', 8.1)], versaoEscolhida: { letra: 'B' } }), 'https://link');
  assert.match(m, /A · pergunta · nota 7.8: Primeira linha A segunda/);
  assert.match(m, /B \(em uso\)/);
  assert.match(m, /A 12 A ou A 12 B/);
});

test('link do "pronto": carrossel abre uma página com todas as lâminas; um arquivo só, ou falha no envio, abre o arquivo', async () => {
  Object.assign(process.env, { WORKER_URL: 'https://w', MIDIA_SEGREDO: 'mid', ARQUIVOS_SEGREDO: 'arq' });
  const img = (n) => ({ chave: `imagens/12/${n}.jpg`, mime: 'image/jpeg', tipo: 'imagem' });
  const original = globalThis.fetch;
  const envios = [];
  let status = 201;
  globalThis.fetch = async (url, init) => {
    envios.push({ url: String(url), init });
    return new Response(null, { status });
  };
  try {
    const carrossel = item({ id: '12', arquivos: [img('capa'), img('lamina-1'), img('lamina-2')] });
    assert.match(await linkDoPronto(carrossel), /^https:\/\/w\/m\/imagens\/12\/previa\.html\?e=/);
    assert.equal(envios[0].url, 'https://w/arquivos/imagens/12/previa.html');
    assert.match(envios[0].init.headers['content-type'], /^text\/html/);
    const html = new TextDecoder().decode(envios[0].init.body);
    const fotos = [...html.matchAll(/<img src="([^"]+)"/g)].map((m) => new URL(m[1]));
    assert.deepEqual(fotos.map((u) => u.pathname), ['/m/imagens/12/capa.jpg', '/m/imagens/12/lamina-1.jpg', '/m/imagens/12/lamina-2.jpg']);
    for (const u of fotos) assert.ok(await conferirAssinatura('mid', u.pathname.slice(3), u.searchParams.get('e'), u.searchParams.get('s')));

    status = 500;
    assert.match(await linkDoPronto(carrossel), /\/m\/imagens\/12\/capa\.jpg\?/);
    envios.length = 0;
    assert.match(await linkDoPronto(item({ id: '12', arquivos: [img('capa')] })), /capa\.jpg\?/);
    assert.match(await linkDoPronto(item({ id: '12', arquivos: [img('capa-reel'), { chave: 'videos/12/reel.mp4', mime: 'video/mp4', tipo: 'video' }] })), /reel\.mp4\?/);
    assert.equal(await linkDoPronto(item({ id: '12' })), '(sem arquivo)');
    assert.equal(envios.length, 0);
  } finally {
    globalThis.fetch = original;
  }
});

// ---------- transações ----------

test('modo "eu escolho": aprovar sem escolha é recusado; escolher troca a legenda e libera', async () => {
  const db = banco({ 'itens/12': item({ versoes: [V('A', 'Legenda A', 7.8), V('B', 'Legenda B', 8.1)], legenda: 'Legenda A', nota: 7.8 }) });
  const r = await decidirItem(db, 12, 'aprovar', '', 'eu', 'painel', 'agora');
  assert.equal(r.aceita, false);
  assert.match(r.erro, /Escolha a versão/);
  assert.deepEqual(await escolherVersao(db, 12, 'B', 'usuario', 59.8), { ok: true, renarrar: false });
  const i = db.ler('itens/12');
  assert.equal(i.legenda, 'Legenda B');
  assert.equal(i.nota, 8.1);
  assert.equal(i.versaoEscolhida.letra, 'B');
  assert.equal((await decidirItem(db, 12, 'aprovar', '', 'eu', 'painel', 'agora')).aceita, true);
  assert.equal((await escolherVersao(db, 12, 'A', 'usuario', 59.8)).ok, false, 'depois de aprovado não troca');
});

test('Reel narrado com A: escolher B renarra sem novo pedido ao Omni e reserva a renarração', async () => {
  const db = banco({
    [MES]: { real: 1, reservado: 0, alertasEnviados: [] },
    'itens/12': item({ fila: 'video', formato: 'reel_omni', versoes: [V('A', 'A', 8), V('B', 'B', 7.9)], versaoNarrada: 'A', omniPedidos: 1, reservaRestante: 0 }),
  });
  assert.deepEqual(await escolherVersao(db, 12, 'B', 'usuario', 59.8), { ok: true, renarrar: true });
  const i = db.ler('itens/12');
  assert.equal(i.status, 'GERANDO');
  assert.equal(i.etapa, 'tts');
  assert.equal(i.renarrar, true);
  assert.equal(i.omniPedidos, 1);
  assert.equal(i.reservaRestante, ESTIMATIVA_RENARRAR);
  assert.equal(db.ler(MES).reservado, ESTIMATIVA_RENARRAR);
  const semVerba = banco({ [MES]: { real: 56.8, reservado: 0, alertasEnviados: [] }, 'itens/12': item({ formato: 'reel_omni', versoes: [V('A', 'A'), V('B', 'B')], versaoNarrada: 'A' }) });
  assert.match((await escolherVersao(semVerba, 12, 'B', 'usuario', 59.8)).erro, /Sem orçamento/);
});

test('Equilibrado agenda sozinho um post com nota ≥ 8,5 e registra tudo; o veto desfaz', async () => {
  const agenda = { fila: 'post', dias: [0, 1, 2, 3, 4, 5, 6], horarios: ['18:00'], ativo: true };
  const db = banco({ 'agendas/a1': agenda, 'itens/12': item({ id: '12' }) });
  const cfg = { ...aplicarPreset('equilibrado'), versao: 7 };
  const r = await aprovarSozinho(db, { ...db.ler('itens/12'), id: '12' }, cfg);
  assert.equal(r.ok, true);
  const i = db.ler('itens/12');
  assert.equal(i.status, 'AGENDADO');
  assert.ok(i.agendadoPara);
  assert.equal(i.aprovadoPor.regra, 'Posts ≥ 8,5');
  assert.equal(i.aprovadoPor.versaoConfig, 7);
  const aprov = db.lista('aprovacoes');
  assert.equal(aprov[0].canal, 'auto');
  const acao = db.lista('acoesAuto')[0];
  assert.equal(acao.tipo, 'aprovacao');
  assert.equal(acao.versaoConfig, 7);
  assert.equal(acao.nota, 8.7);
  assert.ok(db.lista('notificacoes').some((n) => n.tipo === 'auto'));
  assert.match(r.texto, /V 12/);

  const v = await vetar(db, 12, 'dono');
  assert.equal(v.ok, true);
  assert.equal(db.ler('itens/12').status, 'PENDENTE_APROVACAO');
  assert.equal(db.ler('itens/12').aprovadoPor, null);
  assert.ok(db.ler(`acoesAuto/${acao.id}`).desfeitaEm);
  assert.equal((await vetar(db, 12, 'dono')).ok, false, 'sem aprovação automática não há o que vetar');
});

test('Piloto "publicar": janela de veto agenda para agora + janela; limite diário empurra para a próxima vaga', async () => {
  const piloto = aplicarPreset('piloto');
  const comJanela = { ...piloto, aprovacaoAuto: { ...piloto.aprovacaoAuto, janelaVetoH: 2 } };
  const db = banco({ 'itens/12': item({ id: '12', nota: 8 }) });
  const r = await aprovarSozinho(db, { ...db.ler('itens/12'), id: '12' }, comJanela, [], new Date());
  assert.equal(r.ok, true);
  const i = db.ler('itens/12');
  assert.equal(i.status, 'AGENDADO');
  assert.ok(Math.abs(Date.parse(i.agendadoPara) - (Date.now() + 2 * 3_600_000)) < 60_000);

  const cheio = banco({
    'itens/12': item({ id: '12', nota: 8 }),
    'itens/1': { fila: 'post', status: 'PUBLICADO', publicadoEm: new Date(Date.now() - 60_000).toISOString() },
    'itens/2': { fila: 'post', status: 'APROVADO' },
  });
  const r2 = await aprovarSozinho(cheio, { ...cheio.ler('itens/12'), id: '12' }, piloto, [], new Date());
  assert.equal(r2.ok, true);
  assert.equal(cheio.ler('itens/12').status, 'AGENDADO', 'limite de 2 posts no dia: não publica agora');
  assert.match(cheio.lista('acoesAuto')[0].detalhe, /limite do dia/);
});
