import assert from 'node:assert/strict';
import { test } from 'node:test';
import { garantirAssinatura } from '../lib/roteiro.ts';
import { validarMolde } from '../lib/perfil.ts';
import { proximoSelo } from '../lib/capa.ts';
import { corpoOmni } from '../processador/gemini.ts';
import { argsCapa, argsReel, SELO_S } from '../processador/ffmpeg.ts';
import { BATIDAS, promptOmni, promptReferencia, promptRoteiro, promptRubrica } from '../processador/prompts.ts';

const MARCA = { paleta: 'luz natural', sobreNegocio: 'Padaria', corPrincipal: '#112233', corTexto: '#FFFFFF', corDestaque: '#FF8800' };
const KIT = { tom: '', cta: '', clichesProibidos: '', ...MARCA };
const REEL = { formato: 'reel_hibrido', tema: 'pão', comentarioRefazer: '', roteiro: 'R', legenda: 'L', duracaoAlvo: 20 };

test('garantirAssinatura: acrescenta se faltar, mantém se já termina com ela (sem ligar para caixa e pontuação)', () => {
  assert.equal(garantirAssinatura('Três dicas. Fim', 'Salva esse vídeo!'), 'Três dicas. Fim. Salva esse vídeo!');
  assert.equal(garantirAssinatura('Três dicas! ', 'Salva esse vídeo!'), 'Três dicas! Salva esse vídeo!');
  assert.equal(garantirAssinatura('Dica. SALVA esse vídeo', 'Salva esse vídeo!'), 'Dica. SALVA esse vídeo');
  assert.equal(garantirAssinatura('Dica.', ''), 'Dica.');
  assert.equal(garantirAssinatura('Dica.', undefined), 'Dica.');
});

test('validarMolde: apara e recusa texto longo', () => {
  assert.deepEqual(validarMolde({ estiloVideo: ' cozinha ', assinatura: ' Salva  aí. ' }), { ok: true, molde: { estiloVideo: 'cozinha', assinatura: 'Salva aí.' } });
  assert.equal(validarMolde({ estiloVideo: 'x'.repeat(501), assinatura: '' }).ok, false);
  assert.equal(validarMolde({ estiloVideo: '', assinatura: 'x'.repeat(121) }).ok, false);
});

test('proximoSelo: sem série, sem selo; numera a partir do último', () => {
  assert.equal(proximoSelo('', 3), null);
  assert.equal(proximoSelo(undefined, undefined), null);
  assert.deepEqual(proximoSelo(' Dica rápida ', undefined), { selo: 'Dica rápida #1', ep: 1 });
  assert.deepEqual(proximoSelo('Dica rápida', 11), { selo: 'Dica rápida #12', ep: 12 });
});

test('corpoOmni: sem referência o input é o texto; com referências, imagens antes do texto (até 6)', () => {
  assert.equal(corpoOmni('P', 6).input, 'P');
  const ref = { bytes: Buffer.from('img'), mime: 'image/png' };
  const c = corpoOmni('P', 6, [ref, ref]);
  assert.deepEqual(c.input.map((p) => p.type), ['image', 'image', 'text']);
  assert.deepEqual(c.input[0], { type: 'image', data: Buffer.from('img').toString('base64'), mime_type: 'image/png' });
  assert.equal(c.input.at(-1).text, 'P');
  assert.equal(c.response_format.duration, '6s');
  assert.equal(corpoOmni('P', 6, Array(8).fill(ref)).input.length, 7);
});

test('promptOmni: com referências e molde, pede o mesmo personagem; sem eles, igual a antes', () => {
  const p = promptOmni('A baker kneads dough.', { ...MARCA, estiloVideo: 'mulher de avental verde' }, 2);
  assert.match(p, /2 attached images show/);
  assert.match(p, /on screen in every shot/);
  assert.match(p, /mulher de avental verde/);
  assert.ok(p.endsWith('A baker kneads dough.'));
  const sem = promptOmni('X', MARCA);
  assert.doesNotMatch(sem, /attached|Fixed look/);
});

test('roteiro do Reel: batidas fixas, assinatura e promptVideo só de ação com molde', () => {
  const p = promptRoteiro(REEL, { ...KIT, assinatura: 'Salva esse vídeo.', estiloVideo: 'cozinha clara' }, []);
  assert.ok(p.includes(BATIDAS));
  assert.match(p, /termina exatamente com: "Salva esse vídeo\."/);
  assert.match(p, /NÃO descreva a aparência/);
  assert.match(p, /personagem fixo da marca em cena em todas as tomadas/);
  const sem = promptRoteiro(REEL, KIT, []);
  assert.ok(sem.includes(BATIDAS));
  assert.doesNotMatch(sem, /termina exatamente|NÃO descreva/);
  assert.match(sem, /personagem descrito sempre igual/);
});

test('rubrica cobra as batidas só no Reel', () => {
  assert.match(promptRubrica(REEL, { ...KIT, assinatura: 'Salva.' }), /seguir as batidas.*terminar com "Salva\."/);
  assert.doesNotMatch(promptRubrica({ ...REEL, formato: 'imagem' }, KIT), /batidas/);
});

test('promptReferencia: personagem sozinho; cena com o personagem anexado; nunca pessoa real', () => {
  const m = { ...MARCA, estiloVideo: 'avental verde' };
  const a = promptReferencia(m, 'personagem');
  const b = promptReferencia(m, 'cena');
  assert.match(a, /waist up/);
  assert.match(b, /attached image is the recurring character/);
  for (const p of [a, b]) assert.ok(p.includes('avental verde') && /not a real or famous/.test(p) && /No text/.test(p));
});

const BASE = { omni: '/t/omni.mp4', narracao: '/t/n.wav', ass: '/t/l.ass', duracao: 20.3, ambiente: false, saida: '/t/reel.mp4', atempo: 1, hibrido: false, cenas: [] };

test('argsReel com selo: texto por arquivo, cores da marca, só nos primeiros segundos', () => {
  const j = argsReel({ ...BASE, selo: { arquivo: '/t/selo.txt', fundo: '0x112233', texto: '0xFFFFFF' } }).join(' ');
  for (const t of ['textfile=/t/selo.txt', 'boxcolor=0x112233', 'fontcolor=0xFFFFFF', `enable='between(t,0,${SELO_S})'`, 'x=48:y=260']) assert.ok(j.includes(t), t);
  assert.ok(!argsReel(BASE).join(' ').includes('drawtext'));
});

test('argsCapa com selo: título e selo, cada um por arquivo', () => {
  const j = argsCapa('/t/t.txt', { fundo: '0x112233', texto: '0xFFFFFF' }, '/t/s.txt').join(' ');
  assert.equal(j.split('drawtext').length - 1, 2);
  assert.ok(j.includes('textfile=/t/s.txt') && j.includes('y=300'));
  assert.equal(argsCapa('/t/t.txt', { fundo: '0x0', texto: '0x0' }).join(' ').split('drawtext').length - 1, 1);
});

test('rubrica com A/B: o gancho fica na versão; a frase fixa vale como fechamento; clipe sem texto em cena', () => {
  const v = [{ letra: 'A', gancho: 'G', legenda: 'L', angulo: 'x' }, { letra: 'B', gancho: 'G2', legenda: 'L2', angulo: 'y' }];
  const ab = promptRubrica(REEL, { ...KIT, assinatura: 'Segue.' }, [], v);
  assert.match(ab, /roteiro em si começa pelos 3 pontos/);
  assert.match(ab, /sozinha já vale como fechamento/);
  assert.doesNotMatch(promptRubrica(REEL, KIT), /começa pelos 3 pontos/);
  assert.match(promptRoteiro(REEL, KIT, []), /nada escrito em cena/);
  assert.match(promptRoteiro(REEL, { ...KIT, estiloVideo: 'x' }, []), /nada escrito em cena/);
});
