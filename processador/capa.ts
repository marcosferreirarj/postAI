/** Capa 9:16 da IA: quadros do vídeo + contexto → Gemini (sem texto) → FFmpeg escreve o título → R2. */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { contextoDaCapa, textoDaCapa } from '../lib/capa.ts';
import type { Arquivo, Item, Perfil } from '../lib/tipos.ts';
import { registrarCusto } from './custos.ts';
import { capaJpeg, extrairQuadro, hexFfmpeg, quadroReduzido, sondarVideo } from './ffmpeg.ts';
import { MODELOS, exigir, gerarImagem } from './gemini.ts';
import { logoPara } from './marca.ts';
import { baixarArquivo, enviarArquivo } from './midia.ts';
import { promptCapa } from './prompts.ts';

/** Pontos do vídeo de onde saem os quadros de referência. */
const PONTOS = [0.2, 0.5, 0.8];
/** Quadro da capa fixa: fim do clipe de abertura, onde o personagem olha para a câmera. */
const QUADRO_CAPA_S = 4.5;

export async function gerarCapa(item: Item, perfil: Perfil): Promise<Arquivo> {
  const video = item.arquivos.find((a) => a.tipo === 'video');
  if (!video) throw new Error('Item sem vídeo para tirar a capa.');
  const dir = await mkdtemp(join(tmpdir(), 'capa-'));
  try {
    const arq = join(dir, 'video');
    await writeFile(arq, await baixarArquivo(video.chave));
    const { duracao } = await sondarVideo(arq);
    const quadros: { bytes: Buffer; mime: string }[] = [];
    for (const [i, p] of PONTOS.entries()) {
      const q = join(dir, `q${i}.jpg`);
      await quadroReduzido(arq, (duracao || 3) * p, q);
      quadros.push({ bytes: await readFile(q), mime: 'image/jpeg' });
    }
    const logo = await logoPara(perfil, 'iaCapa');
    const r = exigir(await gerarImagem(promptCapa(contextoDaCapa(item), perfil, quadros.length, !!logo), [...(logo ? [logo] : []), ...quadros], '9:16'));
    await registrarCusto(item.id, 'imagem_2k', MODELOS.imagem, r.uso);
    const jpeg = await capaJpeg(r.bytes, textoDaCapa(item), { fundo: hexFfmpeg(perfil.corPrincipal), texto: hexFfmpeg(perfil.corTexto) }, item.selo);
    const chave = `imagens/${item.id}/capa-reel.jpg`;
    await enviarArquivo(chave, jpeg, 'image/jpeg');
    return { chave, mime: 'image/jpeg', tipo: 'imagem' };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Capa fixa, sem IA e sem custo: quadro do clipe de abertura (o personagem) com o mesmo título e selo da capa da IA. */
export async function capaFixa(item: Item, perfil: Perfil): Promise<Arquivo> {
  const dir = await mkdtemp(join(tmpdir(), 'capa-'));
  try {
    // Do clipe do Omni, não do Reel: a animação da logo na abertura não cai na capa.
    const arq = join(dir, 'omni.mp4');
    await writeFile(arq, await baixarArquivo(`videos/${item.id}/omni.mp4`));
    const { duracao } = await sondarVideo(arq);
    const q = join(dir, 'q.jpg');
    await extrairQuadro(arq, Math.min(QUADRO_CAPA_S, (duracao || 2) * 0.75), q);
    const jpeg = await capaJpeg(await readFile(q), textoDaCapa(item), { fundo: hexFfmpeg(perfil.corPrincipal), texto: hexFfmpeg(perfil.corTexto) }, item.selo);
    const chave = `imagens/${item.id}/capa-reel.jpg`;
    await enviarArquivo(chave, jpeg, 'image/jpeg');
    return { chave, mime: 'image/jpeg', tipo: 'imagem' };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
