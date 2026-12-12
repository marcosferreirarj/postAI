'use client';

import { useActionState } from 'react';
import { conectarWhatsapp, type ResultadoQr } from '../acoes';

/** Coluna do QR (aba WhatsApp): pede o QR à Evolution e mostra no quadro do mockup. */
export function ConectarWhatsapp({ temNumero }: { temNumero: boolean }) {
  const [res, acao, pendente] = useActionState<ResultadoQr, FormData>(conectarWhatsapp, null);
  return (
    <>
      <div className="qr">
        {res?.ok && res.qrBase64 ? (
          // eslint-disable-next-line @next/next/no-img-element -- data URL do QR
          <img src={res.qrBase64} alt="QR code para conectar o WhatsApp ao postAI" />
        ) : res?.ok ? (
          `Sem QR: a instância está ${res.estado}.`
        ) : (
          'O QR aparece aqui'
        )}
      </div>
      <form action={acao} style={{ width: '100%' }}>
        <button className="btn" disabled={pendente || !temNumero} style={{ width: '100%' }} title={temNumero ? undefined : 'Cadastre seu número antes de conectar.'}>
          {pendente && <span className="spin" />}
          {res?.ok ? 'Gerar QR de novo' : 'Gerar QR'}
        </button>
      </form>
      {res && !res.ok && (
        <span role="alert" className="xs" style={{ color: 'var(--bad)', textAlign: 'center' }}>
          {res.erro}
        </span>
      )}
      <span className="xs mu" style={{ textAlign: 'center' }}>
        {res?.ok && res.qrBase64 ? 'O QR vence em cerca de 40 s. Depois de ler, recarregue a página.' : 'Abra o WhatsApp › Aparelhos conectados › Conectar'}
      </span>
    </>
  );
}
