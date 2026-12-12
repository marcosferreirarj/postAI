/** Envio de texto pelo WhatsApp (Evolution). Lança em falha; quem chama decide. */
import { amb } from './ambiente.ts';

export async function enviarTexto(numero: string, texto: string): Promise<void> {
  const url = amb('EVOLUTION_URL').replace(/\/+$/, '');
  const r = await fetch(`${url}/message/sendText/${process.env.EVOLUTION_INSTANCIA ?? 'kinamidia'}`, {
    method: 'POST',
    headers: { apikey: amb('EVOLUTION_APIKEY'), 'content-type': 'application/json' },
    body: JSON.stringify({ number: numero, text: texto }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`Evolution sendText HTTP ${r.status}`);
}
