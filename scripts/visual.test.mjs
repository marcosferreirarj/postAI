// Visual dos posts: textos, contraste, ASS, argumentos do FFmpeg e a etapa `laminas` (Firestore em memória, Gemini falso).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { AUTONOMIA_PADRAO } from '../lib/autonomia.ts';
import { ESTIMATIVA_POR_FORMATO, competencia } from '../lib/orcamento.ts';
import { contraste, corLegivel, escurecer, fotosFaltando, laminasDoItem, outroVisual, partes } from '../lib/visual.ts';
import { usarBanco } from '../processador/firestore.ts';
import { corpoImagem, usarChaveGemini } from '../processador/gemini.ts';
import { esquecerPerfil } from '../processador/perfil.ts';
import { promptFoto, promptRoteiro, promptRubrica } from '../processador/prompts.ts';
import { gravar, pedidoImagem, pipeline } from '../processador/tarefas/pipeline.ts';
import { argsArte, assArte, fonteTitulo } from '../processador/visual.ts';

const CORES = { corPrincipal: '#7A12D4', corTexto: '#FFFFFF', corDestaque: '#FFD84D' };
const MARCA = { ...CORES, paleta: '', sobreNegocio: 'Sistema para lanchonetes' };
const KIT = { ...MARCA, tom: '', cta: '', clichesProibidos: '' };

test('lâminas: item antigo usa os tópicos como título; falta foto só onde não há print nem foto', () => {
  assert.deepEqual(laminasDoItem({ topicos: ['Um'] }), [{ titulo: 'Um', destaque: '', apoio: '', foto: '' }]);
  assert.deepEqual(laminasDoItem({}), []);
  assert.deepEqual(fotosFaltando({ topicos: ['a', 'b', 'c'], printsTopicos: ['', 'pdv', ''], fotos: ['x.jpg'] }), [2]);
  assert.deepEqual([outroVisual(undefined), outroVisual('cheia'), outroVisual('cartao')], ['cheia', 'cartao', 'cheia']);
});

test('destaque: acha sem diferenciar maiúsculas; fora do título, sai sem destaque', () => {
  assert.deepEqual(partes({ titulo: 'O mapa de Leonida', destaque: 'leonida' }), ['O mapa de ', 'Leonida', '']);
  assert.deepEqual(partes({ titulo: 'O mapa', destaque: 'Miami' }), ['O mapa', '', '']);
  assert.equal(escurecer('#7A12D4'), '#1f0535');
  assert.equal(Math.round(contraste('#000000', '#FFFFFF')), 21);
  assert.equal(corLegivel('#FFFF00', '#FFFFFF', '#111111'), '#111111');
  assert.equal(corLegivel('#FFD84D', '#7A12D4', '#FFFFFF'), '#FFD84D');
});

test('fonte do título: diminui com o texto e a maior palavra cabe na largura', () => {
  const tamanhos = ['Curto', 'x '.repeat(20).trim(), 'x '.repeat(30).trim(), 'x '.repeat(50).trim(), 'x '.repeat(90).trim()].map((t) => fonteTitulo(t, 'cheia'));
  assert.deepEqual(tamanhos, [132, 112, 88, 68, 52]);
  assert.ok(fonteTitulo('Otorrinolaringologistas', 'cheia') * 23 * 0.62 <= 960);
  assert.equal(fonteTitulo('Curto', 'print'), 84);
});

test('assArte: destaque na cor da marca, número, apoio, e texto da IA nunca vira comando', () => {
  const a = assArte({ titulo: 'Vice {\\fs300}Beach está viva', destaque: 'Beach', apoio: 'Marés \\N dinâmicas', numero: 2 }, 'cartao', CORES);
  assert.ok(a.includes('{\\c&H4DD8FF&}Beach{\\c&HFFFFFF&}'), a);
  assert.ok(!a.includes('{\\fs300}') && !a.includes('\\N dinâmicas'));
  assert.match(a, /\}2\n/);
  const c = assArte({ titulo: '4 segredos', destaque: '', arraste: true }, 'cheia', CORES);
  assert.match(c, /Arraste →/);
  assert.ok(!c.includes('\\p1'), 'capa sem número');
});

test('argsArte: foto cheia, cartão, print e item antigo sem título', () => {
  const filtro = (a) => a[a.indexOf('-filter_complex') + 1];
  const entradas = (a) => a.filter((_, i) => a[i - 1] === '-i');
  const cheia = argsArte({ modo: 'cheia', foto: 'f', corPrincipal: '#7A12D4', ass: 't.ass', logo: 'logo' });
  assert.deepEqual(entradas(cheia), ['f', 'logo']);
  assert.match(filtro(cheia), /color=c=0x1f0535.*geq.*ass=t\.ass.*scale=194:-1.*overlay=W-w-48:48:format=rgb\[v\]$/);
  const cartao = argsArte({ modo: 'cartao', foto: 'f', corPrincipal: '#7A12D4', ass: 't.ass' });
  assert.match(filtro(cartao), /crop=1080:729:0:0.*color=c=0x7A12D4/);
  assert.equal(cartao[cartao.indexOf('-map') + 1], '[v0]');
  const print = argsArte({ modo: 'print', foto: { arquivo: 'p.jpg', deitado: true }, corPrincipal: '#7A12D4', ass: 't.ass' });
  assert.deepEqual(entradas(print), ['p.jpg']);
  assert.match(filtro(print), /\[f\]\[m\]overlay=60\+\(960-w\)\/2:300\+\(560-h\)\/2:format=rgb\[b\]/);
  assert.doesNotMatch(filtro(argsArte({ modo: 'cheia', foto: 'f', corPrincipal: '#7A12D4' })), /geq|ass=/);
});

test('prompts: gancho vale para o título da capa, a rubrica lê as lâminas e a foto deixa lugar para o texto', () => {
  const item = { formato: 'carrossel', tema: 't', comentarioRefazer: '', roteiro: 'R', legenda: 'L', capa: { titulo: '4 erros no caixa', destaque: '' }, laminas: [{ titulo: 'Fechar sem conferir', destaque: '', apoio: 'Some dinheiro', foto: '' }] };
  assert.match(promptRoteiro(item, { ...KIT, estiloGancho: 'pergunta' }, []), /título da capa\): pergunta/);
  assert.doesNotMatch(promptRoteiro({ ...item, formato: 'reel_hibrido' }, { ...KIT, estiloGancho: 'pergunta' }, []), /título da capa/);
  for (const t of ['4 erros no caixa', 'Fechar sem conferir — Some dinheiro']) assert.ok(promptRubrica(item, KIT).includes(t), t);
  const f = promptFoto({ titulo: 'T', destaque: '', apoio: '', foto: 'a cashier counting money' }, 'warm diner', 'cheia', MARCA);
  for (const t of ['a cashier counting money', 'warm diner', 'lower half calm', 'No text']) assert.ok(f.includes(t), t);
  assert.ok(promptFoto({ titulo: 'Só título', destaque: '', apoio: '', foto: '' }, '', 'cartao', MARCA).includes('Só título'));
});

test('tamanho da imagem: 2K por padrão, 1K nas lâminas; estimativa do carrossel soma as 4 fotos', () => {
  assert.equal(corpoImagem('x').generationConfig.imageConfig.imageSize, '2K');
  assert.equal(corpoImagem('x', [], '4:5', '1K').generationConfig.imageConfig.imageSize, '1K');
  assert.ok(Math.abs(ESTIMATIVA_POR_FORMATO.carrossel - ESTIMATIVA_POR_FORMATO.imagem - 4 * 0.2009) < 1e-9);
});

// ---------- etapas ----------

usarChaveGemini(async () => 'chave-teste');
const MES = `custosMes/${competencia(new Date())}`;
const LAMINAS = ['Um', 'Dois', 'Três', 'Quatro'].map((titulo) => ({ titulo, destaque: '', apoio: 'a', foto: `scene ${titulo}` }));
const resposta = (parte) => new Response(JSON.stringify({ candidates: [{ content: { parts: [parte] } }] }), { status: 200 });

function banco(item, docs = {}) {
  const db = new FakeFirestore();
  db.docs.set('catalogoModelos/foto', { modelo: 'gemini-nano-banana-2.1', etapa: 'imagem_1k', entradaPorMilhao: 0, saidaPorMilhao: 0, porUnidade: 0.2, validoDe: '2026-01-01', validoAte: null });
  db.docs.set('config/autonomia', { ...AUTONOMIA_PADRAO, duasVersoes: { modo: 'desligado' } });
  db.docs.set('config/perfil', {});
  db.docs.set(MES, { real: 0, reservado: 1 });
  db.docs.set('itens/5', { codigo: 5, fila: 'post', formato: 'carrossel', status: 'GERANDO', origem: 'manual', legenda: 'L', roteiro: 'R', promptImagem: 'P', reservaRestante: 1, tentativas: 0, reescritas: 0, comentarioRefazer: '', tema: 't', atualizadoEm: '2026-12-01T00:00:00Z', arquivos: [], ...item });
  for (const [p, d] of Object.entries(docs)) db.docs.set(p, d);
  usarBanco(db);
  esquecerPerfil();
  return db;
}

test('laminas: uma foto por rodada, falha não repete a foto paga, e print apagado da galeria vira foto', async () => {
  const db = banco({ etapa: 'laminas', laminas: LAMINAS, printsTopicos: ['', 'apagado', 'pdv', ''], fotos: [], visual: 'cheia' }, { 'prints/pdv': { rotulo: 'PDV', chave: 'prints/pdv.jpg', largura: 2, altura: 1 } });
  gravar.foto = async (i, n) => `imagens/${i.id}/foto-${n + 1}.jpg`;
  const pedidos = [];
  let falhar = false;
  globalThis.fetch = async (_u, init) => {
    if (falhar) return new Response('{}', { status: 500 });
    pedidos.push(JSON.parse(init.body).contents[0].parts[0].text.split('\n')[0]);
    return resposta({ inlineData: { mimeType: 'image/png', data: 'aGk=' } });
  };
  assert.match(await pipeline(), /aguardando laminas/);
  assert.deepEqual(db.ler('itens/5').fotos, ['imagens/5/foto-1.jpg', '', '', '']);
  falhar = true;
  assert.match(await pipeline(), /falha 1\/3 em laminas/);
  falhar = false;
  await pipeline();
  await pipeline();
  assert.deepEqual(pedidos, ['scene Um', 'scene Dois', 'scene Quatro']);
  assert.deepEqual(db.ler('itens/5').fotos, ['imagens/5/foto-1.jpg', 'imagens/5/foto-2.jpg', '', 'imagens/5/foto-4.jpg']);
  assert.ok(Math.abs(db.ler(MES).real - 0.6) < 1e-9);
});

test('roteiro do carrossel: alterna o visual entre itens e mantém o do item na reescrita', async () => {
  const r = { roteiro: 'R', legenda: 'L', capa: { titulo: 'C', destaque: '' }, laminas: LAMINAS, promptImagem: 'P', textoAlt: 'A' };
  let saida = r;
  globalThis.fetch = async () => resposta({ text: JSON.stringify(saida) });
  const db = banco({ etapa: 'roteiro' }, { 'sistema/visual': { ultimo: 'cheia' } });
  await pipeline();
  assert.equal(db.ler('itens/5').visual, 'cartao');
  assert.deepEqual(db.ler('itens/5').laminas, LAMINAS);
  db.docs.set('itens/5', { ...db.ler('itens/5'), etapa: 'roteiro' });
  await pipeline();
  assert.deepEqual([db.ler('itens/5').visual, db.ler('sistema/visual').ultimo], ['cartao', 'cartao']);
  saida = { ...r, capa: { titulo: ' ', destaque: '' } };
  db.docs.set('itens/5', { ...db.ler('itens/5'), etapa: 'roteiro' });
  assert.match(await pipeline(), /sem o título da imagem/);
});

test('capa: com o carimbo ligado, a IA não recebe a logo', async () => {
  banco({});
  const item = { id: '5', formato: 'imagem', roteiro: 'R', promptImagem: 'P' };
  const perfil = { ...MARCA, logoMime: 'image/png', logoEm: ['capa', 'iaCapa'] };
  const p = await pedidoImagem(item, perfil);
  assert.equal(p.anexos.length, 0);
  assert.match(p.prompt, /no logos/);
});
