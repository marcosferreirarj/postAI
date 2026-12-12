// Comandos de aprovação pelo WhatsApp: "A 123" aprova, "R 123 motivo" pede refação.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerComando, numeroDoJid } from '../lib/whatsappComando.ts';

test('lerComando aceita A e R com espaços e caixa variados', () => {
  assert.deepEqual(lerComando('A 123'), { acao: 'aprovar', codigo: 123, motivo: '' });
  assert.deepEqual(lerComando('  a   7 '), { acao: 'aprovar', codigo: 7, motivo: '' });
  assert.deepEqual(lerComando('A12'), { acao: 'aprovar', codigo: 12, motivo: '' });
  assert.deepEqual(lerComando('R 12 legenda fraca'), { acao: 'refazer', codigo: 12, motivo: 'legenda fraca' });
});

test('lerComando recusa o que não é comando', () => {
  assert.equal(lerComando('R 12'), null); // refazer exige motivo
  assert.equal(lerComando('ok'), null);
  assert.equal(lerComando('A abc'), null);
  assert.equal(lerComando('A 0'), null);
  assert.equal(lerComando(''), null);
});

test('numeroDoJid só aceita conversa individual', () => {
  assert.equal(numeroDoJid('5521999998888@s.whatsapp.net'), '5521999998888');
  assert.equal(numeroDoJid('123@lid'), '');
  assert.equal(numeroDoJid('1203630@g.us'), '');
});
