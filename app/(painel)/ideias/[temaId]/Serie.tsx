'use client';

/** Nome da série do tema (selo dos Reels); a numeração continua de onde parou. */

import { useState, useTransition } from 'react';
import { MAX_SERIE } from '@/lib/capa';
import { avisar } from '../../Avisos';
import { definirSerie } from '../../acoes';

export function Serie({ temaId, inicial, ultimo }: { temaId: string; inicial: string; ultimo: number }) {
  const [serie, setSerie] = useState(inicial);
  const [pendente, iniciar] = useTransition();
  return (
    <form
      className="card pad"
      style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', maxWidth: 720 }}
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => void avisar(await definirSerie({ id: temaId, serie })));
      }}
    >
      <label className="f" style={{ flex: '1 1 240px' }}>
        <span>
          Série{' '}
          <span className="mu" style={{ fontWeight: 400 }}>
            {ultimo ? `último selo: #${ultimo}` : 'selo nos 3 primeiros segundos e na capa'}
          </span>
        </span>
        <input type="text" maxLength={MAX_SERIE} value={serie} onChange={(e) => setSerie(e.target.value)} placeholder="Ex.: Dica rápida (vazio = sem selo)" />
      </label>
      <button className="btn2" disabled={pendente}>
        {pendente && <span className="spin" />}
        Salvar série
      </button>
    </form>
  );
}
