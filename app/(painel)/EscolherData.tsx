'use client';

/** Modal "Agendar #N": data e hora (São Paulo) para um item aprovado. */

import { useEffect, useState, useTransition } from 'react';
import { reagendarItem } from './acoes';
import { avisar } from './Avisos';
import { Modal } from './Modal';
import { deCampoData, paraCampoData, titulo } from './ui';
import type { Item } from '@/lib/tipos';

type Alvo = Pick<Item, 'codigo' | 'agendadoPara' | 'tema' | 'tituloYoutube' | 'legenda' | 'formato'>;

export function EscolherData({ item, sugestao, onFechar }: { item: Alvo | null; sugestao?: string | null; onFechar: () => void }) {
  const [v, setV] = useState('');
  const [pendente, iniciar] = useTransition();
  useEffect(() => {
    if (!item) return;
    const base = item.agendadoPara ?? sugestao ?? new Date(Date.now() + 86_400_000).toISOString();
    setV(paraCampoData(base));
  }, [item, sugestao]);
  return (
    <Modal aberto={!!item} onFechar={onFechar} rotulo="Agendar">
      {item && (
        <>
          <h2>Agendar #{item.codigo}</h2>
          <p className="small mu" style={{ margin: 0 }}>
            {titulo(item)}
          </p>
          <label className="f">
            Data e hora
            <input type="datetime-local" value={v} onChange={(e) => setV(e.target.value)} />
          </label>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="btn2" onClick={onFechar}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn"
              disabled={pendente || !v}
              onClick={() =>
                iniciar(async () => {
                  if (avisar(await reagendarItem({ codigo: item.codigo, quando: deCampoData(v) }))) onFechar();
                })
              }
            >
              {pendente && <span className="spin" />}
              Agendar
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
