'use client';

import { useTransition } from 'react';
import { trocarMarca } from '../acoesConta';

export function AbrirMarca({ id }: { id: string }) {
  const [pendente, iniciar] = useTransition();
  return (
    <button type="button" className="btn2 sm" disabled={pendente} onClick={() => iniciar(() => trocarMarca(id))}>
      Abrir
    </button>
  );
}
