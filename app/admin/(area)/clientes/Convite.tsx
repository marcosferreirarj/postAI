'use client';

import { useTransition } from 'react';
import { avisar, toast } from '../../../(painel)/Avisos';
import { linkDoConvite, reenviarConvite } from '../acoes';

/** Reenviar por e-mail ou copiar o link da senha para mandar por outro canal. */
export function Convite({ id }: { id: string }) {
  const [pendente, iniciar] = useTransition();
  const copiar = async () => {
    const r = await linkDoConvite(id);
    if (!r.ok) return void avisar(r);
    try {
      await navigator.clipboard.writeText(r.link);
      toast('Link copiado. Ele dá acesso à conta: mande só ao responsável.');
    } catch {
      // Sem permissão para a área de transferência: mostra para copiar à mão.
      window.prompt('Copie o link da senha:', r.link);
    }
  };
  return (
    <>
      <button type="button" className="btn2" disabled={pendente} onClick={() => iniciar(async () => void avisar(await reenviarConvite(id)))}>
        Reenviar convite
      </button>
      <button type="button" className="btn2" disabled={pendente} onClick={() => iniciar(copiar)}>
        Copiar link da senha
      </button>
    </>
  );
}
