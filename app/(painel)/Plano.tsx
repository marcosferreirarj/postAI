'use client';

/** O que o tipo do cliente pode usar, para as telas (o servidor confere de novo em cada ação). */

import { createContext, useContext, type ReactNode } from 'react';
import type { Recurso } from '@/lib/clientes';
import { FORMATOS } from '@/lib/tipos';

const Contexto = createContext<{ recursos: readonly Recurso[]; refacoes: number | null }>({ recursos: [], refacoes: null });

export const Plano = ({ recursos, refacoes, children }: { recursos: readonly Recurso[]; refacoes: number | null; children: ReactNode }) => <Contexto value={{ recursos, refacoes }}>{children}</Contexto>;

export function usePlano() {
  const { recursos, refacoes } = useContext(Contexto);
  const tem = (r: Recurso) => recursos.includes(r);
  return { tem, refacoes, formatos: tem('omni') ? FORMATOS : FORMATOS.filter((f) => f !== 'reel_omni') };
}

/** Valores da IA em R$: só para quem vê os custos. */
export const SoCusto = ({ children }: { children: ReactNode }) => (usePlano().tem('custos') ? children : null);
