// Pauta do tema: regras puras, previsão da fila, despacho tirando a ideia na transação e o "não repita" do roteiro.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { usarBanco } from '../processador/firestore.ts';
import { despacho } from '../processador/tarefas/despacho.ts';
import { competencia } from '../lib/orcamento.ts';
import { editarPauta, historicoDoTema, juntarPauta, pautaGerando, preverFila, soltarPauta, temaDaVez, tirarDaPauta, travarPauta, vagasFuturas } from '../lib/pauta.ts';
import { promptPauta, promptRoteiro } from '../processador/prompts.ts';

const I = (titulo) => ({ titulo, descricao: `sobre ${titulo}` });

test('tirarDaPauta: primeira ou a pedida; ideia que já saiu = null; acabou só ao tirar a última', () => {
  assert.deepEqual(tirarDaPauta([I('a'), I('b')]), { ideia: I('a'), resto: [I('b')], acabou: false });
  assert.deepEqual(tirarDaPauta([I('a'), I('b')], 'b'), { ideia: I('b'), resto: [I('a')], acabou: false });
  assert.equal(tirarDaPauta([I('a')], 'x'), null);
  assert.equal(tirarDaPauta([I('a')]).acabou, true);
  // Tema sem pauta: modo livre e nenhum aviso.
  assert.deepEqual(tirarDaPauta(undefined), { ideia: null, resto: [], acabou: false });
});

test('juntarPauta põe no fim e não repete título (acento e caixa não contam)', () => {
  const p = juntarPauta([I('Café gelado')], [I('cafe GELADO!'), I('Chá'), I('chá'), { titulo: '  ', descricao: '' }]);
  assert.deepEqual(p.map((i) => i.titulo), ['Café gelado', 'Chá']);
});

test('editarPauta: sobe, desce, descarta; nas pontas não mexe; ideia que saiu = null', () => {
  const p = [I('a'), I('b'), I('c')];
  assert.deepEqual(editarPauta(p, 'b', 'subir').map((i) => i.titulo), ['b', 'a', 'c']);
  assert.deepEqual(editarPauta(p, 'b', 'descer').map((i) => i.titulo), ['a', 'c', 'b']);
  assert.deepEqual(editarPauta(p, 'a', 'subir').map((i) => i.titulo), ['a', 'b', 'c']);
  assert.deepEqual(editarPauta(p, 'c', 'descartar').map((i) => i.titulo), ['a', 'b']);
  assert.equal(editarPauta(p, 'z', 'descartar'), null);
});

test('temaDaVez: maior prioridade; empate, o usado há mais tempo (nunca usado primeiro)', () => {
  const t = (id, prioridade, usadoEm) => ({ id, prioridade, usadoEm });
  assert.equal(temaDaVez([t('a', 3, '2026-12-01'), t('b', 5, '2026-12-10')]).id, 'b');
  assert.equal(temaDaVez([t('a', 3, '2026-12-01'), t('b', 3)]).id, 'b');
});

test('historicoDoTema: 20 mais recentes, sem o próprio nem ERRO, título + até 200 do roteiro', () => {
  const itens = Array.from({ length: 25 }, (_, k) => ({ id: String(k), status: 'PUBLICADO', criadoEm: `2026-12-${String(k + 1).padStart(2, '0')}`, legenda: `Legenda ${k}\nresto`, roteiro: 'r'.repeat(300) }));
  itens.push({ id: 'e', status: 'ERRO', criadoEm: '2026-12-31', legenda: 'erro', roteiro: '' });
  itens.push({ id: 'x', status: 'RASCUNHO', criadoEm: '2026-12-30', legenda: '', roteiro: '', ideia: 'Ideia X' });
  const h = historicoDoTema(itens, 'x');
  assert.equal(h.length, 20);
  assert.equal(h[0], `Legenda 24: ${'r'.repeat(200)}`);
  assert.ok(!h.some((l) => /erro|Ideia X/.test(l)));
});

test('preverFila: segue a pauta de cada tema, alterna no empate, pula despachadas e filas pausadas', () => {
  const agora = new Date('2026-12-14T15:00:00Z'); // seg 12:00 SP
  const agendas = [
    { id: 'p', fila: 'post', dias: [1, 2], horarios: ['18:00'], ativo: true },
    { id: 'v', fila: 'video', dias: [1], horarios: ['19:00'], ativo: true },
  ];
  const vagas = vagasFuturas(agendas, agora, 2);
  assert.deepEqual(vagas.map((v) => v.chave), ['p_2026-12-14_18:00', 'v_2026-12-14_19:00', 'p_2026-12-15_18:00']);
  const temas = [
    { id: 'a', tema: 'A', fila: 'post', prioridade: 3, ativo: true, usadoEm: '2026-12-01', pauta: [I('a1'), I('a2')] },
    { id: 'b', tema: 'B', fila: 'post', prioridade: 3, ativo: true, pauta: [] },
    { id: 'c', tema: 'C', fila: 'post', prioridade: 5, ativo: false, pauta: [I('c1')] },
  ];
  const f = preverFila(vagas, temas, new Set(), []);
  assert.deepEqual(f.map((v) => [v.tema, v.ideia]), [['B', null], [null, null], ['A', 'a1']]);
  assert.deepEqual(preverFila(vagas, temas, new Set(['p_2026-12-14_18:00']), ['video']).map((v) => v.ideia), [null]);
  // A previsão não mexe na pauta de verdade.
  assert.equal(temas[0].pauta.length, 2);
});

const AGORA = new Date('2026-12-14T15:00:00Z'); // seg 12:00 em SP: gera a vaga das 18:00
function banco(pauta) {
  const db = new FakeFirestore();
  db.docs.set('agendas/a', { fila: 'post', dias: [1], horarios: ['18:00'], ativo: true });
  db.docs.set('temas/t', { tema: 'Café', briefing: 'Loja de café', fila: 'post', formatoPadrao: 'carrossel', prioridade: 3, ativo: true, ...(pauta ? { pauta } : {}) });
  db.docs.set(`custosMes/${competencia(AGORA)}`, { real: 0, reservado: 0 });
  usarBanco(db);
  return db;
}

test('despacho tira a primeira ideia da pauta na transação e ela vai para o item', async () => {
  const db = banco([I('Espresso'), I('Coado')]);
  await despacho(AGORA);
  const [item] = db.lista('itens');
  assert.equal(item.tema, 'Café');
  assert.equal(item.ideia, 'Espresso');
  assert.equal(item.briefing, 'Loja de café\n\nsobre Espresso');
  assert.deepEqual(db.ler('temas/t').pauta, [I('Coado')]);
  assert.ok(!db.lista('logs').some((l) => /pauta/.test(l.texto)));
});

test('despacho avisa quando a última ideia sai; tema sem pauta segue livre e não avisa', async () => {
  let db = banco([I('Espresso')]);
  await despacho(AGORA);
  assert.deepEqual(db.ler('temas/t').pauta, []);
  assert.ok(db.lista('logs').some((l) => /pauta do tema "Café" acabou/.test(l.texto)));
  db = banco();
  await despacho(AGORA);
  assert.equal(db.lista('itens')[0].ideia, undefined);
  assert.ok(!db.lista('logs').some((l) => /pauta/.test(l.texto)));
});

test('roteiro recebe o assunto da ideia e o "não repita"; pauta recebe o que saiu e o que já está nela', () => {
  const kit = { tom: '', cta: '', clichesProibidos: '', paleta: '', sobreNegocio: '', corPrincipal: '#000', corTexto: '#fff', corDestaque: '#f00' };
  const item = { formato: 'imagem', tema: 'Café', ideia: 'Espresso', comentarioRefazer: '' };
  const p = promptRoteiro(item, kit, [], undefined, false, ['Coado: roteiro antigo']);
  assert.match(p, /Assunto deste post: Espresso/);
  assert.match(p, /não repita o assunto nem o ângulo:\n- Coado: roteiro antigo/);
  assert.doesNotMatch(promptRoteiro(item, kit, []), /não repita/);
  const pp = promptPauta({ tema: 'Café', briefing: '', formato: 'carrossel', kit, jaSaiu: ['Coado'], pauta: ['Moka'] });
  assert.match(pp, /Já publicado neste tema:\n- Coado/);
  assert.match(pp, /Já está na pauta:\n- Moka/);
});

test('pauta: cada formato pede a ideia no seu molde, e a descrição com os 4 pontos não é cortada ao salvar', () => {
  const kit = { tom: '', cta: '', clichesProibidos: '', paleta: '', sobreNegocio: '', corPrincipal: '#000', corTexto: '#fff', corDestaque: '#f00' };
  const pp = (formato) => promptPauta({ tema: 'Café', briefing: '', formato, kit, jaSaiu: [], pauta: [] });
  assert.match(pp('imagem'), /uma única foto/);
  assert.match(pp('carrossel'), /capa \+ 4 lâminas/);
  assert.match(pp('reel_hibrido'), /20 segundos/);
  assert.match(pp('reel_omni'), /15 segundos/);
  for (const f of ['imagem', 'carrossel']) assert.doesNotMatch(pp(f), /narração falada/);
  for (const f of ['reel_hibrido', 'reel_omni']) assert.doesNotMatch(pp(f), /lâminas/);
  const descricao = 'x'.repeat(500);
  assert.equal(juntarPauta([], [{ titulo: 'a', descricao }])[0].descricao, descricao);
});

test('trava da pauta: o segundo pedido do mesmo tema é recusado; soltar ou 5 min liberam; outro tema não espera', async () => {
  const db = new FakeFirestore();
  await db.doc('temas/t1').set({ tema: 'Café' });
  await db.doc('temas/t2').set({ tema: 'Chá' });
  const em = (min) => new Date(Date.UTC(2026, 11, 12, 19, min));
  assert.equal(await travarPauta(db, 't1', em(0)), null);
  assert.match(await travarPauta(db, 't1', em(1)), /já está sendo gerada/);
  assert.equal(await travarPauta(db, 't2', em(1)), null);
  assert.equal(pautaGerando(db.ler('temas/t1'), em(1)), true);
  await soltarPauta(db, 't1');
  assert.equal(pautaGerando(db.ler('temas/t1'), em(1)), false);
  assert.equal(await travarPauta(db, 't1', em(2)), null);
  // O servidor morreu no meio da geração e não soltou: a trava vence sozinha.
  assert.equal(pautaGerando(db.ler('temas/t1'), em(8)), false);
  assert.equal(await travarPauta(db, 't1', em(8)), null);
  assert.match(await travarPauta(db, 'nao-existe', em(0)), /não existe/);
});
