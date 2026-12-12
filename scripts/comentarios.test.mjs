// Fase 3 da v2: comentários. Regras puras, sublimite na reserva e a tarefa do processador sobre o Firestore em memória,
// com a Meta e o Gemini simulados no `fetch`. Nenhuma chamada externa.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { aplicarPreset, AUTONOMIA_PADRAO } from '../lib/autonomia.ts';
import { conferirResposta, noSilencio, podeResponderSozinho } from '../lib/comentarios.ts';
import { cifrar } from '../lib/cripto.ts';
import { MES_VAZIO, competencia, reservar, separadoRespostas } from '../lib/orcamento.ts';
import { usarBanco } from '../processador/firestore.ts';
import { usarChaveGemini } from '../processador/gemini.ts';
import { esquecerPerfil } from '../processador/perfil.ts';
import { comentarios, enviarResposta } from '../processador/tarefas/comentarios.ts';

const K = randomBytes(32).toString('base64url');
process.env.POSTAI_CHAVE_CRIPTO = K;
usarChaveGemini(async () => 'chave-teste');

const MEU = '1789';
const MEIO_DIA = new Date('2026-12-11T15:00:00Z'); // 12:00 em São Paulo, fora do silêncio
const auto = (o = {}) => ({ ...aplicarPreset('equilibrado', AUTONOMIA_PADRAO), ...o });

// ---------- puro ----------

test('podeResponderSozinho: "nunca" vence, confiança, silêncio, limite do dia e sublimite', () => {
  const cfg = auto();
  const ctx = { respondidasHoje: 0, gastoRespostasMes: 0, estimativa: 0.02, agora: MEIO_DIA };
  assert.deepEqual(podeResponderSozinho({ categoria: 'elogio', confianca: 0.9 }, cfg, ctx), { ok: true });
  assert.equal(podeResponderSozinho({ categoria: 'preco', confianca: 0.99 }, cfg, ctx).ok, false);
  assert.equal(podeResponderSozinho({ categoria: 'elogio', confianca: 0.6 }, cfg, ctx).ok, false);
  const conflito = { ...cfg, respostas: { ...cfg.respostas, categoriasAuto: ['elogio'], categoriasNunca: ['elogio'] } };
  assert.match(podeResponderSozinho({ categoria: 'elogio', confianca: 1 }, conflito, ctx).motivo, /nunca/);
  assert.match(podeResponderSozinho({ categoria: 'elogio', confianca: 1 }, cfg, { ...ctx, agora: new Date('2026-12-12T02:00:00Z') }).motivo, /silencioso/);
  assert.match(podeResponderSozinho({ categoria: 'elogio', confianca: 1 }, cfg, { ...ctx, respondidasHoje: 30 }).motivo, /limite/);
  const sub = { ...cfg, respostas: { ...cfg.respostas, sublimiteMes: 1 } };
  assert.match(podeResponderSozinho({ categoria: 'elogio', confianca: 1 }, sub, { ...ctx, gastoRespostasMes: 0.99 }).motivo, /^sublimite/);
  assert.equal(podeResponderSozinho({ categoria: 'elogio', confianca: 1 }, AUTONOMIA_PADRAO, ctx).ok, false); // Conferir tudo = só sugere
});

test('noSilencio atravessa a meia-noite; conferirResposta pega tamanho e palavra proibida sem acento', () => {
  const s = { ligado: true, de: '22:00', ate: '08:00' };
  assert.equal(noSilencio(s, new Date('2026-12-12T01:30:00Z')), true); // 22:30 SP
  assert.equal(noSilencio(s, new Date('2026-12-12T10:30:00Z')), true); // 07:30 SP
  assert.equal(noSilencio(s, MEIO_DIA), false);
  assert.equal(noSilencio({ ...s, ligado: false }, new Date('2026-12-12T01:30:00Z')), false);
  const cfg = auto();
  assert.deepEqual(conferirResposta('Obrigado pelo carinho!', cfg), { ok: true });
  assert.match(conferirResposta('Temos GARANTÍA total', cfg).motivo, /garantia/);
  assert.match(conferirResposta('x'.repeat(301), cfg).motivo, /301/);
});

test('sublimite: a geração não come a parte guardada para respostas', () => {
  const mes = { ...MES_VAZIO, real: 50, categorias: { respostas: 1 } };
  assert.equal(separadoRespostas(mes, null), 0);
  assert.equal(separadoRespostas(mes, 3), 2);
  assert.equal(separadoRespostas({ ...mes, categorias: { respostas: 5 } }, 3), 0);
  // 95% de 59,80 = 56,81; sem sublimite cabe 6; com 3 de sublimite (2 sobrando) o limite vira 54,81.
  assert.equal(reservar(mes, 4, 59.8).ok, true);
  const r = reservar(mes, 5, 59.8, 3);
  assert.equal(r.ok, false);
  assert.match(r.motivo, /guardados para respostas/);
});

// ---------- tarefa ----------

/** Meta + Gemini falsos. `classes` = categoria por id; registra as chamadas. */
function simular({ comentarios: lista, classes, resposta = 'Obrigado pelo carinho!', replies = {} }) {
  const chamadas = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const metodo = init.method ?? 'GET';
    chamadas.push(`${metodo} ${u.replace(/access_token=[^&]+/, 'access_token=T')} ${init.body instanceof URLSearchParams ? init.body.toString() : ''}`);
    const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
    if (u.includes('generativelanguage')) {
      const prompt = JSON.parse(init.body).contents[0].parts[0].text;
      const dados = prompt.includes('Classifique')
        ? { comentarios: Object.entries(classes).map(([id, categoria]) => ({ id, categoria, confianca: 0.95 })) }
        : { resposta };
      return json({ candidates: [{ content: { parts: [{ text: JSON.stringify(dados) }] } }], usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 50 } });
    }
    if (/\/comments\?/.test(u)) return json({ data: lista });
    const rep = u.match(/\/(\d+)\/replies/);
    if (rep && metodo === 'GET') return json({ data: replies[rep[1]] ?? [] });
    if (rep) return json({ id: `r${rep[1]}` });
    return json({ success: true });
  };
  return chamadas;
}

function banco(cfg = auto()) {
  const db = new FakeFirestore();
  db.docs.set('config/perfil', { igUserId: MEU, tokenCifrado: cifrar('tok', K) });
  db.docs.set('config/autonomia', cfg);
  db.docs.set('itens/7', { codigo: 7, status: 'PUBLICADO', igMediaId: '555', legenda: 'Café coado em 3 passos', publicadoEm: '2026-12-10T12:00:00.000Z' });
  usarBanco(db);
  esquecerPerfil();
  return db;
}

const C = (id, text, username, minuto, fromId = '9' + id) => ({ id, text, username, from: { id: fromId, username }, timestamp: `2026-12-11T14:${String(minuto).padStart(2, '0')}:00+0000`, hidden: false });

test('tarefa: elogio respondido sozinho, preço vai para você, spam ocultado, o próprio perfil ignorado', async () => {
  const db = banco();
  const lista = [C('10004', 'Eu respondo aqui', 'eu', 40, MEU), C('10003', 'GANHE SEGUIDORES bit.ly', 'bot', 30), C('10002', 'Quanto custa?', 'ana', 20), C('10001', 'Amei!!', 'bia', 10)];
  const chamadas = simular({ comentarios: lista, classes: { 10001: 'elogio', 10002: 'preco', 10003: 'spam' } });

  const r = await comentarios(MEIO_DIA);
  assert.match(r, /3 novo\(s\); 1 respondido\(s\) pela IA; 1 para você/);
  assert.equal(db.ler('comentarios/10004'), undefined);
  const bia = db.ler('comentarios/10001');
  assert.equal(bia.estado, 'respondido');
  assert.deepEqual([bia.resposta.estado, bia.resposta.replyId, bia.resposta.origem], ['enviada', 'r10001', 'auto']);
  assert.equal(db.ler('comentarios/10002').estado, 'precisa_voce');
  assert.equal(db.ler('comentarios/10003').oculto, true);
  assert.deepEqual(db.lista('acoesAuto').map((a) => a.tipo).sort(), ['ocultarComentario', 'resposta']);
  assert.ok(chamadas.some((c) => c.startsWith('POST') && c.includes('/10003 ') && c.includes('hide=true')));
  assert.ok(db.lista('notificacoes').some((n) => n.tipo === 'esperando' && n.link === '/comentarios?aba=voce'));
  const mes = db.ler(`custosMes/${competencia(new Date())}`);
  assert.ok(Math.abs(mes.reservado) < 1e-9, 'reserva devolvida');
  assert.equal(typeof mes.categorias.respostas, 'number');
  assert.equal(db.ler('sistema/comentarios').respostasDia.n, 1);

  // Mesma rodada de novo: antes de 15 min não lê; depois, o cursor descarta o que já viu.
  assert.equal(await comentarios(new Date(MEIO_DIA.getTime() + 2 * 60_000)), 'nada a fazer');
  assert.match(await comentarios(new Date(MEIO_DIA.getTime() + 16 * 60_000)), /nada novo/);
});

test('tarefa: no modo sugerir nada sai sozinho (nem ocultar spam)', async () => {
  const db = banco(AUTONOMIA_PADRAO);
  const chamadas = simular({ comentarios: [C('20002', 'spam spam', 'bot', 30), C('20001', 'Amei', 'bia', 10)], classes: { 20001: 'elogio', 20002: 'spam' } });
  assert.match(await comentarios(MEIO_DIA), /0 respondido\(s\) pela IA; 2 para você/);
  assert.equal(chamadas.filter((c) => c.startsWith('POST') && c.includes('graph.instagram')).length, 0);
  assert.equal(db.lista('acoesAuto').length, 0);
});

test('tarefa: palavra proibida na resposta gerada segura como rascunho', async () => {
  const db = banco();
  simular({ comentarios: [C('30001', 'Funciona mesmo?', 'ana', 10)], classes: { 30001: 'pergunta' }, resposta: 'Sim, com garantia!' });
  await comentarios(MEIO_DIA);
  const c = db.ler('comentarios/30001');
  assert.equal(c.estado, 'precisa_voce');
  assert.equal(c.resposta.estado, 'rascunho');
  assert.match(c.resposta.erro, /garantia/);
});

test('enviarResposta: depois de uma queda, acha a resposta já publicada e não reenvia', async () => {
  const db = banco();
  db.docs.set('comentarios/40001', { id: '40001', item: '7', texto: 'Amei', autor: 'bia', estado: 'classificado', oculto: false, resposta: { texto: 'Valeu!', origem: 'auto', estado: 'enviando', replyId: null, travaAte: '2026-01-01T00:00:00.000Z', acaoAutoId: null } });
  const chamadas = simular({ comentarios: [], classes: {}, replies: { 40001: [{ id: 'r-antiga', text: 'Valeu!', from: { id: MEU } }] } });
  const r = await enviarResposta('40001', 'Valeu!', 'auto', 'tok', MEU);
  assert.deepEqual(r, { ok: true, replyId: 'r-antiga' });
  assert.equal(chamadas.filter((c) => c.startsWith('POST')).length, 0);
  assert.equal(db.ler('comentarios/40001').resposta.estado, 'enviada');
  // Já enviada: a segunda chamada não faz nada na Meta.
  assert.deepEqual(await enviarResposta('40001', 'Valeu!', 'auto', 'tok', MEU), { ok: true, replyId: 'r-antiga' });
  assert.equal(chamadas.length, 1);
});

test('pedidos do painel: publica a resposta editada e apaga a resposta desfeita', async () => {
  const db = banco();
  db.docs.set('sistema/comentarios', { midias: [], listaEm: MEIO_DIA.toISOString(), lidoEm: MEIO_DIA.toISOString(), pedidos: true, respostasDia: { dia: '', n: 0 } });
  db.docs.set('comentarios/50001', { id: '50001', item: '7', texto: 'Quanto custa?', autor: 'ana', estado: 'precisa_voce', oculto: false, resposta: { texto: 'Te chamo no direct!', origem: 'manual', estado: 'publicar', replyId: null, travaAte: null, acaoAutoId: null } });
  db.docs.set('comentarios/50002', { id: '50002', item: '7', texto: 'Amei', autor: 'bia', estado: 'respondido', oculto: false, desfazer: 'resposta', resposta: { texto: 'Valeu', origem: 'auto', estado: 'enviada', replyId: 'r9', travaAte: null, acaoAutoId: 'a1' } });
  const chamadas = simular({ comentarios: [], classes: {} });
  const r = await comentarios(new Date(MEIO_DIA.getTime() + 60_000));
  assert.match(r, /respondido 50001/);
  assert.match(r, /resposta apagada 50002/);
  assert.equal(db.ler('comentarios/50001').resposta.estado, 'enviada');
  assert.equal(db.ler('comentarios/50002').resposta.estado, 'apagada');
  assert.ok(chamadas.some((c) => c.startsWith('DELETE') && c.includes('/r9')));
  assert.equal(db.ler('sistema/comentarios').pedidos, false);
});
