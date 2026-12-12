/** Peças dos tutoriais em tela (/ajuda/*). */

import type { ReactNode } from 'react';
import { Icone } from '../ui';

export const Cartao = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="card pad" style={{ maxWidth: 860 }}>
    <h2 className="mb-3">{titulo}</h2>
    {children}
  </section>
);

export function Situacao({ feito, texto }: { feito: boolean; texto: string }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden className={feito ? 'text-(--ok)' : 'text-(--wa)'}>
        <Icone n={feito ? 'check' : 'clock'} s={16} />
      </span>
      <span>
        {texto}: <strong>{feito ? 'pronto' : 'falta'}</strong>
      </span>
    </li>
  );
}

export const Codigo = ({ children }: { children: ReactNode }) => (
  <code className="select-all break-all rounded bg-(--sf2) px-1.5 py-0.5 font-mono text-xs">{children}</code>
);

export const Externo = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="underline">
    {children}
  </a>
);

export const Passos = ({ children }: { children: ReactNode }) => <ol className="list-decimal space-y-2 pl-5 text-sm text-(--tx)">{children}</ol>;
