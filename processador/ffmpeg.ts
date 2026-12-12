/** FFmpeg por processo filho (stdin/stdout). Funções puras exportadas para teste. */

import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_ANIMACAO_S } from '../lib/perfil.ts';

export const FONTE = process.env.FONTE_LAMINA ?? '/usr/share/fonts/inter/InterDisplay-Black.ttf';

export function rodarFfmpeg(args: string[], entrada?: Buffer): Promise<Buffer> {
  return new Promise((ok, falha) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
    const saida: Buffer[] = [];
    let erro = '';
    p.stdout.on('data', (d: Buffer) => saida.push(d));
    p.stderr.on('data', (d: Buffer) => (erro = (erro + d.toString()).slice(-2000)));
    p.on('error', falha);
    p.on('close', (codigo) => (codigo === 0 ? ok(Buffer.concat(saida)) : falha(new Error(`ffmpeg saiu com ${codigo}: ${erro.trim()}`))));
    if (entrada) p.stdin.end(entrada);
    else p.stdin.end();
  });
}

/** Saída de uma imagem JPEG no stdout. */
export const JPEG = ['-q:v', '2', '-f', 'image2', '-vcodec', 'mjpeg', 'pipe:1'];

/** Qualquer imagem → JPEG 1080x1350 (4:5), cortando o excesso ao centro. */
export const paraJpeg = (bytes: Buffer) =>
  rodarFfmpeg(['-i', 'pipe:0', '-vf', 'scale=1080:1350:force_original_aspect_ratio=increase,crop=1080:1350', '-frames:v', '1', ...JPEG], bytes);

/** Quebra em linhas de até `max` caracteres sem cortar palavra. */
export function quebrarLinhas(texto: string, max: number): string {
  const linhas: string[] = [];
  let atual = '';
  for (const palavra of texto.trim().split(/\s+/)) {
    if (atual && (atual + ' ' + palavra).length > max) {
      linhas.push(atual);
      atual = palavra;
    } else atual = atual ? `${atual} ${palavra}` : palavra;
  }
  if (atual) linhas.push(atual);
  return linhas.join('\n');
}

export const hexFfmpeg = (hex: string) => `0x${hex.slice(1)}`;

/** Logo sobre `base`: 18% da largura nas imagens (canto superior direito), 25% no Reel, 40% no centro; margem de 48 px; opacidade `alfa`. */
export function filtroLogo(largura: number, canto: 'post' | 'sup-dir' | 'centro', alfa: number, entrada: string, base: string, saida: string): string {
  const w = Math.round(largura * { post: 0.18, 'sup-dir': 0.25, centro: 0.4 }[canto]);
  // No Reel, 260 px do topo deixa a logo abaixo do cabeçalho do Instagram ("Reels" e câmera).
  const pos = { post: 'W-w-48:48:format=rgb', 'sup-dir': 'W-w-48:260', centro: '(W-w)/2:(H-h)/2' }[canto];
  const lg = `${saida.slice(0, -1)}_lg]`;
  return `${entrada}scale=${w}:-1,format=rgba,colorchannelmixer=aa=${alfa}${lg};${base}${lg}overlay=${pos}${saida}`;
}

/**
 * Capa 1080x1920 (9:16): corta ao centro e escreve o título numa faixa da cor principal, dentro do miolo 3:4
 * (y 240–1680) que a grade do perfil mostra. `arqTexto` null = sem título. JPEG q5 fica abaixo dos 2 MB do YouTube.
 */
export function argsCapa(arqTexto: string | null, cores: { fundo: string; texto: string }, arqSelo?: string): string[] {
  const titulo = arqTexto
    ? `,drawtext=fontfile=${FONTE}:textfile=${arqTexto}:expansion=none:fontcolor=${cores.texto}:fontsize=80:line_spacing=14:box=1:boxcolor=${cores.fundo}@0.88:boxborderw=28:x=(w-tw)/2:y=1440-th`
    : '';
  // Selo da série no topo do miolo 3:4 (y 240), o mesmo lugar em toda capa da grade.
  const selo = arqSelo ? `,${drawSelo(arqSelo, cores, '(w-tw)/2', '300')}` : '';
  return ['-i', 'pipe:0', '-vf', `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920${titulo}${selo}`, '-frames:v', '1', '-q:v', '5', '-f', 'image2', '-vcodec', 'mjpeg', 'pipe:1'];
}

/** Selo da série ("Dica rápida #12"): texto por arquivo, caixa na cor principal. `enable`: só nesse intervalo. */
export const drawSelo = (arq: string, cores: { fundo: string; texto: string }, x: string, y: string, enable = '') =>
  `drawtext=fontfile=${FONTE}:textfile=${arq}:expansion=none:fontcolor=${cores.texto}:fontsize=48:box=1:boxcolor=${cores.fundo}@0.92:boxborderw=20:x=${x}:y=${y}${enable ? `:enable='${enable}'` : ''}`;

/** Capa pronta em JPEG; título e selo vão por arquivo (sem escapar nada no filtro). */
export async function capaJpeg(imagem: Buffer, texto: string, cores: { fundo: string; texto: string }, selo = ''): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'capa-'));
  try {
    const arq = join(dir, 't.txt');
    const arqSelo = join(dir, 's.txt');
    if (texto) await writeFile(arq, quebrarLinhas(texto, 18));
    if (selo) await writeFile(arqSelo, selo);
    return await rodarFfmpeg(argsCapa(texto ? arq : null, cores, selo ? arqSelo : undefined), imagem);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Quadro do vídeo reduzido a 720 px de largura, para ir como referência ao Gemini. */
export const quadroReduzido = (video: string, t: number, saida: string) =>
  rodarFfmpeg(['-ss', t.toFixed(2), '-i', video, '-frames:v', '1', '-vf', 'scale=720:-2', '-q:v', '4', saida]).then(() => undefined);

/** Print do sistema em arquivo, com a orientação que escolhe a moldura. */
export interface PrintArquivo {
  arquivo: string;
  /** Largura > altura: notebook; senão celular. */
  deitado: boolean;
}

/**
 * Moldura do print, cabendo em `caixa`: notebook (borda escura de 20 px + base clara de 24 px, 30 px mais larga de
 * cada lado) ou celular (borda escura de 28 px). Fora da moldura, a cor `fundo` (opaca: no FFmpeg 5.1 o drawbox não
 * pinta o canal alfa, e a base sumia).
 */
export function filtroMoldura(entrada: string, saida: string, caixa: { w: number; h: number }, deitado: boolean, fundo: string): string {
  const borda = deitado ? 20 : 28;
  const base = deitado ? 24 : 0;
  const aba = deitado ? 30 : 0;
  const w = caixa.w - 2 * borda - 2 * aba;
  const h = caixa.h - 2 * borda - base;
  // Em RGB: no YUV do JPEG o `pad` comprime a faixa de cor (branco vira 235) e a borda sai em outro tom.
  const tela = `${entrada}format=rgb24,scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=iw+${2 * borda}:ih+${2 * borda}:${borda}:${borda}:color=0x15171C`;
  return deitado ? `${tela},pad=iw+${2 * aba}:ih+${base}:${aba}:0:color=${fundo},drawbox=x=0:y=ih-${base}:w=iw:h=${base}:color=0xB8BCC4:t=fill${saida}` : `${tela}${saida}`;
}

/** Caixa do print na cena 1080x1920: abaixo da logo (sup. dir.) e acima da legenda (MarginV 420). */
const CAIXA_CENA = { x: 60, y: 500, w: 960, h: 860 };

/** Argumentos da cena do Reel com print: 1080x1920 na cor `fundo`, print emoldurado entre a logo e a legenda. */
export const argsCenaPrint = (print: PrintArquivo, fundo: string, saida: string): string[] => [
  '-f', 'lavfi', '-i', `color=c=${fundo}:s=1080x1920`, '-i', print.arquivo,
  '-filter_complex', `${filtroMoldura('[1:v]', '[m]', CAIXA_CENA, print.deitado, fundo)};[0:v][m]overlay=${CAIXA_CENA.x}+(${CAIXA_CENA.w}-w)/2:${CAIXA_CENA.y}+(${CAIXA_CENA.h}-h)/2[v]`,
  '-map', '[v]', '-frames:v', '1', '-q:v', '2', saida,
];

export const cenaComPrint = (print: PrintArquivo, fundo: string, saida: string) => rodarFfmpeg(argsCenaPrint(print, fundo, saida)).then(() => undefined);

/** Duração de um WAV PCM pelo cabeçalho RIFF (procura os blocos `fmt ` e `data`). */
export function duracaoWav(wav: Buffer): number {
  if (wav.length < 12 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Não é WAV.');
  let bytesPorSeg = 0;
  for (let p = 12; p + 8 <= wav.length; ) {
    const id = wav.toString('ascii', p, p + 4);
    const tam = wav.readUInt32LE(p + 4);
    if (id === 'fmt ') bytesPorSeg = wav.readUInt32LE(p + 16);
    if (id === 'data') {
      if (!bytesPorSeg) throw new Error('WAV sem bloco fmt.');
      const dados = tam === 0xffffffff || p + 8 + tam > wav.length ? wav.length - p - 8 : tam;
      return dados / bytesPorSeg;
    }
    p += 8 + tam + (tam % 2);
  }
  throw new Error('WAV sem bloco data.');
}

/** Cenas depois da abertura, cortando no começo de cada frase (palavra após . ! ?). */
export function cenasDoReel(palavras: { texto: string; inicio: number }[], aberturaS: number, totalS: number): { inicio: number; fim: number }[] {
  if (totalS <= aberturaS) return [];
  const inicios = palavras.filter((_, i) => i === 0 || /[.!?]$/.test(palavras[i - 1]!.texto)).map((p) => p.inicio);
  const cortes = [aberturaS, ...inicios.filter((t) => t > aberturaS && t < totalS), totalS];
  return cortes.slice(0, -1).map((inicio, i) => ({ inicio, fim: cortes[i + 1]! }));
}

export const ABERTURA_S = 6;

export interface Reel {
  omni: string;
  narracao: string;
  ass: string;
  atempo: number;
  hibrido: boolean;
  /** Híbrido: um quadro do clipe por cena, com Ken Burns. */
  cenas: { quadro: string; duracao: number }[];
  /** Duração final em segundos (narração + 0,3 s). */
  duracao: number;
  /** O clipe do Omni tem faixa de áudio. */
  ambiente: boolean;
  saida: string;
  /** Arquivo da logo; usada no vídeo todo (`logoTodo`) e/ou na tela final. */
  logo?: string;
  logoTodo?: boolean;
  /** Cor `0xRRGGBB` da tela final de TELA_FINAL_S; ausente = sem tela final. */
  telaFinal?: string;
  /** Selo da série nos primeiros SELO_S segundos: arquivo com o texto e as cores `0xRRGGBB`. */
  selo?: { arquivo: string; fundo: string; texto: string };
}

export const SELO_S = 3;

export const TELA_FINAL_S = 1.5;

/** Argumentos do FFmpeg do Reel: 1080x1920, 30 fps, H.264 CRF 19, AAC 160k, legenda ASS queimada. */
export function argsReel(e: Reel): string[] {
  const entradas = ['-i', e.omni, '-i', e.narracao, ...e.cenas.flatMap((c) => ['-i', c.quadro]), ...(e.logo ? ['-i', e.logo] : [])];
  const base = 'scale=1080:1920:flags=lanczos,fps=30,setsar=1,format=yuv420p';
  const f: string[] = [];
  if (e.hibrido) {
    f.push(`[0:v]trim=duration=${ABERTURA_S},setpts=PTS-STARTPTS,${base}[v0]`);
    e.cenas.forEach((c, i) => {
      const quadros = Math.max(1, Math.round(c.duracao * 30));
      // Ken Burns de 7%, alternando aproximar/afastar.
      const z = i % 2 === 0 ? `1+0.07*on/${quadros}` : `1.07-0.07*on/${quadros}`;
      f.push(`[${i + 2}:v]scale=2160:3840:flags=lanczos,zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${quadros}:s=1080x1920:fps=30,setsar=1,format=yuv420p[v${i + 1}]`);
    });
    f.push(`${e.cenas.map((_, i) => `[v${i}]`).join('')}[v${e.cenas.length}]concat=n=${e.cenas.length + 1}:v=1:a=0[vc]`);
  } else {
    f.push(`[0:v]${base},tpad=stop_mode=clone:stop_duration=3[vc]`);
  }
  const usos = e.logo ? ([e.logoTodo && 'lt', e.telaFinal && 'lf'].filter(Boolean) as string[]) : [];
  const logoIdx = 2 + e.cenas.length;
  if (usos.length === 2) f.push(`[${logoIdx}:v]split=2[lt][lf]`);
  const fonte = (n: string) => (usos.length === 2 ? `[${n}]` : `[${logoIdx}:v]`);
  let v = '[vout]';
  f.push(`[vc]ass=${e.ass}${v}`);
  if (e.selo) {
    // Canto superior esquerdo, na altura da logo (abaixo do cabeçalho do Instagram).
    f.push(`${v}${drawSelo(e.selo.arquivo, e.selo, '48', '260', `between(t,0,${SELO_S})`)}[vs]`);
    v = '[vs]';
  }
  if (usos.includes('lt')) {
    f.push(filtroLogo(1080, 'sup-dir', 0.7, fonte('lt'), v, '[vl]'));
    v = '[vl]';
  }
  if (e.telaFinal) {
    // O Reel fica com exatamente `duracao` antes da tela final, para o concat não deslocar o áudio.
    f.push(`${v}tpad=stop_mode=clone:stop_duration=2,trim=duration=${e.duracao},setpts=PTS-STARTPTS[vp]`);
    f.push(`color=c=${e.telaFinal}:s=1080x1920:r=30:d=${TELA_FINAL_S},format=yuv420p,setsar=1[f0]`);
    let fim = '[f0]';
    if (usos.includes('lf')) {
      f.push(filtroLogo(1080, 'centro', 1, fonte('lf'), '[f0]', '[f1]'));
      fim = '[f1]';
    }
    f.push(`[vp]${fim}concat=n=2:v=1:a=0[vfim]`);
    v = '[vfim]';
  }
  const tempo = e.atempo > 1 ? `atempo=${Number(e.atempo.toFixed(4))},` : '';
  f.push(`[1:a]${tempo}volume=1.0[nar]`);
  let voz = '[nar]';
  if (e.ambiente) {
    f.push(`[0:a]${e.hibrido ? `atrim=duration=${ABERTURA_S},asetpts=PTS-STARTPTS,` : ''}volume=0.25[amb]`);
    f.push('[nar][amb]amix=inputs=2:duration=first:normalize=0[mix]');
    voz = '[mix]';
  }
  f.push(`${voz}apad,afade=t=out:st=${(e.duracao - 0.3).toFixed(2)}:d=0.3[aout]`);
  return [
    ...entradas,
    '-filter_complex', f.join(';'),
    '-map', v, '-map', '[aout]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', '30',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
    '-movflags', '+faststart', '-t', String(e.telaFinal ? Math.round((e.duracao + TELA_FINAL_S) * 100) / 100 : e.duracao), e.saida,
  ];
}

export const montarReel = (e: Reel) => rodarFfmpeg(argsReel(e)).then(() => undefined);

/** Um quadro JPEG do vídeo no instante `t`. */
export const extrairQuadro = (video: string, t: number, saida: string) =>
  rodarFfmpeg(['-ss', t.toFixed(2), '-i', video, '-frames:v', '1', '-q:v', '2', saida]).then(() => undefined);

/** O vídeo tem faixa de áudio? (ffmpeg -i lista os streams no stderr e sai com erro.) */
export async function temAudio(video: string): Promise<boolean> {
  try {
    await rodarFfmpeg(['-i', video, '-map', '0:a:0', '-t', '0.1', '-f', 'null', '-']);
    return true;
  } catch {
    return false;
  }
}

/** O que o FFmpeg conta de um vídeo (stderr de `ffmpeg -i`). */
export interface Sonda {
  duracao: number;
  /** O vídeo tem transparência. */
  alfa: boolean;
  /** WebM com alfa precisa do decodificador libvpx (o nativo descarta o canal alfa). */
  decodificador: 'libvpx-vp9' | 'libvpx' | null;
  audio: boolean;
}

/** Lê duração, transparência e áudio do stderr de `ffmpeg -i <arquivo>`. */
export function lerSonda(stderr: string): Sonda {
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  const duracao = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  const video = /Stream #[^\n]*?Video: ([^\n]*)/.exec(stderr)?.[1] ?? '';
  const webmAlfa = /alpha_mode\s*:\s*1/.test(stderr);
  const decodificador = webmAlfa ? (/^vp9/.test(video) ? 'libvpx-vp9' : /^vp8/.test(video) ? 'libvpx' : null) : null;
  return { duracao, alfa: webmAlfa || /\b(yuva\w*|rgba\w*|argb|bgra|abgr|gbrap\w*|ya8|ya16\w*)\b/.test(video), decodificador, audio: /Stream #[^\n]*?Audio:/.test(stderr) };
}

/** `ffmpeg -i` sem saída: sai com erro, mas o stderr descreve o arquivo. */
export function sondarVideo(arquivo: string): Promise<Sonda> {
  return new Promise((ok, falha) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-i', arquivo]);
    let erro = '';
    p.stderr.on('data', (d: Buffer) => (erro += d.toString()));
    p.on('error', falha);
    p.on('close', () => ok(lerSonda(erro)));
    p.stdin.end();
  });
}


/**
 * Junta a animação da logo antes e/ou depois do Reel já pronto (1080x1920, 30 fps). Com alfa: logo a 80% da largura
 * sobre a cor `fundo`; sem alfa: ocupa a tela, com faixas na cor `fundo`. Sem áudio na animação: silêncio.
 */
export function argsAnimacao(e: { reel: string; anim: string; sonda: Sonda; abertura: boolean; fim: boolean; fundo: string; saida: string }): string[] {
  const dur = Math.min(e.sonda.duracao || MAX_ANIMACAO_S, MAX_ANIMACAO_S);
  const n = Number(e.abertura) + Number(e.fim);
  const f = [
    e.sonda.alfa
      ? `[1:v]fps=30,scale=864:1536:force_original_aspect_ratio=decrease,format=rgba[al];color=c=${e.fundo}:s=1080x1920:r=30:d=${dur}[bg];[bg][al]overlay=(W-w)/2:(H-h)/2:shortest=1,setsar=1,format=yuv420p[an]`
      : `[1:v]fps=30,scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=${e.fundo},setsar=1,format=yuv420p[an]`,
    e.sonda.audio ? '[1:a]aresample=48000,aformat=channel_layouts=stereo[aa]' : `anullsrc=r=48000:cl=stereo,atrim=duration=${dur}[aa]`,
    `[an]split=${n}${n === 2 ? '[an0][an1]' : '[an0]'}`,
    `[aa]asplit=${n}${n === 2 ? '[aa0][aa1]' : '[aa0]'}`,
    '[0:v]setsar=1,format=yuv420p[rv];[0:a]aresample=48000,aformat=channel_layouts=stereo[ra]',
  ];
  const partes = [...(e.abertura ? ['[an0][aa0]'] : []), '[rv][ra]', ...(e.fim ? [e.abertura ? '[an1][aa1]' : '[an0][aa0]'] : [])];
  f.push(`${partes.join('')}concat=n=${partes.length}:v=1:a=1[v][a]`);
  return [
    '-i', e.reel,
    ...(e.sonda.decodificador ? ['-c:v', e.sonda.decodificador] : []), '-t', String(dur), '-i', e.anim,
    '-filter_complex', f.join(';'),
    '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', '30',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', e.saida,
  ];
}
