/** Visual dos posts: textos, cores e o que falta para montar cada lâmina. Puro. */
import type { Item, Lamina, Titulo, Visual } from './tipos.ts';

/** Lâminas do item; o que foi escrito antes do visual novo só tem `topicos`, que viram títulos. */
export const laminasDoItem = (i: Pick<Item, 'laminas' | 'topicos'>): Lamina[] =>
  i.laminas?.length ? i.laminas : (i.topicos ?? []).map((titulo) => ({ titulo, destaque: '', apoio: '', foto: '' }));

/** Índices das lâminas sem print e ainda sem foto. */
export const fotosFaltando = (i: Pick<Item, 'laminas' | 'topicos' | 'printsTopicos' | 'fotos'>): number[] =>
  laminasDoItem(i).flatMap((_, n) => (i.printsTopicos?.[n] || i.fotos?.[n] ? [] : [n]));

export const outroVisual = (v?: Visual): Visual => (v === 'cheia' ? 'cartao' : 'cheia');

/** Título partido em antes, destaque e depois; destaque que não está no título fica vazio. */
export function partes(t: Titulo): [string, string, string] {
  const d = t.destaque.trim();
  const i = d ? t.titulo.toLowerCase().indexOf(d.toLowerCase()) : -1;
  return i < 0 ? [t.titulo, '', ''] : [t.titulo.slice(0, i), t.titulo.slice(i, i + d.length), t.titulo.slice(i + d.length)];
}

const rgb = (hex: string) => [1, 3, 5].map((p) => parseInt(hex.slice(p, p + 2), 16));

/** A cor com 75% de preto: fundo do degradê sobre a foto. */
export const escurecer = (hex: string) => `#${rgb(hex).map((c) => Math.round(c * 0.25).toString(16).padStart(2, '0')).join('')}`;

const luminancia = (hex: string) => {
  const [r, g, b] = rgb(hex).map((c) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Contraste WCAG entre duas cores #RRGGBB (1 a 21). */
export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Cor do trecho em destaque; com menos de 3:1 sobre o fundo não dá para ler: fica na cor do texto. */
export const corLegivel = (destaque: string, fundo: string, texto: string) => (contraste(destaque, fundo) >= 3 ? destaque : texto);
