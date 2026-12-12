import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_VERIFICACOES_THUMB, acaoThumbnail, capaAguardando, capaDoReel, contextoDaCapa, textoDaCapa } from '../lib/capa.ts';
import { montarAgendamento, novaChave } from '../lib/agendador.ts';
import { proximaEtapa } from '../lib/pipeline.ts';
import { definirThumbnail, processamento } from '../lib/youtube.ts';
import { argsCapa } from '../processador/ffmpeg.ts';
import { paramsDoItem } from '../processador/instagram.ts';
import { promptCapa } from '../processador/prompts.ts';

const video = { chave: 'videos/1/reel.mp4', mime: 'video/mp4', tipo: 'video' };
const imagem = { chave: 'imagens/1/capa-reel.jpg', mime: 'image/jpeg', tipo: 'imagem' };

test('capaDoReel: a única imagem de um Reel; post não tem capa da IA', () => {
  assert.deepEqual(capaDoReel({ formato: 'reel_hibrido', arquivos: [video, { chave: 'a.wav', mime: 'audio/wav', tipo: 'audio' }, imagem] }), imagem);
  assert.equal(capaDoReel({ formato: 'reel_omni', arquivos: [video] }), null);
  assert.equal(capaDoReel({ formato: 'imagem', arquivos: [imagem] }), null);
});

test('textoDaCapa: escolhido > título do YouTube > primeira linha da legenda, sem hashtags, até 80', () => {
  assert.equal(textoDaCapa({ tituloCapa: ' Meu texto ', tituloYoutube: 'YT', legenda: 'L' }), 'Meu texto');
  assert.equal(textoDaCapa({ tituloCapa: '', tituloYoutube: 'Título YT', legenda: 'L' }), 'Título YT');
  assert.equal(textoDaCapa({ legenda: '\n#so #tags\nCafé coado   em 3 passos #cafe\nresto' }), 'Café coado em 3 passos');
  assert.equal(textoDaCapa({ legenda: '' }), '');
  assert.equal(textoDaCapa({ tituloCapa: 'x'.repeat(200), legenda: '' }).length, 80);
});

test('contextoDaCapa: tema, título, narração e legenda', () => {
  const c = contextoDaCapa({ tema: 'PDV', tituloYoutube: 'Feche o caixa', roteiro: 'Narração aqui', legenda: 'Legenda aqui' });
  assert.match(c, /Tema: PDV/);
  assert.match(c, /Título: Feche o caixa/);
  assert.match(c, /Narração: Narração aqui/);
  assert.match(c, /Legenda: Legenda aqui/);
  assert.ok(!contextoDaCapa({ tema: '', roteiro: '', legenda: 'só legenda' }).includes('Tema'));
});

test('capaAguardando: só pendente/gerando seguram o Instagram', () => {
  assert.equal(capaAguardando({ capaEstado: 'pendente' }), true);
  assert.equal(capaAguardando({ capaEstado: 'gerando' }), true);
  for (const e of ['pronta', 'erro', null, undefined]) assert.equal(capaAguardando({ capaEstado: e }), false, String(e));
});

test('acaoThumbnail: define após processar, desiste em falha/sumiço/limite', () => {
  assert.equal(acaoThumbnail('succeeded', 0), 'definir');
  assert.equal(acaoThumbnail('processing', 0), 'aguardar');
  assert.equal(acaoThumbnail('processing', MAX_VERIFICACOES_THUMB - 1), 'desistir');
  assert.equal(acaoThumbnail('failed', 0), 'desistir');
  assert.equal(acaoThumbnail('terminated', 0), 'desistir');
  assert.equal(acaoThumbnail(null, 0), 'desistir');
});

test('proximaEtapa: capa em todo Reel depois do render, menos na renarração', () => {
  assert.equal(proximaEtapa('reel_hibrido', 'render'), 'capa');
  assert.equal(proximaEtapa('reel_hibrido', 'render', true), 'pronto');
  assert.equal(proximaEtapa('reel_omni', 'capa'), 'pronto');
  assert.equal(proximaEtapa('imagem', 'rubrica'), 'imagem');
});

test('paramsDoItem: Reel com capa manda cover_url; sem capa, não', () => {
  assert.equal(paramsDoItem({ formato: 'reel_hibrido', legenda: 'L' }, ['v.mp4'], 'https://w/capa.jpg').pai.cover_url, 'https://w/capa.jpg');
  assert.equal('cover_url' in paramsDoItem({ formato: 'reel_hibrido', legenda: 'L' }, ['v.mp4']).pai, false);
});

test('argsCapa: 1080x1920, título por arquivo dentro do miolo 3:4; sem título, sem drawtext', () => {
  const a = argsCapa('/tmp/t.txt', { fundo: '0x112233', texto: '0xFFFFFF' });
  const vf = a[a.indexOf('-vf') + 1];
  assert.match(vf, /crop=1080:1920/);
  assert.match(vf, /textfile=\/tmp\/t\.txt:expansion=none/);
  assert.match(vf, /boxcolor=0x112233@0\.88/);
  assert.match(vf, /y=1440-th/);
  assert.ok(!argsCapa(null, { fundo: '0x0', texto: '0x0' }).join(' ').includes('drawtext'));
});

test('promptCapa: contexto, quadros, sem texto; logo só quando há', () => {
  const m = { paleta: '', sobreNegocio: 'Sistema de PDV', corPrincipal: '#112233', corTexto: '#FFFFFF', corDestaque: '#FF0000' };
  const p = promptCapa('Título: X', m, 3, false);
  assert.match(p, /9:16/);
  assert.match(p, /Título: X/);
  assert.match(p, /The 3 attached images are frames/);
  assert.match(p, /No text/);
  assert.ok(!/logo/.test(p));
  assert.match(promptCapa('c', m, 3, true), /after the logo/);
});

test('montarAgendamento: capa só no Reel, texto até 80', () => {
  const agora = new Date('2026-12-10T12:00:00Z');
  const U = '00000000-0000-4000-8000-000000000000';
  const reel = { formato: 'reel_hibrido', chaves: [novaChave('video/mp4', U)], legenda: 'x', agendadoPara: '', capaIa: true, tituloCapa: ' Oi ' };
  const r = montarAgendamento(reel, agora);
  assert.equal(r.capaIa, true);
  assert.equal(r.tituloCapa, 'Oi');
  assert.match(montarAgendamento({ ...reel, tituloCapa: 'x'.repeat(81) }, agora).erro, /80/);
  const foto = montarAgendamento({ formato: 'imagem', chaves: [novaChave('image/jpeg', U)], legenda: 'x', agendadoPara: '', capaIa: true, tituloCapa: 'y' }, agora);
  assert.equal(foto.capaIa, false);
  assert.equal(foto.tituloCapa, '');
});

test('processamento e definirThumbnail: status, vídeo sumido, 403 explicado, token fora do erro', async () => {
  const original = globalThis.fetch;
  const pedidos = [];
  const respostas = [
    new Response(JSON.stringify({ items: [{ processingDetails: { processingStatus: 'succeeded' } }] }), { status: 200 }),
    new Response(JSON.stringify({ items: [] }), { status: 200 }),
    new Response('{}', { status: 200 }),
    new Response(JSON.stringify({ error: { message: 'forbidden' } }), { status: 403 }),
  ];
  globalThis.fetch = async (url, init) => {
    pedidos.push({ url: String(url), method: init?.method ?? 'GET', headers: init?.headers ?? {} });
    return respostas.shift();
  };
  try {
    assert.deepEqual(await processamento('tok', 'v1'), { ok: true, status: 'succeeded' });
    assert.match(pedidos[0].url, /videos\?part=processingDetails&id=v1/);
    assert.deepEqual(await processamento('tok', 'v1'), { ok: true, status: null });
    assert.deepEqual(await definirThumbnail('tok', 'v1', new Uint8Array([1, 2])), { ok: true });
    assert.match(pedidos[2].url, /upload\/youtube\/v3\/thumbnails\/set\?videoId=v1/);
    assert.equal(pedidos[2].method, 'POST');
    assert.equal(pedidos[2].headers['content-type'], 'image/jpeg');
    const e = await definirThumbnail('tok', 'v1', new Uint8Array([1]));
    assert.equal(e.ok, false);
    assert.match(e.erro, /HTTP 403.*verificado por telefone/);
    assert.ok(!e.erro.includes('tok'));
  } finally {
    globalThis.fetch = original;
  }
});
