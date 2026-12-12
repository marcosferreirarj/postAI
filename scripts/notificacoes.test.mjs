// Fase 1 da v2: autonomia (presets e validação), central de notificações, e-mail pela Resend (com fetch falso) e custo
// por resultado. Sem chamadas externas.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { usarBanco } from '../processador/firestore.ts';
import { registrarCusto } from '../processador/custos.ts';
import { email } from '../processador/tarefas/email.ts';
import { limparAntigas } from '../processador/tarefas/backup.ts';
import { AUTONOMIA_PADRAO, aplicarPreset, normalizarAutonomia, presetDe, validarAutonomia } from '../lib/autonomia.ts';
import { emSilencio, notificar, planejarEnvio, semanaIso, NOTIFICACOES_PADRAO } from '../lib/notificacoes.ts';
import { enviarResend, montarEmail, montarResumo } from '../lib/emails.ts';
import { custoPorGrupo, custoPorResultado, somarCustos } from '../lib/metricas.ts';
import { competencia } from '../lib/orcamento.ts';

const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const fetchOriginal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchOriginal;
  delete process.env.RESEND_API_KEY;
});

function banco(docs = {}) {
  const db = new FakeFirestore();
  for (const [p, d] of Object.entries(docs)) db.docs.set(p, d);
  usarBanco(db);
  return db;
}

/** fetch falso da Resend: guarda as chamadas e responde com `status`. */
function resendFalso(status = 200) {
  const chamadas = [];
  globalThis.fetch = async (url, init) => {
    chamadas.push({ url, headers: init.headers, corpo: JSON.parse(init.body) });
    return new Response(JSON.stringify(status === 200 ? { id: `re_${chamadas.length}` } : { name: 'erro', message: 'falhou' }), { status });
  };
  return chamadas;
}

// ---------- autonomia ----------

test('autonomia: sem documento vale "conferir", sem nada automático', () => {
  const c = normalizarAutonomia(undefined);
  assert.equal(c.preset, 'conferir');
  assert.equal(c.aprovacaoAuto.post.ligada, false);
  assert.equal(c.aprovacaoAuto.video.ligada, false);
  assert.equal(c.respostas.modo, 'sugerir');
  assert.equal(c.respostas.sublimiteMes, null);
  assert.deepEqual(validarAutonomia(c, 59.8), []);
});

test('autonomia: aplicar "Equilibrado" preenche o preset; mudar a nota vira personalizado', () => {
  const eq = aplicarPreset('equilibrado');
  assert.equal(presetDe(eq), 'equilibrado');
  assert.equal(eq.aprovacaoAuto.post.ligada, true);
  assert.equal(eq.aprovacaoAuto.post.notaMinima, 8.5);
  assert.equal(eq.duasVersoes.modo, 'ia');
  const mexida = { ...eq, aprovacaoAuto: { ...eq.aprovacaoAuto, post: { ...eq.aprovacaoAuto.post, notaMinima: 9 } } };
  assert.equal(presetDe(mexida), 'personalizado');
  const piloto = aplicarPreset('piloto', { ...mexida, respostas: { ...mexida.respostas, limiteDia: 12 } });
  assert.equal(presetDe(piloto), 'piloto');
  assert.equal(piloto.respostas.limiteDia, 12, 'trocar de preset não mexe nos limites');
});

test('autonomia: validação (nota de 7 a 10, sublimite até o teto ou vazio, horários)', () => {
  const base = aplicarPreset('equilibrado');
  assert.match(validarAutonomia({ ...base, aprovacaoAuto: { ...base.aprovacaoAuto, post: { ...base.aprovacaoAuto.post, notaMinima: 6.9 } } }, 59.8).join(), /Nota mínima/);
  assert.match(validarAutonomia({ ...base, respostas: { ...base.respostas, sublimiteMes: 70 } }, 59.8).join(), /Sublimite/);
  assert.deepEqual(validarAutonomia({ ...base, respostas: { ...base.respostas, sublimiteMes: 5 } }, 59.8), []);
  assert.match(validarAutonomia({ ...base, respostas: { ...base.respostas, silencio: { ligado: true, de: '25:00', ate: '08:00' } } }, 59.8).join(), /HH:MM/);
  assert.match(validarAutonomia({ ...base, respostas: { ...base.respostas, categoriasAuto: ['preco'] } }, 59.8).join(), /ao mesmo tempo/);
  assert.equal(AUTONOMIA_PADRAO.versao, 0);
});

// ---------- planejamento do e-mail ----------

const CFG = { ...NOTIFICACOES_PADRAO, email: 'dono@exemplo.com' };
const n = (id, tipo, criadaEm) => ({ id, tipo, titulo: id, texto: '', link: null, lida: false, criadaEm, email: { estado: 'pendente', envioId: null } });
// 15:00 de São Paulo = 18:00 UTC
const AS_15H = new Date('2026-12-14T18:00:00Z');

test('e-mail: 6 itens prontos em 1 h viram 1 e-mail, no fim da janela de 2 h', () => {
  const ps = Array.from({ length: 6 }, (_, k) => n(`e${k}`, 'esperando', new Date(Date.parse('2026-12-14T16:00:00Z') + k * 10 * 60_000).toISOString()));
  assert.deepEqual(planejarEnvio(ps, CFG, 0, new Date('2026-12-14T17:30:00Z')).envios, [], 'janela ainda aberta');
  const { envios } = planejarEnvio(ps, CFG, 0, AS_15H);
  assert.equal(envios.length, 1);
  assert.equal(envios[0].ids.length, 6);
  assert.equal(envios[0].chave, 'esperando_e0');
});

test('e-mail: o 5º grupo do dia não vai; silêncio entre 22h e 7h; imediatos saem já', () => {
  const ps = [n('e1', 'esperando', '2026-12-14T12:00:00Z')];
  assert.deepEqual(planejarEnvio(ps, CFG, 4, AS_15H), { envios: [], descartar: ['e1'] });
  const meiaNoite = new Date('2026-12-15T03:00:00Z'); // 00:00 em SP
  assert.ok(emSilencio(meiaNoite));
  assert.deepEqual(planejarEnvio([n('e2', 'esperando', '2026-12-14T23:00:00Z')], CFG, 0, meiaNoite).envios, []);
  const imediato = planejarEnvio([n('orcamento_2026-12_80', 'orcamento', '2026-12-15T02:59:00Z')], CFG, 0, meiaNoite);
  assert.deepEqual(imediato.envios, [{ chave: 'n_orcamento_2026-12_80', tipo: 'orcamento', ids: ['orcamento_2026-12_80'] }]);
});

test('e-mail: evento desligado, sem destinatário, mais de 24 h ou tipo sem e-mail não vão', () => {
  const ps = [n('a', 'erro', '2026-12-14T17:00:00Z'), n('b', 'erro', '2026-12-13T17:00:00Z'), n('c', 'sistema', '2026-12-14T17:00:00Z')];
  assert.deepEqual(planejarEnvio(ps, CFG, 0, AS_15H).descartar.sort(), ['b', 'c']);
  assert.deepEqual(planejarEnvio(ps, { ...CFG, eventos: { ...CFG.eventos, erro: false } }, 0, AS_15H).descartar.sort(), ['a', 'b', 'c']);
  assert.equal(planejarEnvio(ps, { ...CFG, email: '' }, 0, AS_15H).envios.length, 0);
});

test('semana ISO do resumo', () => {
  assert.equal(semanaIso(new Date('2026-12-14T12:00:00Z')), '2026-W51');
  assert.equal(semanaIso(new Date('2027-01-01T12:00:00Z')), '2026-W53');
});

// ---------- notificar e a tarefa email ----------

test('notificar: a mesma chave não duplica', async () => {
  const db = banco();
  assert.equal(await notificar(db, { tipo: 'orcamento', titulo: 'Gasto passou de 80%', chave: 'orcamento_2026-12_80' }), true);
  assert.equal(await notificar(db, { tipo: 'orcamento', titulo: 'Gasto passou de 80%', chave: 'orcamento_2026-12_80' }), false);
  assert.equal(db.lista('notificacoes').length, 1);
  assert.equal(db.ler('notificacoes/orcamento_2026-12_80').email.estado, 'pendente');
  await notificar(db, { tipo: 'auto', titulo: 'x', chave: 'auto_1' });
  assert.equal(db.ler('notificacoes/auto_1').email.estado, 'nao');
});

test('tarefa email: sem RESEND_API_KEY nada quebra e avisa uma vez por dia', async () => {
  const db = banco();
  const chamadas = resendFalso();
  assert.equal(await email(), 'sem RESEND_API_KEY');
  assert.equal(await email(), 'sem RESEND_API_KEY');
  const avisos = db.lista('notificacoes').filter((x) => x.id.startsWith('sistema_resend_'));
  assert.equal(avisos.length, 1);
  assert.equal(chamadas.length, 0);
});

test('tarefa email: alerta de 80% vira 1 e-mail com User-Agent e Idempotency-Key; não reenvia', async () => {
  process.env.RESEND_API_KEY = 're_teste';
  const db = banco({ 'config/notificacoes': { email: 'dono@exemplo.com' } });
  const chamadas = resendFalso();
  await notificar(db, { tipo: 'orcamento', titulo: 'Gasto passou de 80%', chave: 'orcamento_2026-12_80' });
  await email();
  await email();
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].headers['user-agent'], 'postai-processador/1.0');
  assert.equal(chamadas[0].headers['idempotency-key'], 'n_orcamento_2026-12_80');
  assert.deepEqual(chamadas[0].corpo.to, ['dono@exemplo.com']);
  assert.deepEqual(db.ler('notificacoes/orcamento_2026-12_80').email, { estado: 'enviado', envioId: 're_1' });
  assert.equal(db.ler('emails/n_orcamento_2026-12_80').estado, 'enviado');
});

test('tarefa email: caiu entre o envio e a gravação → reenvia com a mesma Idempotency-Key', async () => {
  process.env.RESEND_API_KEY = 're_teste';
  const db = banco({ 'config/notificacoes': { email: 'dono@exemplo.com' }, 'emails/n_erro_1': { estado: 'enviando', tentativas: 1 } });
  await notificar(db, { tipo: 'erro', titulo: 'Item 1 não publicou', chave: 'erro_1' });
  const chamadas = resendFalso(409); // a Resend já tem essa chave
  await email();
  assert.equal(chamadas[0].headers['idempotency-key'], 'n_erro_1');
  assert.equal(db.ler('notificacoes/erro_1').email.estado, 'enviado');
  assert.equal(db.ler('emails/n_erro_1').tentativas, 2);
});

test('tarefa email: 429 tenta de novo até 3 vezes; 403 falha na hora e avisa no sino', async () => {
  process.env.RESEND_API_KEY = 're_teste';
  const db = banco({ 'config/notificacoes': { email: 'dono@exemplo.com' } });
  await notificar(db, { tipo: 'erro', titulo: 'A', chave: 'a' });
  const chamadas = resendFalso(429);
  await email();
  assert.equal(db.ler('notificacoes/a').email.estado, 'pendente');
  await email();
  await email();
  assert.equal(chamadas.length, 3);
  assert.equal(db.ler('notificacoes/a').email.estado, 'falhou');
  await notificar(db, { tipo: 'erro', titulo: 'B', chave: 'b' });
  resendFalso(403);
  await email();
  assert.equal(db.ler('notificacoes/b').email.estado, 'falhou');
  assert.ok(db.lista('notificacoes').some((x) => x.id === 'sistema_email_falhou_n_b'));
});

test('registrarCusto: alerta de 80% vira notificação uma vez só no mês; custoTotal soma no item', async () => {
  const PRECO = { modelo: 'm', etapa: 'roteiro', entradaPorMilhao: 0, saidaPorMilhao: 1_000_000, porUnidade: 0, validoDe: '2026-01-01', validoAte: null };
  const mes = `custosMes/${competencia(new Date())}`;
  const db = banco({ 'catalogoModelos/p': PRECO, 'catalogoModelos/q': { ...PRECO, etapa: 'imagem' }, 'config/orcamento': { teto: 10, alertas: [50, 80] }, [mes]: { real: 7.5, reservado: 0, alertasEnviados: [50] }, 'itens/7': { reservaRestante: 0 } });
  await registrarCusto('7', 'roteiro', 'm', { tokensSaida: 0.6 });
  await registrarCusto('7', 'roteiro', 'm', { tokensSaida: 0.1 });
  await registrarCusto('7', 'imagem', 'm', { tokensSaida: 0.1 });
  const alertas = db.lista('notificacoes').filter((x) => x.tipo === 'orcamento');
  assert.deepEqual(alertas.map((x) => x.id), [`orcamento_${competencia(new Date())}_80`]);
  const item = db.ler('itens/7');
  perto(item.custoTotal, 0.8);
  perto(item.custoPorEtapa.roteiro, 0.7);
  perto(item.custoPorEtapa.imagem, 0.1);
});

test('backup: apaga notificações lidas e travas de e-mail com mais de 30 dias', async () => {
  const velho = '2026-10-01T00:00:00.000Z';
  const db = banco({
    'notificacoes/a': { lida: true, criadaEm: velho },
    'notificacoes/b': { lida: false, criadaEm: velho },
    'notificacoes/c': { lida: true, criadaEm: new Date().toISOString() },
    'emails/x': { em: velho },
  });
  assert.equal(await limparAntigas(), 2);
  assert.deepEqual(db.lista('notificacoes').map((x) => x.id).sort(), ['b', 'c']);
});

// ---------- Resend e modelos ----------

test('enviarResend: 409 conta como enviado; 429 temporário; 403 definitivo', async () => {
  const f = (status) => async () => new Response('{}', { status });
  const o = { chaveApi: 'k', de: 'a@b.c', para: 'd@e.f', assunto: 's', html: '<p>', texto: 't', chave: 'k1' };
  assert.deepEqual(await enviarResend(o, f(409)), { ok: true, id: null });
  assert.equal((await enviarResend(o, f(429))).temporario, true);
  assert.equal((await enviarResend(o, f(403))).temporario, false);
  assert.equal((await enviarResend(o, async () => { throw new Error('rede'); })).temporario, true);
});

test('modelos: e-mail agrupado e resumo sem dividir por zero', () => {
  const e = montarEmail([n('1', 'esperando', 'x'), { ...n('2', 'esperando', 'x'), titulo: '#2 <b>esperando</b>' }], 'https://painel');
  assert.ok(e.html.includes('postAI') && !/kina\s*(<[^>]*>)*midia/i.test(e.html), 'marca nova no e-mail');
  assert.equal(e.assunto, '2 itens esperando você');
  assert.ok(e.html.includes('#2 &lt;b&gt;esperando&lt;/b&gt;'), 'escapa o HTML');
  const r = montarResumo({ semana: '2026-W51', publicados: 0, alcance: 0, salvamentos: 0, custo: 1.2, agendados: 3, acoesAuto: 0, experimentos: [] }, 'https://painel');
  assert.match(r.texto, /Custo por mil alcançados: —/);
  assert.match(r.texto, /Custo de IA da semana: R\$ 1,20/);
});

// ---------- custo por resultado ----------

test('custo por resultado: soma ÷ soma, sem alcance mostra null', () => {
  const p = (custo, reach, saved, formato = 'imagem') => ({ id: String(custo), formato, legenda: '', publicadoEm: '', metricas: { reach, saved }, custo });
  assert.equal(custoPorResultado([p(1, 0, 0)]).porMil, null);
  assert.equal(custoPorResultado([p(1, 0, 0)]).porSalvamento, null);
  const r = custoPorResultado([p(1, 1000, 10), p(3, 1000, 0)]);
  perto(r.porMil, 2); // (1+3) ÷ 2000 × 1000, não a média de 1 e 3 por mil
  perto(r.porSalvamento, 0.4);
  const g = custoPorGrupo([p(1, 1000, 10, 'imagem'), p(3, 500, 0, 'carrossel'), p(2, 0, 0, 'reel_omni')], (x) => x.formato);
  assert.deepEqual(g.map((x) => x.grupo), ['imagem', 'carrossel', 'reel_omni']);
  const s = somarCustos([{ item: 'a', etapa: 'roteiro', custo: 0.1 }, { item: 'a', etapa: 'roteiro', custo: 0.2 }, { item: 'a', etapa: 'imagem', custo: 0.3 }]);
  perto(s.get('a').total, 0.6);
  perto(s.get('a').porEtapa.roteiro, 0.3);
});
