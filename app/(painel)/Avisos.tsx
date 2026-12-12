'use client';

/** Toasts do painel (canto inferior direito). `toast()` funciona de qualquer Client Component. */

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

type Opcoes = { bad?: boolean; label?: string; fn?: () => void; ms?: number };
type Toast = Opcoes & { id: number; msg: string };

export function toast(msg: string, o: Opcoes = {}) {
  window.dispatchEvent(new CustomEvent<Toast>('kina:toast', { detail: { ...o, msg, id: Date.now() + Math.random() } }));
}

/** Resposta de Server Action → toast; devolve se deu certo. */
export function avisar(r: { ok: true; msg?: string } | { ok: false; erro: string }, o: Opcoes = {}): boolean {
  if (r.ok) {
    if (r.msg) toast(r.msg, o);
  } else toast(r.erro, { bad: true, ms: 7000 });
  return r.ok;
}

export function Toasts() {
  const [lista, setLista] = useState<Toast[]>([]);
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const ouvir = (e: Event) => {
      const t = (e as CustomEvent<Toast>).detail;
      setLista((l) => [...l, t].slice(-3));
      setTimeout(() => setLista((l) => l.filter((x) => x.id !== t.id)), t.ms ?? 5000);
    };
    window.addEventListener('kina:toast', ouvir);
    return () => window.removeEventListener('kina:toast', ouvir);
  }, []);

  // Formulários que redirecionam com ?erro= ou ?ok= (Server Actions de <form action>).
  useEffect(() => {
    const erro = params.get('erro');
    const ok = params.get('msg');
    if (!erro && !ok) return;
    toast(erro ?? ok!, { bad: !!erro, ms: erro ? 7000 : 5000 });
    const resto = new URLSearchParams(params);
    resto.delete('erro');
    resto.delete('msg');
    router.replace(resto.size ? `${pathname}?${resto}` : pathname, { scroll: false });
  }, [params, pathname, router]);

  return (
    <div id="toasts" aria-live="polite">
      {lista.map((t) => (
        <div key={t.id} className={`toast${t.bad ? ' bad' : ''}`}>
          <span style={{ flex: 1 }}>{t.msg}</span>
          {t.label && (
            <button
              type="button"
              onClick={() => {
                t.fn?.();
                setLista((l) => l.filter((x) => x.id !== t.id));
              }}
            >
              {t.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
