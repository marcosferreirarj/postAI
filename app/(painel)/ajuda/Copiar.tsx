'use client';

import { useState } from 'react';

export function Copiar({ texto }: { texto: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="btn2 shrink-0"
      style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
      onClick={async () => {
        await navigator.clipboard.writeText(texto);
        setOk(true);
        setTimeout(() => setOk(false), 1500);
      }}
    >
      <span aria-live="polite">{ok ? 'Copiado' : 'Copiar'}</span>
    </button>
  );
}
