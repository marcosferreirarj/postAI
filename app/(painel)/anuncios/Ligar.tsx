'use client';

/** Confirmação antes de gastar: mostra o total com imposto e o fim. */

import { useState, useTransition } from 'react';
import { ligarAnuncio } from '../acoesAnuncios';
import { avisar } from '../Avisos';
import { Modal } from '../Modal';
import { dinheiro } from '../ui';

export function Ligar({ id, verba, total, dias, fim }: { id: string; verba: number; total: number; dias: number; fim: string | null }) {
  const [aberto, setAberto] = useState(false);
  const [pendente, iniciar] = useTransition();
  return (
    <>
      <button type="button" className="btn sm" onClick={() => setAberto(true)}>
        {fim ? 'Retomar' : 'Ligar'}
      </button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} rotulo="Ligar o anúncio">
        <h2>{fim ? 'Retomar o anúncio?' : 'Ligar o anúncio?'}</h2>
        <p style={{ margin: 0 }}>
          A Meta vai cobrar até <b>{dinheiro(total)}</b> na sua conta de anúncios: {dinheiro(verba)} de verba e cerca de {dinheiro(total - verba)} de impostos. {fim ? `Inclui o que já foi gasto. Termina em ${fim}.` : `Termina sozinho em ${dias} ${dias === 1 ? 'dia' : 'dias'}.`}
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button type="button" className="btn2" onClick={() => setAberto(false)}>
            Agora não
          </button>
          <button
            type="button"
            className="btn"
            disabled={pendente}
            onClick={() =>
              iniciar(async () => {
                if (avisar(await ligarAnuncio({ id, total }))) setAberto(false);
              })
            }
          >
            {pendente && <span className="spin" />}
            {fim ? 'Retomar' : 'Ligar'} e gastar até {dinheiro(total)}
          </button>
        </div>
      </Modal>
    </>
  );
}
