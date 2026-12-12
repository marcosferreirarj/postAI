import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PERFIL_PADRAO, lerUsuarioIg, validarConfiguracoes, validarLogo, validarMarca } from '../lib/perfil.ts';
import { itemNovo } from '../lib/tipos.ts';

test('validarConfiguracoes aceita número 12–13 dígitos e limpa a máscara', () => {
  const r = validarConfiguracoes({ numeroWhatsapp: '+55 (21) 99999-8888', voz: 'Puck', tom: ' leve ', cta: 'Siga', paleta: '#000', clichesProibidos: '' });
  assert.deepEqual(r, { ok: true, perfil: { numeroWhatsapp: '5521999998888', voz: 'Puck', tom: 'leve', cta: 'Siga', paleta: '#000', clichesProibidos: '' } });
});

test('validarConfiguracoes recusa número curto, voz estranha e texto longo', () => {
  const base = { numeroWhatsapp: '5521999998888', voz: 'Kore', tom: '', cta: '', paleta: '', clichesProibidos: '' };
  assert.equal(validarConfiguracoes({ ...base, numeroWhatsapp: '21999998888' }).ok, false);
  assert.equal(validarConfiguracoes({ ...base, voz: 'Zeus' }).ok, false);
  assert.equal(validarConfiguracoes({ ...base, tom: 'x'.repeat(501) }).ok, false);
  assert.equal(validarConfiguracoes({ ...base, numeroWhatsapp: '' }).ok, true, 'número vazio = ainda não configurado');
});

test('lerUsuarioIg aceita resposta plana ou {data:[…]}', () => {
  assert.deepEqual(lerUsuarioIg({ user_id: '178', username: 'kina' }), { igUserId: '178', username: 'kina' });
  assert.deepEqual(lerUsuarioIg({ data: [{ user_id: 179, username: 'k2' }] }), { igUserId: '179', username: 'k2' });
  assert.equal(lerUsuarioIg({ error: { message: 'x' } }), null);
});

test('PERFIL_PADRAO não tem token e usa Kore', () => {
  assert.equal(PERFIL_PADRAO.tokenCifrado, '');
  assert.equal(PERFIL_PADRAO.voz, 'Kore');
  assert.deepEqual(PERFIL_PADRAO.filasPausadas, []);
});

test('itemNovo preenche os campos do pipeline', () => {
  const i = itemNovo({ codigo: 3, fila: 'post', formato: 'imagem', status: 'RASCUNHO', origem: 'agenda', instante: '2026-12-10T00:00:00.000Z' });
  assert.equal(i.codigo, 3);
  assert.deepEqual(i.arquivos, []);
  assert.equal(i.tentativas, 0);
  assert.equal(i.reescritas, 0);
  assert.equal(i.nota, null);
  assert.equal(i.igMediaId, null);
  assert.equal(i.criadoEm, i.atualizadoEm);
});

test('validarMarca põe as cores em maiúsculas e descarta lugar de logo desconhecido', () => {
  const r = validarMarca({ sobreNegocio: ' Padaria artesanal ', corPrincipal: '#ff8800', corTexto: '#FFFFFF', corDestaque: '#00aaff', logoEm: ['capa', 'reelFim', 'xx'] });
  assert.deepEqual(r, { ok: true, marca: { sobreNegocio: 'Padaria artesanal', corPrincipal: '#FF8800', corTexto: '#FFFFFF', corDestaque: '#00AAFF', logoEm: ['capa', 'reelFim'] } });
});

test('validarMarca recusa cor inválida e texto longo', () => {
  const base = { sobreNegocio: '', corPrincipal: '#111111', corTexto: '#FFFFFF', corDestaque: '#FFFF00', logoEm: [] };
  assert.equal(validarMarca({ ...base, corPrincipal: '#12345' }).ok, false);
  assert.equal(validarMarca({ ...base, corTexto: 'azul' }).ok, false);
  assert.equal(validarMarca({ ...base, sobreNegocio: 'x'.repeat(2001) }).ok, false);
  assert.equal(validarMarca({ ...base, sobreNegocio: 'x'.repeat(2000) }).ok, true);
});

test('validarLogo aceita PNG/JPEG/WebP até 1 MB', () => {
  assert.equal(validarLogo('image/webp', 1000), null);
  assert.equal(validarLogo('image/png', 1_048_576), null);
  assert.equal(typeof validarLogo('image/png', 1_048_577), 'string');
  assert.equal(typeof validarLogo('image/gif', 10), 'string');
});

test('PERFIL_PADRAO da marca: cores de hoje, sem logo, logo em todos os lugares', () => {
  assert.equal(PERFIL_PADRAO.logoMime, '');
  assert.deepEqual([PERFIL_PADRAO.corPrincipal, PERFIL_PADRAO.corTexto, PERFIL_PADRAO.corDestaque], ['#111111', '#FFFFFF', '#FFFF00']);
  assert.deepEqual(PERFIL_PADRAO.logoEm, ['capa', 'laminas', 'reelTodo', 'reelFim', 'iaCapa']);
});
