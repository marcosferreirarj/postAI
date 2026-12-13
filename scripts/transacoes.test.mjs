// Transações do Budget Guard, da aprovação, do "Tentar de novo", do gasto do painel e do despacho, sobre um
// Firestore em memória (scripts/fakeFirestore.mjs). Nenhuma chamada externa.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { usarBanco } from '../processador/firestore.ts';
import { conferirAlertas, liberarReserva, registrarCusto, reservarItem } from '../processador/custos.ts';
import { despacho } from '../processador/tarefas/despacho.ts';
import { decidirItem, excluirItem } from '../lib/aprovacao.ts';
import { baixarAvulso, liberarAvulso, reservarAvulso, tentarDeNovo } from '../lib/gastos.ts';
import { competencia, escolherCandidato, ESTIMATIVA_POR_FORMATO } from '../lib/orcamento.ts';

const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const MES = `custosMes/${competencia(new Date())}`;
const PRECO = { modelo: 'gemini-3.8-flash', etapa: 'roteiro', entradaPorMilhao: 0, saidaPorMilhao: 1_000_000, porUnidade: 0, validoDe: '2026-01-01', validoAte: null };

function banco(docs = {}) {
  const db = new FakeFirestore();
  db.docs.set('catalogoModelos/p1', PRECO);
  for (const [p, d] of Object.entries(docs)) db.docs.set(p, d);
  usarBanco(db);
  return db;
}

const item = (extra = {}) => ({ codigo: 7, fila: 'post', formato: 'carrossel', status: 'RASCUNHO', reservaRestante: 0, tentativas: 0, atualizadoEm: '2026-12-01T00:00:00Z', ...extra });

test('reservarItem soma a estimativa (+ capa) e recusa acima de 95% do teto', async () => {
  const db = banco({ 'itens/7': item({ formato: 'reel_hibrido', capaIa: true }), [MES]: { real: 0, reservado: 0 } });
  assert.deepEqual(await reservarItem('7'), { ok: true });
  perto(db.ler('itens/7').reservaRestante, 2.9302 + 0.3014);
  perto(db.ler(MES).reservado, 3.2316);
  banco({ 'itens/7': item(), [MES]: { real: 56.5, reservado: 0 } });
  const r = await reservarItem('7');
  assert.equal(r.ok, false);
  assert.match(r.motivo, /95% do teto/);
});

test('registrarCusto baixa a reserva, soma o real, grava o custo e marca os alertas (100% sempre)', async () => {
  const db = banco({ 'itens/7': item({ reservaRestante: 0.5 }), [MES]: { real: 59, reservado: 0.5, alertasEnviados: [50, 80, 95] } });
  // 1 token de saída a R$ 1 por token = R$ 1.
  const custo = await registrarCusto('7', 'roteiro', 'gemini-3.8-flash', { tokensSaida: 1 });
  perto(custo, 1);
  const mes = db.ler(MES);
  perto(mes.real, 60);
  perto(mes.reservado, 0);
  assert.deepEqual(mes.alertasEnviados, [50, 80, 95, 100]);
  assert.equal(db.ler('itens/7').reservaRestante, 0);
  assert.equal(db.lista('custos').length, 1);
  assert.match(db.lista('logs').at(-1).texto, /passou do teto/);
});

test('liberarReserva devolve a sobra ao mês e zera o item', async () => {
  const db = banco({ 'itens/7': item({ reservaRestante: 0.4 }), [MES]: { real: 1, reservado: 1 } });
  await liberarReserva('7');
  perto(db.ler(MES).reservado, 0.6);
  assert.equal(db.ler('itens/7').reservaRestante, 0);
});

test('conferirAlertas avisa o gasto feito pelo painel, uma vez só', async () => {
  const db = banco({ [MES]: { real: 48, reservado: 0, alertasEnviados: [] } });
  await conferirAlertas();
  await conferirAlertas();
  assert.deepEqual(db.ler(MES).alertasEnviados, [50, 80]);
  assert.equal(db.lista('logs').length, 2);
});

test('escolherCandidato: Reel caro não trava o post que cabe; fila sem nada que caiba fica pausada', () => {
  const mes = { real: 52, reservado: 0, alertasEnviados: [] };
  const candidatos = [
    { id: '1', fila: 'video', formato: 'reel_omni', atualizadoEm: '2026-12-01' },
    { id: '2', fila: 'post', formato: 'carrossel', atualizadoEm: '2026-12-02' },
  ];
  const r = escolherCandidato(candidatos, mes, 59.8);
  assert.equal(r.proximo?.id, '2');
  assert.deepEqual(r.pausadas, ['video']);
  // Teto maior: os dois cabem, nada pausado, o mais antigo primeiro.
  const r2 = escolherCandidato(candidatos, mes, 100);
  assert.equal(r2.proximo?.id, '1');
  assert.deepEqual(r2.pausadas, []);
});

test('tentarDeNovo reserva de novo a estimativa do item; recusa sem orçamento', async () => {
  const db = banco({ 'itens/7': item({ status: 'ERRO', etapa: 'imagem', erro: 'x', tentativas: 3 }), [MES]: { real: 0, reservado: 0 } });
  assert.deepEqual(await tentarDeNovo(db, 7, 59.8), { ok: true });
  const i = db.ler('itens/7');
  assert.equal(i.status, 'GERANDO');
  perto(i.reservaRestante, ESTIMATIVA_POR_FORMATO.carrossel);
  perto(db.ler(MES).reservado, ESTIMATIVA_POR_FORMATO.carrossel);
  const db2 = banco({ 'itens/7': item({ status: 'ERRO', etapa: 'imagem' }), [MES]: { real: 56.5, reservado: 0 } });
  const r2 = await tentarDeNovo(db2, 7, 59.8);
  assert.equal(r2.ok, false);
  assert.equal(db2.ler('itens/7').status, 'ERRO');
  // Erro de publicação (sem etapa): volta para APROVADO sem reservar.
  const db3 = banco({ 'itens/7': item({ status: 'ERRO', etapa: null }), [MES]: { real: 59, reservado: 0 } });
  assert.deepEqual(await tentarDeNovo(db3, 7, 59.8), { ok: true });
  assert.equal(db3.ler('itens/7').status, 'APROVADO');
  assert.equal(db3.ler(MES).reservado, 0);
});

test('gasto do painel: reserva antes, baixa depois; falha devolve a reserva', async () => {
  const db = banco({ [MES]: { real: 1, reservado: 0 } });
  assert.deepEqual(await reservarAvulso(db, 0.06, 59.8), { ok: true });
  perto(db.ler(MES).reservado, 0.06);
  await baixarAvulso(db, 0.06, 0.04, { item: 'painel', etapa: 'legenda', modelo: 'm', uso: {} });
  perto(db.ler(MES).real, 1.04);
  perto(db.ler(MES).reservado, 0);
  assert.equal(db.lista('custos')[0].custo, 0.04);
  await reservarAvulso(db, 0.06, 59.8);
  await liberarAvulso(db, 0.06);
  perto(db.ler(MES).reservado, 0);
  const cheio = banco({ [MES]: { real: 56.8, reservado: 0 } });
  assert.equal((await reservarAvulso(cheio, 0.06, 59.8)).ok, false);
});

test('decidirItem: aprova uma vez só, registra em aprovacoes e agenda na próxima vaga', async () => {
  const db = banco({
    'itens/7': item({ status: 'PENDENTE_APROVACAO' }),
    'agendas/a': { fila: 'post', dias: [0, 1, 2, 3, 4, 5, 6], horarios: ['18:00'], ativo: true },
  });
  const d = await decidirItem(db, 7, 'aprovar', '', 'dono', 'painel');
  assert.equal(d.aceita, true);
  assert.equal(db.ler('itens/7').status, 'AGENDADO');
  assert.ok(db.ler('itens/7').agendadoPara);
  const d2 = await decidirItem(db, 7, 'aprovar', '', 'dono', 'whatsapp');
  assert.equal(d2.aceita, false);
  assert.deepEqual(db.lista('aprovacoes').map((a) => a.aceita).sort(), [false, true]);
});

const AGORA = new Date('2026-12-14T15:00:00Z'); // seg 12:00 em SP: gera a vaga das 18:00
const agendaDespacho = (formato) => ({
  'agendas/a': { fila: formato === 'carrossel' ? 'post' : 'video', dias: [1], horarios: ['18:00'], ativo: true },
  'temas/t': { tema: 'Café', fila: formato === 'carrossel' ? 'post' : 'video', formatoPadrao: formato, prioridade: 3, ativo: true },
});

test('despacho cria o item da vaga quando o orçamento comporta', async () => {
  const db = banco({ ...agendaDespacho('carrossel'), [`custosMes/${competencia(AGORA)}`]: { real: 0, reservado: 0 } });
  const r = await despacho(AGORA);
  assert.match(r, /1 item\(ns\) criados/);
  assert.equal(db.lista('itens').length, 1);
});

test('despacho pula a vaga sem orçamento (não acumula rascunho) e avisa', async () => {
  const db = banco({ ...agendaDespacho('reel_omni'), [`custosMes/${competencia(AGORA)}`]: { real: 54, reservado: 0 } });
  const r = await despacho(AGORA);
  assert.match(r, /0 item\(ns\) criados/);
  assert.match(r, /1 pulada/);
  assert.equal(db.lista('itens').length, 0);
  assert.ok(db.lista('logs').some((l) => /sem orçamento/.test(l.texto)));
});

test('excluirItem apaga o item e devolve toda a mídia dele, inclusive a que não está em `arquivos`', async () => {
  for (const status of ['PENDENTE_APROVACAO', 'ERRO', 'DESCARTADO', 'AGENDADO', 'APROVADO']) {
    const db = banco({ 'itens/7': item({ status, arquivos: [{ chave: 'envios/a.mp4' }, { chave: 'videos/7/reel.mp4' }] }), 'itens/8': item({ codigo: 8 }) });
    const r = await excluirItem(db, 7);
    assert.equal(r.ok, true, status);
    assert.equal(db.ler('itens/7'), undefined);
    assert.ok(db.ler('itens/8'));
    for (const c of ['envios/a.mp4', 'videos/7/reel.mp4', 'videos/7/omni.mp4', 'audios/7/narracao.wav', 'imagens/7/capa.jpg', 'imagens/7/capa-reel.jpg', 'imagens/7/previa.html', 'imagens/7/foto-4.jpg', 'imagens/7/lamina-4.jpg']) assert.ok(r.chaves.includes(c), c);
    assert.equal(new Set(r.chaves).size, r.chaves.length);
  }
});

test('excluirItem recusa item gerando, publicando, publicado, no meio de um envio ou que não existe', async () => {
  for (const extra of [{ status: 'RASCUNHO' }, { status: 'GERANDO' }, { status: 'REFAZER' }, { status: 'PUBLICANDO' }, { status: 'PUBLICADO' }, { status: 'ERRO', ytEstado: 'enviando' }, { status: 'APROVADO', tkEstado: 'enviando' }, { status: 'PENDENTE_APROVACAO', capaEstado: 'gerando' }]) {
    const db = banco({ 'itens/7': item(extra) });
    assert.equal((await excluirItem(db, 7)).ok, false, JSON.stringify(extra));
    assert.ok(db.ler('itens/7'));
  }
  assert.equal((await excluirItem(banco(), 7)).ok, false);
});

test('excluirItem só manda apagar no YouTube o Short que ainda não foi ao ar', async () => {
  const yt = { ytEstado: 'enviado', ytVideoId: 'v1', tkEstado: 'entregue' };
  const agendado = await excluirItem(banco({ 'itens/7': item({ status: 'AGENDADO', ...yt }) }), 7);
  assert.deepEqual([agendado.ytVideoId, agendado.ytNoAr, agendado.tkEntregue], ['v1', false, true]);
  const erro = await excluirItem(banco({ 'itens/7': item({ status: 'ERRO', ...yt }) }), 7);
  assert.deepEqual([erro.ytVideoId, erro.ytNoAr], [null, true]);
});
