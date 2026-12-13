/** Legendas queimadas no Reel (ASS, 1080×1920): blocos de até 3 palavras, palavra falada em amarelo. Puro. */

import { normal } from './roteiro.ts';

export interface Palavra {
  texto: string;
  inicio: number;
  fim: number;
}

/**
 * Palavras do roteiro com os tempos do whisper, que erra palavras ("um mais distante"). As iguais (maior subsequência
 * comum) herdam o tempo; as do meio dividem o trecho ouvido entre elas. Menos da metade igual: devolve o que foi ouvido.
 */
export function comRoteiro(ouvidas: Palavra[], roteiro: string): Palavra[] {
  const ditas = roteiro.split(/\s+/).filter((t) => normal(t));
  const a = ditas.map(normal);
  const b = ouvidas.map((p) => normal(p.texto));
  const n = a.map(() => b.map(() => 0));
  const em = (i: number, j: number) => n[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) n[i]![j] = a[i] === b[j] ? em(i + 1, j + 1) + 1 : Math.max(em(i + 1, j), em(i, j + 1));
  if (em(0, 0) < a.length / 2) return ouvidas;

  const saida: Palavra[] = [];
  let i = 0;
  let j = 0;
  /** Fecha o trecho sem par até (ate, ateB), dividindo o tempo pelo tamanho das palavras. */
  const fechar = (ate: number, ateB: number) => {
    if (i < ate) {
      const nada = j === ateB;
      // O whisper pulou a palavra: ela divide o tempo da anterior (ou entra antes da primeira).
      const ant = nada ? saida.pop() : undefined;
      if (ant) i--;
      const inicio = nada ? (ant?.inicio ?? 0) : ouvidas[j]!.inicio;
      const fim = nada ? (ouvidas[ateB]?.inicio ?? ant?.fim ?? 0) : ouvidas[ateB - 1]!.fim;
      const grupo = ditas.slice(i, ate);
      const total = grupo.join('').length;
      let antes = 0;
      for (const texto of grupo) {
        const de = inicio + ((fim - inicio) * antes) / total;
        antes += texto.length;
        saida.push({ texto, inicio: de, fim: inicio + ((fim - inicio) * antes) / total });
      }
    }
    i = ate;
    j = ateB;
  };
  let x = 0;
  let y = 0;
  while (x < a.length && y < b.length) {
    if (a[x] === b[y]) {
      fechar(x, y);
      saida.push({ ...ouvidas[y]!, texto: ditas[x]! });
      i = ++x;
      j = ++y;
    } else if (em(x + 1, y) >= em(x, y + 1)) x++;
    else y++;
  }
  fechar(a.length, b.length);
  return saida;
}

/** Segundos → "H:MM:SS.cc". */
export function tempoAss(s: number): string {
  const cs = Math.round(s * 100);
  const h = Math.floor(cs / 360_000);
  const m = Math.floor((cs % 360_000) / 6000);
  const seg = Math.floor((cs % 6000) / 100);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${h}:${pad(m)}:${pad(seg)}.${pad(cs % 100)}`;
}

/** Até `max` palavras por bloco; fim de frase também fecha o bloco. */
export function blocos(p: Palavra[], max = 3): Palavra[][] {
  const saida: Palavra[][] = [];
  let atual: Palavra[] = [];
  for (const w of p) {
    atual.push(w);
    if (atual.length >= max || /[.!?]$/.test(w.texto)) {
      saida.push(atual);
      atual = [];
    }
  }
  if (atual.length) saida.push(atual);
  return saida;
}

// Texto falado não pode abrir comando de override do ASS.
const limpo = (t: string) => t.replace(/[{}\\]/g, '');

const CABECALHO = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Kina,Inter Display Black,78,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,7,0,2,60,60,420,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

/** #RRGGBB → cor ASS (&HBBGGRR&). */
export const corAss = (hex: string) => `&H${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}&`.toUpperCase();

/** Uma linha Dialogue por palavra: o bloco inteiro, com a palavra da vez na cor de destaque. */
export function gerarAss(p: Palavra[], destaque = '#FFFF00'): string {
  const cor = corAss(destaque);
  const linhas: string[] = [];
  for (const b of blocos(p)) {
    b.forEach((w, i) => {
      const fim = i + 1 < b.length ? b[i + 1]!.inicio : w.fim;
      const texto = b.map((x, j) => (j === i ? `{\\c${cor}}${limpo(x.texto)}{\\c&HFFFFFF&}` : limpo(x.texto))).join(' ');
      // "Pop": o bloco entra 20% maior e volta ao tamanho em 120 ms.
      const pop = i === 0 ? '{\\fscx120\\fscy120\\t(0,120,\\fscx100\\fscy100)}' : '';
      linhas.push(`Dialogue: 0,${tempoAss(w.inicio)},${tempoAss(fim)},Kina,,0,0,0,,${pop}${texto}`);
    });
  }
  return CABECALHO + linhas.join('\n') + '\n';
}
