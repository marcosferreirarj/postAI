'use client';

/** Botão que chama uma Server Action com um argumento e mostra o resultado em toast. */

import { useTransition, type CSSProperties, type ReactNode } from 'react';
import { avisar } from './Avisos';

type Resultado = { ok: true; msg?: string } | { ok: false; erro: string };

export function BotaoAcao<A>({ acao, arg, className = 'btn2', style, children, rotulo }: { acao: (a: A) => Promise<Resultado>; arg: A; className?: string; style?: CSSProperties; children: ReactNode; rotulo?: string }) {
  const [pendente, iniciar] = useTransition();
  return (
    <button type="button" className={className} style={style} disabled={pendente} aria-label={rotulo} onClick={() => iniciar(async () => void avisar(await acao(arg)))}>
      {pendente && <span className="spin" />}
      {children}
    </button>
  );
}
