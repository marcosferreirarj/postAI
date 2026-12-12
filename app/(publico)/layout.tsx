/** Páginas públicas (sem login): política de privacidade e termos, exigidas pela auditoria da API do YouTube. */

import Link from 'next/link';
import type { ReactNode } from 'react';

export default function LayoutPublico({ children }: { children: ReactNode }) {
  return (
    <main style={{ margin: '0 auto', maxWidth: 760, padding: '32px 16px' }}>
      <article className="card pad space-y-3 text-sm leading-relaxed [&_h1]:text-xl [&_h1]:font-bold [&_h2]:mt-5 [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_a]:underline">
        {children}
      </article>
      <nav className="mu small mt-4 flex gap-4">
        <Link href="/login">Entrar</Link>
        <Link href="/privacidade">Política de privacidade</Link>
        <Link href="/termos">Termos de uso</Link>
      </nav>
    </main>
  );
}
