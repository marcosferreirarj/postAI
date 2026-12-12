/** Capa do Reel / thumbnail do Short gerada pela IA: regras sem banco nem rede. Puro. */

import type { Arquivo, Item } from './tipos.ts';

export const MAX_TEXTO_CAPA = 80;
/** Consultas ao processamento do YouTube (1 por minuto, 1 unidade de cota cada) antes de desistir da thumbnail. */
export const MAX_VERIFICACOES_THUMB = 60;

/** A capa do Reel é a única imagem entre os arquivos de um vídeo. */
export const capaDoReel = (i: Pick<Item, 'formato' | 'arquivos'>): Arquivo | null =>
  i.formato.startsWith('reel') ? (i.arquivos.find((a) => a.tipo === 'imagem') ?? null) : null;

/** Texto escrito na capa: o escolhido, o título do YouTube ou a primeira linha da legenda (sem hashtags). */
export function textoDaCapa(i: Pick<Item, 'legenda'> & Partial<Pick<Item, 'tituloCapa' | 'tituloYoutube'>>): string {
  const primeira = i.legenda.split('\n').find((l) => l.replace(/#\S+/g, '').trim()) ?? '';
  return (i.tituloCapa?.trim() || i.tituloYoutube?.trim() || primeira).replace(/#\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXTO_CAPA);
}

/** Do que o vídeo trata, para a imagem ter a ver com ele. */
export function contextoDaCapa(i: Pick<Item, 'legenda' | 'tema' | 'roteiro'> & Partial<Pick<Item, 'tituloCapa' | 'tituloYoutube'>>): string {
  return [i.tema && `Tema: ${i.tema}`, `Título: ${textoDaCapa(i)}`, i.roteiro && `Narração: ${i.roteiro}`, i.legenda && `Legenda: ${i.legenda}`]
    .filter(Boolean)
    .join('\n')
    .slice(0, 4000);
}

/** O Instagram só aceita a capa na criação do post: a publicação espera enquanto ela gera. */
export const capaAguardando = (i: Pick<Item, 'capaEstado'>) => i.capaEstado === 'pendente' || i.capaEstado === 'gerando';

/** Thumbnail do Short pelo `processingStatus` do vídeo (`null` = o vídeo não existe mais). */
export function acaoThumbnail(status: string | null, verificacoes: number): 'definir' | 'aguardar' | 'desistir' {
  if (status === 'succeeded') return 'definir';
  if (status === null || status === 'failed' || status === 'terminated') return 'desistir';
  return verificacoes + 1 >= MAX_VERIFICACOES_THUMB ? 'desistir' : 'aguardar';
}

export const MAX_SERIE = 24;

/** Próximo episódio da série do tema; sem série, sem selo. */
export function proximoSelo(serie: string | undefined, ep: number | undefined): { selo: string; ep: number } | null {
  const nome = serie?.trim();
  if (!nome) return null;
  const n = (Number.isInteger(ep) && ep! > 0 ? ep! : 0) + 1;
  return { selo: `${nome} #${n}`, ep: n };
}
