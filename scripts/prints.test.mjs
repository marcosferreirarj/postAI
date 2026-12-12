import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NENHUM, cenasComPrint, completarTopicos, completarTelas, primeiroPrint, printsValidos, validarPrint } from '../lib/prints.ts';

const galeria = [{ id: 'pdv' }, { id: 'rel' }, { id: 'est' }, { id: 'cli' }];

test('validarPrint: rótulo, descrição, JPEG e tamanho', () => {
  assert.equal(validarPrint({ rotulo: 'PDV', descricao: '', mime: 'image/jpeg', bytes: 1000 }), null);
  assert.match(validarPrint({ rotulo: ' ', descricao: '', mime: 'image/jpeg', bytes: 1000 }), /rótulo/i);
  assert.match(validarPrint({ rotulo: 'x'.repeat(41), descricao: '', mime: 'image/jpeg', bytes: 1000 }), /rótulo/i);
  assert.match(validarPrint({ rotulo: 'PDV', descricao: 'x'.repeat(301), mime: 'image/jpeg', bytes: 1000 }), /descrição/i);
  assert.match(validarPrint({ rotulo: 'PDV', descricao: '', mime: 'image/png', bytes: 1000 }), /JPEG/);
  assert.match(validarPrint({ rotulo: 'PDV', descricao: '', mime: 'image/jpeg', bytes: 1_600_000 }), /1,5 MB/);
});

test('printsValidos: só ids da galeria, sem repetir, ignora lixo e excluídos', () => {
  assert.deepEqual(printsValidos(['rel', 'sumiu', 'rel', NENHUM, '', 3, 'pdv'], galeria), ['rel', 'pdv']);
  assert.deepEqual(printsValidos(undefined, galeria), []);
  assert.deepEqual(printsValidos(['pdv'], []), []);
});

test('completarTopicos: marcados esquecidos vão para lâminas vazias', () => {
  assert.deepEqual(completarTopicos(['pdv', NENHUM, '', 'sumiu'], 4, galeria, ['pdv', 'rel']), ['pdv', 'rel', '', '']);
  assert.deepEqual(completarTopicos(undefined, 4, galeria, ['est']), ['est', '', '', '']);
});

test('completarTopicos: sem marcados, no máximo 3 prints automáticos', () => {
  assert.deepEqual(completarTopicos(['pdv', 'rel', 'est', 'cli'], 4, galeria, []), ['pdv', 'rel', 'est', '']);
  assert.deepEqual(completarTopicos(['pdv', 'pdv', '', ''], 4, galeria, []), ['pdv', '', '', '']);
});

test('completarTelas: filtra ids, sem repetir, marcados esquecidos entram sem trecho', () => {
  const r = completarTelas([{ print: 'rel', trecho: 'veja o relatório' }, { print: 'sumiu', trecho: 'x' }, { print: 'rel', trecho: 'de novo' }], galeria, ['pdv', 'rel']);
  assert.deepEqual(r, [{ print: 'rel', trecho: 'veja o relatório' }, { print: 'pdv', trecho: '' }]);
  assert.equal(completarTelas([{ print: 'pdv', trecho: 'a' }, { print: 'rel', trecho: 'b' }, { print: 'est', trecho: 'c' }, { print: 'cli', trecho: 'd' }], galeria, []).length, 3);
});

const palavras = [
  { texto: 'Vender', inicio: 0 }, { texto: 'rápido.', inicio: 1 },
  { texto: 'No', inicio: 6.5 }, { texto: 'PDV,', inicio: 7 }, { texto: 'você', inicio: 7.4 }, { texto: 'fecha.', inicio: 7.8 },
  { texto: 'O', inicio: 10 }, { texto: 'relatório', inicio: 10.3 }, { texto: 'mostra', inicio: 10.8 }, { texto: 'tudo.', inicio: 11.2 },
  { texto: 'Teste', inicio: 14 }, { texto: 'já.', inicio: 14.5 },
];
const cenas = [{ inicio: 6, fim: 10 }, { inicio: 10, fim: 14 }, { inicio: 14, fim: 16 }];

test('cenasComPrint: acha o trecho sem acento/pontuação e marca a cena', () => {
  assert.deepEqual(cenasComPrint([{ print: 'rel', trecho: 'O Relatório mostra' }, { print: 'pdv', trecho: 'no pdv você' }], palavras, cenas), ['pdv', 'rel', null]);
});

test('cenasComPrint: trecho não achado ou na abertura vai para a próxima cena livre', () => {
  assert.deepEqual(cenasComPrint([{ print: 'rel', trecho: 'o relatorio' }, { print: 'pdv', trecho: 'frase que nao existe' }], palavras, cenas), ['pdv', 'rel', null]);
  assert.deepEqual(cenasComPrint([{ print: 'pdv', trecho: 'vender rapido' }], palavras, cenas), ['pdv', null, null]);
  assert.deepEqual(cenasComPrint([{ print: 'pdv', trecho: '' }], palavras, cenas), ['pdv', null, null]);
});

test('cenasComPrint: mais prints do que cenas, a sobra fica de fora', () => {
  const telas = ['pdv', 'rel', 'est', 'cli'].map((print) => ({ print, trecho: '' }));
  assert.deepEqual(cenasComPrint(telas, palavras, cenas), ['pdv', 'rel', 'est']);
  assert.deepEqual(cenasComPrint(telas, palavras, []), []);
});

test('primeiroPrint: capa, lâminas, depois o Reel', () => {
  assert.equal(primeiroPrint({ printCapa: 'pdv' }), 'pdv');
  assert.equal(primeiroPrint({ printsTopicos: ['', 'rel'] }), 'rel');
  assert.equal(primeiroPrint({ telas: [{ print: 'est', trecho: '' }] }), 'est');
  assert.equal(primeiroPrint({}), null);
});

test('schemaRoteiro: galeria vazia = schema de sempre; com ids, campo com enum por formato', async () => {
  const { schemaRoteiro } = await import('../processador/prompts.ts');
  assert.deepEqual(schemaRoteiro('carrossel', []), schemaRoteiro('carrossel'));
  const c = schemaRoteiro('carrossel', ['pdv']);
  assert.deepEqual(c.properties.printsTopicos.items.enum, [NENHUM, 'pdv']);
  assert.ok(c.required.includes('printsTopicos'));
  assert.deepEqual(schemaRoteiro('imagem', ['pdv']).properties.printCapa.enum, [NENHUM, 'pdv']);
  assert.deepEqual(schemaRoteiro('reel_hibrido', ['pdv']).properties.telas.items.properties.print.enum, ['pdv']);
  assert.deepEqual(schemaRoteiro('reel_omni', ['pdv']), schemaRoteiro('reel_omni'));
});

test('promptRoteiro: lista a galeria, obrigatória ou livre, e pede o campo do formato', async () => {
  const { promptRoteiro } = await import('../processador/prompts.ts');
  const item = { formato: 'carrossel', tema: 'Fechar o caixa', comentarioRefazer: '' };
  const kit = { paleta: '', sobreNegocio: '', corPrincipal: '#000000', corTexto: '#ffffff', corDestaque: '#ff0000', tom: '', cta: '', clichesProibidos: '' };
  const galeria = [{ id: 'pdv', rotulo: 'PDV', descricao: 'tela de vendas' }];
  const livre = promptRoteiro(item, kit, [], { galeria, obrigatorios: false });
  assert.match(livre, /- pdv: PDV — tela de vendas/);
  assert.match(livre, /no máximo 3/);
  assert.match(livre, /printsTopicos/);
  assert.match(promptRoteiro(item, kit, [], { galeria, obrigatorios: true }), /DEVEM aparecer/);
  assert.doesNotMatch(promptRoteiro(item, kit, []), /Capturas de tela/);
  assert.doesNotMatch(promptRoteiro({ ...item, formato: 'reel_omni' }, kit, [], { galeria, obrigatorios: true }), /Capturas de tela/);
});

test('promptImagem: com print, diz qual anexo é a captura', async () => {
  const { promptImagem } = await import('../processador/prompts.ts');
  const m = { paleta: '', sobreNegocio: '', corPrincipal: '#000000', corTexto: '#ffffff', corDestaque: '#ff0000' };
  assert.match(promptImagem('x', m, true, true), /second attached image is a screenshot/);
  assert.match(promptImagem('x', m, false, true), /The attached image is a screenshot/);
  assert.doesNotMatch(promptImagem('x', m, true), /screenshot/);
});

test('filtroMoldura: notebook com base, celular só com borda, cabendo na caixa', async () => {
  const { filtroMoldura } = await import('../processador/ffmpeg.ts');
  const nb = filtroMoldura('[1:v]', '[m]', { w: 960, h: 640 }, true, '0x2F6BFF');
  assert.match(nb, /^\[1:v\]format=rgb24,scale=860:576:force_original_aspect_ratio=decrease/);
  assert.match(nb, /drawbox=x=0:y=ih-24:w=iw:h=24/);
  // Base opaca na cor do fundo: drawbox não pinta alfa no FFmpeg 5.1.
  assert.match(nb, /pad=iw\+60:ih\+24:30:0:color=0x2F6BFF,/);
  assert.doesNotMatch(nb, /rgba|@0/);
  assert.match(nb, /\[m\]$/);
  const cel = filtroMoldura('[1:v]', '[m]', { w: 960, h: 640 }, false, '0x2F6BFF');
  assert.match(cel, /scale=904:584:/);
  assert.doesNotMatch(cel, /drawbox/);
});

test('argsCenaPrint: 1080x1920 na cor da marca, print entre logo e legenda', async () => {
  const { argsCenaPrint } = await import('../processador/ffmpeg.ts');
  const a = argsCenaPrint({ arquivo: 'p.jpg', deitado: false }, '0x2F6BFF', 'c.jpg');
  assert.ok(a.includes('color=c=0x2F6BFF:s=1080x1920'));
  assert.match(a[a.indexOf('-filter_complex') + 1], /overlay=60\+\(960-w\)\/2:500\+\(860-h\)\/2\[v\]/);
  assert.equal(a.at(-1), 'c.jpg');
});

test('lerSonda: duração, alfa do ProRes 4444 e do WebM, áudio', async () => {
  const { lerSonda } = await import('../processador/ffmpeg.ts');
  const prores = '  Duration: 00:00:03.50, start: 0.000000, bitrate: 90000 kb/s\n  Stream #0:0[0x1](und): Video: prores (4444) (ap4h / 0x68347061), yuva444p12le(tv, progressive), 1920x1080, 30 fps\n';
  assert.deepEqual(lerSonda(prores), { duracao: 3.5, alfa: true, decodificador: null, audio: false });
  const webm = '  Duration: 00:00:02.04, start: 0.000000\n  Stream #0:0: Video: vp9 (Profile 0), yuv420p(tv), 1080x1080, SAR 1:1 DAR 1:1, 30 fps\n      Metadata:\n        alpha_mode      : 1\n  Stream #0:1: Audio: opus, 48000 Hz, stereo\n';
  assert.deepEqual(lerSonda(webm), { duracao: 2.04, alfa: true, decodificador: 'libvpx-vp9', audio: true });
  const mp4 = '  Duration: 00:01:02.00\n  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(progressive), 1080x1920\n';
  assert.deepEqual(lerSonda(mp4), { duracao: 62, alfa: false, decodificador: null, audio: false });
});

test('argsAnimacao: abertura e fim, decodificador do WebM, silêncio sem áudio, teto de 8 s', async () => {
  const { argsAnimacao } = await import('../processador/ffmpeg.ts');
  const sonda = { duracao: 12, alfa: true, decodificador: 'libvpx-vp9', audio: false };
  const a = argsAnimacao({ reel: 'r.mp4', anim: 'a.webm', sonda, abertura: true, fim: true, fundo: '0x2F6BFF', saida: 'o.mp4' });
  assert.deepEqual(a.slice(0, 8), ['-i', 'r.mp4', '-c:v', 'libvpx-vp9', '-t', '8', '-i', 'a.webm']);
  const f = a[a.indexOf('-filter_complex') + 1];
  assert.match(f, /overlay=\(W-w\)\/2:\(H-h\)\/2/);
  assert.match(f, /anullsrc=r=48000:cl=stereo,atrim=duration=8\[aa\]/);
  assert.match(f, /\[an0\]\[aa0\]\[rv\]\[ra\]\[an1\]\[aa1\]concat=n=3:v=1:a=1\[v\]\[a\]$/);
  const fim = argsAnimacao({ reel: 'r.mp4', anim: 'a.mp4', sonda: { duracao: 3, alfa: false, decodificador: null, audio: true }, abertura: false, fim: true, fundo: '0x000000', saida: 'o.mp4' });
  const ff = fim[fim.indexOf('-filter_complex') + 1];
  assert.ok(!fim.includes('-c:v') || fim.indexOf('-c:v') > fim.indexOf('-filter_complex'));
  assert.match(ff, /pad=1080:1920/);
  assert.match(ff, /\[1:a\]aresample/);
  assert.match(ff, /\[rv\]\[ra\]\[an0\]\[aa0\]concat=n=2/);
});
