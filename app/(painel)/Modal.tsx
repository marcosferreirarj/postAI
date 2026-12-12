'use client';

/** Modal do mockup com <dialog> nativo: foco preso, Esc e clique fora fecham. */

import { useEffect, useRef, type ReactNode } from 'react';

export function Modal({ aberto, onFechar, children, rotulo }: { aberto: boolean; onFechar: () => void; children: ReactNode; rotulo: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={rotulo}
      onClose={onFechar}
      onClick={(e) => {
        if (e.target === ref.current) onFechar();
      }}
    >
      {aberto && <div className="card">{children}</div>}
    </dialog>
  );
}
