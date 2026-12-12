import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_IMAGEM, montarAgendamento, novaChave, validarEnvio } from '../lib/agendador.ts';

const U = '123e4567-e89b-12d3-a456-426614174000';
const jpg = (n = 1000) => ({ mime: 'image/jpeg', tamanho: n });

test('validarEnvio: quantidade, tipo e tamanho por formato', () => {
  assert.equal(validarEnvio('imagem', [jpg()]), null);
  assert.match(validarEnvio('imagem', [jpg(), jpg()]), /1 arquivo/);
  assert.match(validarEnvio('carrossel', [jpg()]), /de 2 a 10/);
  assert.equal(validarEnvio('carrossel', Array(10).fill(jpg())), null);
  assert.match(validarEnvio('carrossel', Array(11).fill(jpg())), /de 2 a 10/);
  assert.match(validarEnvio('imagem', [{ mime: 'image/png', tamanho: 10 }]), /JPEG/);
  assert.match(validarEnvio('imagem', [jpg(MAX_IMAGEM + 1)]), /8 MB/);
  assert.equal(validarEnvio('reel_hibrido', [{ mime: 'video/mp4', tamanho: 50e6 }]), null);
  assert.match(validarEnvio('reel_hibrido', [{ mime: 'video/mp4', tamanho: 101 * 1024 * 1024 }]), /100 MB/);
  assert.match(validarEnvio('reel_hibrido', [jpg()]), /MP4/);
  assert.match(validarEnvio('reel_omni', [jpg()]), /Formato/);
});

test('montarAgendamento: arquivos com tipo certo, data no futuro, chaves só do envio', () => {
  const agora = new Date('2026-12-10T12:00:00Z');
  const ok = montarAgendamento({ formato: 'carrossel', chaves: [novaChave('image/jpeg', U), novaChave('image/jpeg', U)], legenda: ' Oi ', agendadoPara: '2026-12-11T09:00:00-03:00' }, agora);
  assert.equal(ok.ok, true);
  assert.equal(ok.legenda, 'Oi');
  assert.equal(ok.agendadoPara, '2026-12-11T12:00:00.000Z');
  assert.deepEqual(ok.arquivos[0], { chave: `envios/${U}.jpg`, mime: 'image/jpeg', tipo: 'imagem' });

  const reel = montarAgendamento({ formato: 'reel_hibrido', chaves: [novaChave('video/quicktime', U)], legenda: 'x', agendadoPara: '' }, agora);
  assert.deepEqual(reel.arquivos, [{ chave: `envios/${U}.mov`, mime: 'video/quicktime', tipo: 'video' }]);
  assert.equal(reel.agendadoPara, agora.toISOString(), 'sem data = agora');

  const base = { formato: 'imagem', chaves: [novaChave('image/jpeg', U)], legenda: 'x', agendadoPara: '' };
  assert.match(montarAgendamento({ ...base, chaves: ['marca/logo'] }, agora).erro, /Arquivos/);
  assert.match(montarAgendamento({ ...base, chaves: ['envios/../marca/logo.jpg'] }, agora).erro, /Arquivos/);
  assert.match(montarAgendamento({ ...base, legenda: '  ' }, agora).erro, /legenda/);
  assert.match(montarAgendamento({ ...base, legenda: 'a'.repeat(2201) }, agora).erro, /2200/);
  assert.match(montarAgendamento({ ...base, agendadoPara: '2026-12-10T11:00:00Z' }, agora).erro, /passaram/);
  assert.match(montarAgendamento({ ...base, agendadoPara: 'amanhã' }, agora).erro, /inválidas/);
});

test('montarAgendamento: destinos e título do YouTube', () => {
  const agora = new Date('2026-12-10T12:00:00Z');
  const reel = { formato: 'reel_hibrido', chaves: [novaChave('video/mp4', U)], legenda: 'x', agendadoPara: '' };
  assert.deepEqual(montarAgendamento(reel, agora).destinos, ['instagram'], 'sem destinos = só Instagram');
  const yt = montarAgendamento({ ...reel, destinos: ['youtube'], tituloYoutube: ' Meu Short ' }, agora);
  assert.deepEqual([yt.destinos, yt.tituloYoutube], [['youtube'], 'Meu Short']);
  assert.equal(montarAgendamento({ ...reel, destinos: ['instagram'], tituloYoutube: 'ignorado' }, agora).tituloYoutube, '');
  assert.match(montarAgendamento({ ...reel, destinos: ['youtube'], tituloYoutube: 'a'.repeat(101) }, agora).erro, /100/);
  assert.match(montarAgendamento({ ...reel, destinos: [] }, agora).erro, /destino/);
  const foto = { formato: 'imagem', chaves: [novaChave('image/jpeg', U)], legenda: 'x', agendadoPara: '' };
  assert.match(montarAgendamento({ ...foto, destinos: ['youtube'] }, agora).erro, /só recebe vídeo/);
});
