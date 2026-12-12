import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extrairImagem, extrairVideoOmni, textoDaResposta, usoDoGemini, usoDoOmni } from '../processador/gemini.ts';
import { filtroLogo, hexFfmpeg, quebrarLinhas } from '../processador/ffmpeg.ts';
import { promptImagem, promptMelhorarLegenda, promptOmni, promptRoteiro, promptRubrica, schemaRoteiro } from '../processador/prompts.ts';

test('usoDoGemini soma pensamento na saída', () => {
  assert.deepEqual(usoDoGemini({ usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 40, thoughtsTokenCount: 10 } }), { tokensEntrada: 100, tokensSaida: 50 });
  assert.deepEqual(usoDoGemini({}), { tokensEntrada: 0, tokensSaida: 0 });
});

test('textoDaResposta junta as partes de texto e ignora pensamento', () => {
  const j = { candidates: [{ content: { parts: [{ text: 'pensando', thought: true }, { text: '{"a":' }, { text: '1}' }] } }] };
  assert.equal(textoDaResposta(j), '{"a":1}');
  assert.equal(textoDaResposta({ candidates: [] }), '');
});

test('extrairImagem pula a parte thought e lê inlineData', () => {
  const j = { candidates: [{ content: { parts: [
    { thought: true, inlineData: { mimeType: 'image/png', data: Buffer.from('rascunho').toString('base64') } },
    { inlineData: { mimeType: 'image/jpeg', data: Buffer.from('final').toString('base64') } },
  ] } }] };
  const r = extrairImagem(j);
  assert.equal(r.mime, 'image/jpeg');
  assert.equal(r.bytes.toString(), 'final');
  assert.equal(extrairImagem({ candidates: [{ content: { parts: [{ text: 'recusei' }] } }] }), null);
});

test('Omni: vídeo do passo model_output e uso em tokens de saída', () => {
  const j = {
    status: 'completed',
    steps: [{ type: 'thinking' }, { type: 'model_output', content: [{ type: 'text', text: 'ok' }, { type: 'video', data: Buffer.from('mp4!').toString('base64') }] }],
    usage: { total_output_tokens: 1234 },
  };
  assert.equal(extrairVideoOmni(j).toString(), 'mp4!');
  assert.equal(extrairVideoOmni({ status: 'in_progress' }), null);
  assert.deepEqual(usoDoOmni(j), { tokensSaida: 1234 });
});

test('quebrarLinhas não passa do limite e não corta palavra', () => {
  const t = quebrarLinhas('Três hábitos simples que mudam sua manhã para sempre', 16);
  for (const l of t.split('\n')) assert.ok(l.length <= 16, l);
  assert.equal(t.replace(/\n/g, ' '), 'Três hábitos simples que mudam sua manhã para sempre');
});

test('hexFfmpeg troca # por 0x', () => {
  assert.equal(hexFfmpeg('#11AA22'), '0x11AA22');
});

test('filtroLogo: 18% nas imagens, 25% no Reel abaixo do cabeçalho; centro com 40%; opacidade', () => {
  const f = filtroLogo(1080, 'post', 1, '[1:v]', '[0:v]', '[v]');
  assert.ok(f.includes('scale=194:-1'), f);
  assert.ok(f.includes('overlay=W-w-48:48'), f);
  const r = filtroLogo(1080, 'sup-dir', 0.7, '[1:v]', '[0:v]', '[v]');
  assert.ok(r.includes('aa=0.7') && r.includes('scale=270:-1') && r.includes('overlay=W-w-48:260'), r);
  const c = filtroLogo(1080, 'centro', 1, '[1:v]', '[0:v]', '[v]');
  assert.ok(c.includes('scale=432:-1') && c.includes('overlay=(W-w)/2:(H-h)/2'), c);
});

const MARCA = { paleta: 'luz natural', sobreNegocio: 'Padaria de fermentação natural em Niterói', corPrincipal: '#112233', corTexto: '#FFFFFF', corDestaque: '#FF8800' };

test('prompts de roteiro e rubrica levam o negócio e as cores', () => {
  const item = { formato: 'imagem', tema: 'pão', comentarioRefazer: '', roteiro: 'R', legenda: 'L' };
  const kit = { tom: '', cta: '', clichesProibidos: '', ...MARCA };
  for (const p of [promptRoteiro(item, kit, []), promptRubrica(item, kit)]) {
    assert.ok(p.includes('Padaria de fermentação natural'), 'negócio');
    assert.ok(p.includes('#FF8800') && p.includes('#112233'), 'cores');
  }
});

test('promptImagem: com logo pede a logo anexada; sem logo mantém "no logos"', () => {
  const com = promptImagem('a loaf of bread', MARCA, true);
  assert.ok(com.includes('attached logo') && !/no logos/i.test(com), com);
  assert.ok(com.includes('Padaria de fermentação natural') && com.includes('#112233'));
  assert.ok(/no logos/i.test(promptImagem('a loaf of bread', MARCA, false)));
});

test('promptOmni: contexto do negócio antes, prompt original intacto no fim', () => {
  const p = promptOmni('A baker kneads dough. No text, no subtitles, no logos, no watermarks on screen', MARCA);
  assert.ok(p.includes('Padaria de fermentação natural') && p.includes('#FF8800'));
  assert.ok(p.endsWith('No text, no subtitles, no logos, no watermarks on screen'));
  assert.equal(promptOmni('X', { ...MARCA, sobreNegocio: '' }).endsWith('X'), true);
});

test('prompts levam kit de marca, refação e problemas da rubrica', () => {
  const perfil = { tom: 'direto', cta: 'Salve este post', paleta: '#000', clichesProibidos: 'segredo revelado' };
  const item = { formato: 'carrossel', tema: 'sono', comentarioRefazer: 'menos texto', problemasRubrica: ['gancho fraco'] };
  const p = promptRoteiro(item, perfil, ['Post X: 40 salvamentos']);
  for (const trecho of ['sono', 'direto', 'Salve este post', 'segredo revelado', 'menos texto', 'gancho fraco', '40 salvamentos']) assert.ok(p.includes(trecho), trecho);
  assert.ok(['capa', 'laminas'].every((c) => schemaRoteiro('carrossel').required.includes(c)));
  assert.deepEqual([schemaRoteiro('imagem').required.includes('capa'), schemaRoteiro('imagem').required.includes('laminas')], [true, false]);
  assert.ok(!schemaRoteiro('reel_hibrido').required.includes('capa'));
  assert.ok(schemaRoteiro('reel_hibrido').required.includes('promptVideo'));
  assert.ok(schemaRoteiro('reel_omni').required.includes('titulo'), 'título do Shorts em todo Reel');
  assert.ok(!schemaRoteiro('carrossel').required.includes('titulo'));
  assert.ok(promptRubrica({ ...item, roteiro: 'R', legenda: 'L' }, perfil).includes('segredo revelado'));
});

test('briefing do dono entra no roteiro e na rubrica; sem briefing, nada', () => {
  const kit = { tom: '', cta: '', clichesProibidos: '', ...MARCA };
  const item = { formato: 'imagem', tema: 'pão', comentarioRefazer: '', briefing: 'Promoção de Natal: 20% até 24/12', roteiro: 'R', legenda: 'L' };
  for (const p of [promptRoteiro(item, kit, []), promptRubrica(item, kit)]) assert.ok(p.includes('Promoção de Natal: 20% até 24/12'));
  assert.ok(!promptRoteiro({ ...item, briefing: '' }, kit, []).includes('Contexto do dono'));
});

test('item só do YouTube: prompt de Shorts e legenda como descrição', () => {
  const kit = { tom: '', cta: '', paleta: '', clichesProibidos: '', sobreNegocio: '', corPrincipal: '#111111', corTexto: '#FFFFFF', corDestaque: '#FFFF00' };
  const item = { formato: 'reel_hibrido', tema: 'café', comentarioRefazer: '', duracaoAlvo: 20, roteiro: 'R', legenda: 'L' };
  const yt = { ...item, destinos: ['youtube'] };
  assert.ok(promptRoteiro(yt, kit, []).includes('canal de YouTube Shorts'));
  assert.ok(promptRoteiro(yt, kit, []).includes('descrição do vídeo no YouTube'));
  assert.ok(promptRubrica(yt, kit).includes('conteúdo de YouTube Shorts'));
  for (const i of [item, { ...item, destinos: ['instagram', 'youtube'] }]) assert.ok(promptRoteiro(i, kit, []).includes('perfil profissional do Instagram'));
});

test('promptMelhorarLegenda: leva o texto do dono, o kit e a regra de não inventar', () => {
  const p = promptMelhorarLegenda('Pão de fermentação natural sai às 7h, R$ 18', 'imagem', { tom: 'acolhedor', cta: 'Encomende', clichesProibidos: '', ...MARCA });
  for (const trecho of ['Pão de fermentação natural sai às 7h, R$ 18', 'acolhedor', 'Encomende', 'Padaria de fermentação natural', 'Não invente']) assert.ok(p.includes(trecho), trecho);
});

test('prompt de reel limita palavras pela duração', () => {
  const p = promptRoteiro({ formato: 'reel_hibrido', tema: 'café', comentarioRefazer: '', duracaoAlvo: 20 }, { tom: '', cta: '', paleta: '', clichesProibidos: '', sobreNegocio: '', corPrincipal: '#111111', corTexto: '#FFFFFF', corDestaque: '#FFFF00' }, []);
  assert.ok(p.includes('54 palavras'), 'orçamento 2,7 palavras/s × 20 s');
  assert.ok(p.includes('No text, no subtitles, no logos, no watermarks on screen'));
});

import { interpretarEntrada, mesmoNumero } from '../processador/aprovacaoWhatsapp.ts';

test('interpretarEntrada: só o número permitido manda comando', () => {
  assert.deepEqual(interpretarEntrada({ jid: '5521999@s.whatsapp.net', texto: 'A 3' }, '5521999'), { tipo: 'comando', comando: { acao: 'aprovar', codigo: 3, motivo: '' } });
  assert.deepEqual(interpretarEntrada({ jid: '5511000@s.whatsapp.net', texto: 'A 3' }, '5521999'), { tipo: 'ignorar' });
  assert.deepEqual(interpretarEntrada({ jid: '5521999@s.whatsapp.net', texto: 'oi' }, '5521999'), { tipo: 'invalido' });
  assert.deepEqual(interpretarEntrada({ jid: '5521999@s.whatsapp.net', texto: 'A 3' }, ''), { tipo: 'ignorar' });
  assert.deepEqual(interpretarEntrada({ jid: '120363@g.us', texto: 'A 3' }, '5521999'), { tipo: 'ignorar' }, 'grupo nunca');
});

test('mesmoNumero aceita o JID brasileiro sem o nono dígito', () => {
  assert.equal(mesmoNumero('552188887777', '5521988887777'), true);
  assert.equal(mesmoNumero('5521988887777', '5521988887777'), true);
  assert.equal(mesmoNumero('552188887777', '5521988887778'), false);
  assert.equal(mesmoNumero('5521988887777', '5531988887777'), false, 'DDD diferente');
  assert.equal(mesmoNumero('14155550123', '14155550123'), true);
});

import { paramsDoItem } from '../processador/instagram.ts';

test('paramsDoItem: imagem única', () => {
  const r = paramsDoItem({ formato: 'imagem', legenda: 'L', textoAlt: 'alt' }, ['https://w/m/a.jpg']);
  assert.deepEqual(r.filhos, []);
  assert.deepEqual(r.pai, { image_url: 'https://w/m/a.jpg', caption: 'L', is_ai_generated: 'true', alt_text: 'alt' });
});

test('paramsDoItem: carrossel — filhos sem is_ai_generated, pai com', () => {
  const r = paramsDoItem({ formato: 'carrossel', legenda: 'L' }, ['u1', 'u2', 'u3']);
  assert.deepEqual(r.filhos, [1, 2, 3].map((i) => ({ image_url: `u${i}`, is_carousel_item: 'true' })));
  for (const f of r.filhos) assert.equal('is_ai_generated' in f, false);
  assert.deepEqual(r.pai, { media_type: 'CAROUSEL', children: '', caption: 'L', is_ai_generated: 'true' });
});

test('paramsDoItem: arquivo enviado sem IA não marca is_ai_generated', () => {
  for (const formato of ['imagem', 'carrossel', 'reel_hibrido']) {
    assert.equal('is_ai_generated' in paramsDoItem({ formato, legenda: 'L', feitoComIa: false }, ['u1', 'u2']).pai, false, formato);
    assert.equal(paramsDoItem({ formato, legenda: 'L', feitoComIa: true }, ['u1', 'u2']).pai.is_ai_generated, 'true', formato);
  }
});

test('paramsDoItem: reel', () => {
  const r = paramsDoItem({ formato: 'reel_hibrido', legenda: 'L' }, ['v.mp4']);
  assert.deepEqual(r.filhos, []);
  assert.deepEqual(r.pai, { media_type: 'REELS', video_url: 'v.mp4', caption: 'L', share_to_feed: 'true', is_ai_generated: 'true' });
});

import { argsReel, cenasDoReel, duracaoWav } from '../processador/ffmpeg.ts';
import { lerWhisper } from '../processador/whisper.ts';

const base = { omni: '/t/omni.mp4', narracao: '/t/n.wav', ass: '/t/l.ass', duracao: 20.3, ambiente: true, saida: '/t/reel.mp4' };

test('argsReel híbrido: abertura Omni + cenas com Ken Burns, parâmetros do plano', () => {
  const a = argsReel({ ...base, atempo: 1.1, hibrido: true, cenas: [{ quadro: '/t/q1.jpg', duracao: 7 }, { quadro: '/t/q2.jpg', duracao: 7.3 }] }).join(' ');
  for (const t of ['scale=1080:1920:flags=lanczos', '-crf 19', '-movflags +faststart', 'ass=', 'volume=0.25', 'afade=t=out', 'atempo=1.1', 'concat=n=3', '-b:a 160k', '-r 30', '/t/q2.jpg']) assert.ok(a.includes(t), t);
  assert.ok(a.includes('-t 20.3'));
});

test('argsReel Omni puro: sem atempo quando 1, sem cenas; sem áudio ambiente não usa [0:a]', () => {
  const a = argsReel({ ...base, atempo: 1, hibrido: false, cenas: [], ambiente: false }).join(' ');
  assert.equal(a.includes('atempo='), false);
  assert.equal(a.includes('concat='), false);
  assert.equal(a.includes('[0:a]'), false);
  assert.ok(a.includes('afade=t=out:st=20.00:d=0.3'));
});

test('argsReel com logo no vídeo todo e tela final: overlay, cor principal, concat e 1,5 s a mais', () => {
  const a = argsReel({ ...base, atempo: 1, hibrido: false, cenas: [], logo: '/t/logo.png', logoTodo: true, telaFinal: '0x112233' });
  const j = a.join(' ');
  for (const t of ['/t/logo.png', 'color=c=0x112233:s=1080x1920:r=30:d=1.5', 'overlay=W-w-48:260', 'overlay=(W-w)/2:(H-h)/2', 'trim=duration=20.3']) assert.ok(j.includes(t), t);
  assert.equal(a[a.indexOf('-t') + 1], '21.8');
});

test('argsReel só com tela final, sem logo: tela lisa na cor principal', () => {
  const j = argsReel({ ...base, atempo: 1, hibrido: false, cenas: [], telaFinal: '0x112233' }).join(' ');
  assert.ok(j.includes('color=c=0x112233') && !j.includes('overlay'));
});

test('argsReel sem marca fica como antes', () => {
  const a = argsReel({ ...base, atempo: 1, hibrido: false, cenas: [] });
  assert.equal(a[a.indexOf('-t') + 1], '20.3');
  assert.equal(a.join(' ').includes('overlay'), false);
});

test('duracaoWav lê o cabeçalho RIFF (24 kHz mono 16 bits)', () => {
  const dados = 48000 * 2; // 2 s
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + dados, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(dados, 40);
  assert.equal(duracaoWav(Buffer.concat([h, Buffer.alloc(dados)])), 2);
  assert.throws(() => duracaoWav(Buffer.from('nada')));
});

test('cenasDoReel: depois da abertura, corta no início de cada frase', () => {
  const p = ['Primeira', 'frase.', 'Segunda', 'frase', 'aqui.', 'Terceira.'].map((t, i) => ({ texto: t, inicio: i * 3, fim: i * 3 + 2 }));
  // abertura 6 s; frases começam em 0, 6 e 15 → cenas [6,15) e [15,18.3)
  assert.deepEqual(cenasDoReel(p, 6, 18.3), [{ inicio: 6, fim: 15 }, { inicio: 15, fim: 18.3 }]);
  assert.deepEqual(cenasDoReel([], 6, 10), [{ inicio: 6, fim: 10 }]);
  assert.deepEqual(cenasDoReel(p, 6, 5), [], 'vídeo menor que a abertura');
});

test('lerWhisper converte offsets em ms para palavras em segundos, sem vazios', () => {
  const j = { transcription: [{ offsets: { from: 0, to: 420 }, text: ' Olá' }, { offsets: { from: 420, to: 430 }, text: ' ' }, { offsets: { from: 430, to: 900 }, text: ' mundo.' }] };
  assert.deepEqual(lerWhisper(j), [{ texto: 'Olá', inicio: 0, fim: 0.42 }, { texto: 'mundo.', inicio: 0.43, fim: 0.9 }]);
});

import { resumoInsights } from '../processador/prompts.ts';

test('resumoInsights: último snapshot por item, top 3 por saved+shares, legenda em 80', () => {
  const d = (item, dia, saved, shares, legenda = `Legenda ${item}`) => ({ item, coletadoEm: `2026-12-${dia}`, saved, shares, views: 100, formato: 'imagem', legenda });
  const docs = [d('1', '01', 50, 50), d('1', '05', 1, 0), d('2', '05', 10, 5), d('3', '05', 30, 0, 'x'.repeat(200)), d('4', '05', 20, 1), d('5', '05', 0, 0)];
  const r = resumoInsights(docs);
  assert.equal(r.length, 3);
  assert.ok(r[0].startsWith(`"${'x'.repeat(80)}"`), 'item 3 primeiro, legenda cortada');
  assert.ok(r[1].includes('Legenda 4'));
  assert.ok(r[2].includes('Legenda 2'));
  assert.ok(!r.some((l) => l.includes('Legenda 1')), 'item 1 vale pelo snapshot mais novo (1 salvamento)');
});

// --- Correções da revisão final ---
import { decidirOmni } from '../lib/pipeline.ts';
import { acaoContainerAnterior } from '../processador/instagram.ts';
import { janelaDespacho } from '../lib/agenda.ts';

test('Omni: clipe falho repetido para em ERRO depois de 3 pedidos (contador próprio, não zera)', () => {
  let pedidos = 0;
  const acoes = [];
  for (let volta = 0; volta < 10; volta++) {
    pedidos++; // omni_iniciar grava o pedido antes de chamar a API
    const a = decidirOmni({ status: 'completed', temVideo: false, demorou: false, pedidos });
    acoes.push(a);
    if (a === 'erro') break;
  }
  assert.deepEqual(acoes, ['repedir', 'repedir', 'erro']);
  assert.equal(decidirOmni({ status: 'in_progress', temVideo: false, demorou: false, pedidos: 1 }), 'aguardar');
  assert.equal(decidirOmni({ status: 'in_progress', temVideo: false, demorou: true, pedidos: 1 }), 'repedir');
  assert.equal(decidirOmni({ status: 'completed', temVideo: true, demorou: false, pedidos: 3 }), 'concluir');
});

test('usoDoOmni estima pela duração quando a API não traz uso', () => {
  assert.deepEqual(usoDoOmni({ status: 'completed' }, 6), { tokensSaida: 6 * 5792 });
  assert.deepEqual(usoDoOmni({ usage: { total_output_tokens: 100 } }, 6), { tokensSaida: 100 });
});

test('acaoContainerAnterior: container já publicado não publica de novo', () => {
  assert.equal(acaoContainerAnterior('PUBLISHED'), 'ja_publicado');
  assert.equal(acaoContainerAnterior('FINISHED'), 'publicar');
  assert.equal(acaoContainerAnterior('IN_PROGRESS'), 'publicar');
  assert.equal(acaoContainerAnterior('EXPIRED'), 'novo');
  assert.equal(acaoContainerAnterior('ERROR'), 'novo');
});

test('janelaDespacho cobre desde a última janela (laço ocupado), com teto de 24 h', () => {
  const agora = new Date('2026-12-14T12:10:00Z');
  assert.equal(janelaDespacho(null, agora), 6);
  assert.equal(janelaDespacho('2026-12-14T12:01:00Z', agora), 9);
  assert.equal(janelaDespacho('2026-12-10T00:00:00Z', agora), 24 * 60);
  assert.equal(janelaDespacho('2026-12-14T12:12:00Z', agora), 6, 'relógio para trás: usa o mínimo');
});
