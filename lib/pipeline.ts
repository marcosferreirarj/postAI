/** Etapas de geração por formato e regras de nota/repetição. Puro. */

import type { Formato } from './tipos.ts';

export type Etapa = 'roteiro' | 'rubrica' | 'imagem' | 'laminas' | 'tts' | 'omni_iniciar' | 'omni_aguardar' | 'render' | 'capa' | 'pronto';

/** `capa` roda em todo Reel (sem `capaIa`, a capa fixa sai de um quadro, sem custo). */
const REEL: Etapa[] = ['roteiro', 'rubrica', 'tts', 'omni_iniciar', 'omni_aguardar', 'render', 'capa', 'pronto'];

export const ETAPAS: Record<Formato, Etapa[]> = {
  imagem: ['roteiro', 'rubrica', 'imagem', 'pronto'],
  carrossel: ['roteiro', 'rubrica', 'imagem', 'laminas', 'pronto'],
  reel_hibrido: REEL,
  reel_omni: REEL,
};

export const NOTA_MINIMA = 7;
export const MAX_REESCRITAS = 2;
export const MAX_TENTATIVAS = 3;

/** Segundos de narração; posts não têm. */
export const DURACAO_ALVO: Record<Formato, number | null> = { imagem: null, carrossel: null, reel_hibrido: 20, reel_omni: 15 };

/** `renarrar`: troca de versão num Reel pronto; só narração e montagem (o clipe do Omni e a capa ficam). */
export function proximaEtapa(formato: Formato, atual: Etapa | null, renarrar = false): Etapa {
  const pula = (e: Etapa) => renarrar && (e === 'capa' || e.startsWith('omni_'));
  const lista = ETAPAS[formato].filter((e) => !pula(e));
  if (atual === null) return lista[0]!;
  const i = lista.indexOf(atual);
  return lista[Math.min(i + 1, lista.length - 1)]!;
}

/** Nota baixa reescreve; depois de MAX_REESCRITAS segue mesmo assim (o humano aprova). */
/** `minima`: férias no modo B sobem a régua (reescreve até a nota delas). */
export const decidirRubrica = (nota: number, reescritas: number, minima = NOTA_MINIMA): 'seguir' | 'reescrever' =>
  nota < Math.max(NOTA_MINIMA, minima) && reescritas < MAX_REESCRITAS ? 'reescrever' : 'seguir';

/**
 * O que fazer com o clipe do Omni. `pedidos` conta os clipes pagos já pedidos para o item
 * (não zera entre etapas), para que um clipe que sempre falha pare em ERRO e não gaste sem fim.
 */
export function decidirOmni(o: { status: string; temVideo: boolean; demorou: boolean; pedidos: number }): 'concluir' | 'aguardar' | 'repedir' | 'erro' {
  if (o.status === 'completed' && o.temVideo) return 'concluir';
  if (!['completed', 'failed', 'cancelled'].includes(o.status) && !o.demorou) return 'aguardar';
  return o.pedidos >= MAX_TENTATIVAS ? 'erro' : 'repedir';
}
