'use client';

import { useState, useTransition } from 'react';
import { responderConversa } from '../acoesConversas';
import { avisar } from '../Avisos';

export function Responder({ para, ate }: { para: string; ate: string }) {
  const [texto, setTexto] = useState('');
  const [pendente, iniciar] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          if (avisar(await responderConversa({ para, texto }))) setTexto('');
        });
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <label className="f">
        Sua resposta
        <textarea rows={3} required maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button className="btn" disabled={pendente || !texto.trim()}>
          {pendente && <span className="spin" />}
          Enviar
        </button>
        <span className="xs mu">Dá para responder por aqui até {ate}.</span>
      </div>
    </form>
  );
}
