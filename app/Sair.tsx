'use client';

import type { ReactNode } from 'react';

export const Sair = ({ para = '/login', className = 'btn2 sm', children = 'Sair' }: { para?: string; className?: string; children?: ReactNode }) => (
  <button
    type="button"
    className={className}
    onClick={async () => {
      await fetch('/api/sessao', { method: 'DELETE' });
      window.location.assign(para);
    }}
  >
    {children}
  </button>
);
