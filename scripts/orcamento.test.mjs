// Budget Guard, catálogo com vigência e transições de aprovação.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATALOGO_PADRAO, COTACAO, brl, custoDoUso, precoVigente } from '../lib/catalogo.ts';
import { decidir } from '../lib/fluxo.ts';
import { MES_VAZIO, alertasPendentes, baixar, competencia, mediaPorFormato, reservar, validarOrcamento } from '../lib/orcamento.ts';

const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('reserva respeita 95% do teto (R$ 56,81 com o teto padrão de R$ 59,80)', () => {
  const r = reservar({ real: 53.0, reservado: 3.09, alertasEnviados: [] }, 0.72);
  assert.ok(r.ok);
  perto(r.mes.reservado, 3.81);
  const recusa = reservar({ real: 53.0, reservado: 3.1, alertasEnviados: [] }, 0.72);
  assert.match(recusa.motivo, /R\$ 56,82 passaria do limite de R\$ 56,81/);
  assert.equal(recusa.ok, false);
  assert.equal(reservar(MES_VAZIO, 0).ok, false);
  assert.equal(reservar(MES_VAZIO, Number.NaN).ok, false);
  // Teto editado no painel: R$ 20 pausa em 19.
  assert.ok(reservar({ real: 18.5, reservado: 0, alertasEnviados: [] }, 0.49, 20).ok);
  assert.equal(reservar({ real: 18.6, reservado: 0, alertasEnviados: [] }, 0.49, 20).ok, false);
});

test('validarOrcamento: teto de R$ 1 a R$ 6.000 e só alertas conhecidos', () => {
  assert.deepEqual(validarOrcamento(15.555, [95, 50, 70]), { ok: true, config: { teto: 15.56, alertas: [50, 95] } });
  assert.equal(validarOrcamento(0.5, []).ok, false);
  assert.equal(validarOrcamento(6001, []).ok, false);
  assert.equal(validarOrcamento(Number.NaN, []).ok, false);
});

test('baixa nunca deixa reserva negativa e soma o real', () => {
  const m = baixar({ real: 1, reservado: 0.1, alertasEnviados: [] }, 0.49, 0.45);
  perto(m.real, 1.45);
  assert.equal(m.reservado, 0);
});

test('alertas em 50/80/95% só uma vez, conforme o painel', () => {
  assert.deepEqual(alertasPendentes({ real: 29.89, reservado: 0, alertasEnviados: [] }), []);
  assert.deepEqual(alertasPendentes({ real: 48, reservado: 0, alertasEnviados: [] }), [50, 80]);
  assert.deepEqual(alertasPendentes({ real: 56.81, reservado: 0, alertasEnviados: [50, 80] }), [95]);
  // Teto e alertas do painel: teto 20, só o de 80% ligado.
  assert.deepEqual(alertasPendentes({ real: 16, reservado: 0, alertasEnviados: [] }, { teto: 20, alertas: [80] }), [80]);
  assert.deepEqual(alertasPendentes({ real: 9, reservado: 0, alertasEnviados: [] }, { teto: 20, alertas: [80] }), []);
});

test('competência no fuso de São Paulo', () => {
  assert.equal(competencia(new Date('2027-01-01T02:59:00Z')), '2026-12');
  assert.equal(competencia(new Date('2027-01-01T03:00:00Z')), '2027-01');
});

test('preço vigente vira em 01/01/2027', () => {
  const dez = precoVigente(CATALOGO_PADRAO, 'gemini-3.8-flash', 'roteiro', '2026-12-31');
  const jan = precoVigente(CATALOGO_PADRAO, 'gemini-3.8-flash', 'roteiro', '2027-01-01');
  assert.equal(dez.saidaPorMilhao, brl(3.75));
  assert.equal(jan.saidaPorMilhao, brl(7.5));
  assert.equal(brl(7.5), 44.85);
  assert.equal(precoVigente(CATALOGO_PADRAO, 'gemini-3.8-flash', 'roteiro', '2026-11-30'), null);
  // 10 mil de entrada + 6 mil de saída em 2027 ≈ US$ 0,06 = R$ 0,36 (a estimativa do plano)
  assert.ok(Math.abs(custoDoUso(jan, { tokensEntrada: 10_000, tokensSaida: 6_000 }) - 0.06 * COTACAO) < 1e-6);
  // 6 s de Omni em 720p: 5.792 tokens/s × US$ 12/1M ≈ US$ 0,42 = R$ 2,49
  const omni = precoVigente(CATALOGO_PADRAO, 'gemini-omni-1.2-flash', 'video', '2027-02-01');
  assert.ok(Math.abs(custoDoUso(omni, { tokensSaida: 6 * 5792 }) - 0.417 * COTACAO) < 0.01);
});

test('aprovação só a partir de PENDENTE_APROVACAO', () => {
  assert.equal(decidir('PENDENTE_APROVACAO', 'aprovar'), 'APROVADO');
  assert.equal(decidir('PENDENTE_APROVACAO', 'refazer'), 'REFAZER');
  assert.equal(decidir('APROVADO', 'aprovar'), null);
  assert.equal(decidir('PUBLICADO', 'refazer'), null);
});

test('mediaPorFormato: soma as chamadas do item e ignora itens ainda gerando', () => {
  const custos = [
    { item: '1', custo: 0.1 }, { item: '1', custo: 0.02 },
    { item: '2', custo: 0.2 },
    { item: '3', custo: 0.5 },
    { item: '4', custo: 9 },
  ];
  const itens = [
    { id: '1', formato: 'imagem', status: 'PUBLICADO' },
    { id: '2', formato: 'imagem', status: 'PENDENTE_APROVACAO' },
    { id: '3', formato: 'reel_hibrido', status: 'APROVADO' },
    { id: '4', formato: 'reel_hibrido', status: 'GERANDO' },
  ];
  const m = mediaPorFormato(custos, itens);
  assert.equal(m.imagem.itens, 2);
  assert.ok(Math.abs(m.imagem.media - 0.16) < 1e-9);
  assert.deepEqual(m.reel_hibrido, { media: 0.5, itens: 1 });
  assert.equal(m.carrossel, undefined);
});
