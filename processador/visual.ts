/** Montagem das imagens dos posts (1080x1350): foto, título com destaque, apoio, número e logo. Texto em ASS (libass). */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { corAss } from '../lib/legendas.ts';
import type { Titulo, Visual } from '../lib/tipos.ts';
import { corLegivel, escurecer, partes } from '../lib/visual.ts';
import { JPEG, filtroLogo, filtroMoldura, hexFfmpeg, rodarFfmpeg, type PrintArquivo } from './ffmpeg.ts';

/** `print`: captura do sistema emoldurada sobre a cor da marca, texto embaixo. */
export type Modo = Visual | 'print';
export type TextoArte = Titulo & { apoio?: string; numero?: number; arraste?: boolean };
/** Cores da marca, #RRGGBB. */
export interface Cores {
  corPrincipal: string;
  corTexto: string;
  corDestaque: string;
}

const MARGEM = 60;
const LARGURA = 1080 - 2 * MARGEM;
/** Altura da foto no cartão (54%); o bloco da marca vai daí até embaixo. */
const CORTE = 729;
/** Caixa do print: abaixo do número e da logo, acima do texto. */
const CAIXA_PRINT = { x: MARGEM, y: 300, w: LARGURA, h: 560 };

const limpo = (t: string) => t.replace(/[{}\\]/g, '').replace(/\s+/g, ' ');

/** Primeiro degrau que comporta o tamanho do texto. */
const degrau = (n: number, degraus: [ate: number, fonte: number][], minimo: number) => degraus.find(([ate]) => n <= ate)?.[1] ?? minimo;

/** Fonte do título: diminui com o texto, e a maior palavra sempre cabe na largura (letra da Inter Black ≤ 0,62 da fonte, em maiúsculas). */
export function fonteTitulo(titulo: string, modo: Modo): number {
  const maior = Math.max(1, ...titulo.split(/\s+/).map((p) => p.length));
  const n = degrau(titulo.length, [[24, 132], [45, 112], [70, 88], [110, 68]], 52);
  return Math.min(n, modo === 'print' ? 84 : 132, Math.floor(LARGURA / (maior * 0.62)));
}

const fonteApoio = (apoio: string) => degrau(apoio.length, [[100, 56], [160, 44]], 34);

/** Círculo de raio 52 (caminho de desenho do ASS). */
const CIRCULO = '{\\p1}m 52 0 b 81 0 104 23 104 52 b 104 81 81 104 52 104 b 23 104 0 81 0 52 b 0 23 23 0 52 0{\\p0}';

/** Legenda ASS de uma imagem só. Título em Black e apoio em Medium, juntos, para o bloco crescer sem sobrepor. */
export function assArte(t: TextoArte, modo: Modo, c: Cores): string {
  const fundo = modo === 'cheia' ? escurecer(c.corPrincipal) : c.corPrincipal;
  const cor = modo === 'cheia' ? '#FFFFFF' : c.corTexto;
  const destaque = corLegivel(c.corDestaque, fundo, cor);
  const [antes, meio, depois] = partes({ titulo: limpo(t.titulo).trim(), destaque: limpo(t.destaque) });
  const titulo = meio ? `${antes}{\\c${corAss(destaque)}}${meio}{\\c${corAss(cor)}}${depois}` : antes;
  const apoio = t.arraste ? 'Arraste →' : limpo(t.apoio ?? '').trim();
  // Foto cheia cresce para cima a partir do rodapé; nos outros, desce a partir do topo do bloco.
  const pos = modo === 'cheia' ? `{\\an1\\pos(${MARGEM},1280)}` : `{\\an7\\pos(${MARGEM},${modo === 'print' ? 895 : CORTE + 45})}`;
  // No print o fundo já é a cor principal: o círculo inverte.
  const [bola, numero] = modo === 'print' ? [c.corTexto, c.corPrincipal] : [c.corPrincipal, c.corTexto];
  const linhas = [
    `${pos}{\\fs${fonteTitulo(limpo(t.titulo).trim(), modo)}}${titulo}${apoio ? `\\N{\\fs16} \\N{\\fnInter Display Medium\\b0\\fs${fonteApoio(apoio)}}${apoio}` : ''}`,
    ...(t.numero
      ? [`{\\an7\\pos(${MARGEM},${MARGEM})\\c${corAss(bola)}}${CIRCULO}`, `{\\an5\\pos(${MARGEM + 52},${MARGEM + 52})\\fs62\\c${corAss(numero)}}${t.numero}`]
      : []),
  ];
  return `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1350
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Arte,Inter Display Black,98,${corAss(cor).replace('&H', '&H00').slice(0, -1)},&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,7,${MARGEM},${MARGEM},0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${linhas.map((l, i) => `Dialogue: ${i},0:00:00.00,0:00:10.00,Arte,,0,0,0,,${l}`).join('\n')}
`;
}

export interface Arte {
  modo: Modo;
  /** Arquivo da foto; no modo `print`, o print. */
  foto: string | PrintArquivo;
  corPrincipal: string;
  /** Arquivo ASS; sem ele (item antigo, sem título), só a foto e a logo. */
  ass?: string;
  logo?: string;
}

const cor = (hex: string, w: number, h: number) => `color=c=${hexFfmpeg(hex)}:s=${w}x${h}:d=1:r=1`;

/** Argumentos do FFmpeg: entrada 0 = foto ou print; entrada 1 = logo. */
export function argsArte(a: Arte): string[] {
  const f: string[] = [];
  if (a.modo === 'print') {
    const p = a.foto as PrintArquivo;
    const c = CAIXA_PRINT;
    f.push(filtroMoldura('[0:v]', '[m]', c, p.deitado, hexFfmpeg(a.corPrincipal)), `${cor(a.corPrincipal, 1080, 1350)}[f];[f][m]overlay=${c.x}+(${c.w}-w)/2:${c.y}+(${c.h}-h)/2:format=rgb[b]`);
  } else {
    f.push('[0:v]scale=1080:1350:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1350,setsar=1[p]');
    if (a.modo === 'cartao') f.push(`[p]crop=1080:${CORTE}:0:0[t];${cor(a.corPrincipal, 1080, 1350)}[f];[f][t]overlay=0:0:format=rgb[b]`);
    else if (a.ass) f.push(`${cor(escurecer(a.corPrincipal), 1080, 1350)},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='240*clip((Y/H-0.3)/0.45,0,1)'[g];[p][g]overlay=0:0:format=rgb[b]`);
    else f.push('[p]null[b]');
  }
  f.push(a.ass ? `[b]ass=${a.ass}[v0]` : '[b]null[v0]');
  if (a.logo) f.push(filtroLogo(1080, 'post', 1, '[1:v]', '[v0]', '[v]'));
  return ['-i', typeof a.foto === 'string' ? a.foto : a.foto.arquivo, ...(a.logo ? ['-i', a.logo] : []), '-filter_complex', f.join(';'), '-map', a.logo ? '[v]' : '[v0]', '-frames:v', '1', ...JPEG];
}

/** Imagem pronta em JPEG 1080x1350. `foto`: bytes da foto, ou o print já em arquivo. */
export async function montarArte(o: { modo: Modo; foto: Buffer | PrintArquivo; texto: TextoArte | null; cores: Cores; logo?: string }): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'arte-'));
  try {
    let foto: string | PrintArquivo;
    if (Buffer.isBuffer(o.foto)) await writeFile((foto = join(dir, 'foto')), o.foto);
    else foto = o.foto;
    const ass = o.texto ? join(dir, 't.ass') : undefined;
    if (ass) await writeFile(ass, assArte(o.texto!, o.modo, o.cores));
    return await rodarFfmpeg(argsArte({ modo: o.modo, foto, corPrincipal: o.cores.corPrincipal, ass, logo: o.logo }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
