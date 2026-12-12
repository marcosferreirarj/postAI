/** Evolution API v2 (WhatsApp): formatos de pedido e leitura de resposta. Puro; o fetch fica com quem chama. */

export function corpoCriarInstancia(instancia: string, workerUrl: string, segredoWebhook: string) {
  return {
    instanceName: instancia,
    integration: 'WHATSAPP-BAILEYS',
    qrcode: true,
    webhook: { url: `${workerUrl}/whatsapp/${segredoWebhook}`, byEvents: false, base64: false, events: ['MESSAGES_UPSERT'] },
  };
}

/** `POST /instance/create` traz `qrcode.base64`; `GET /instance/connect` traz `base64`; conectada não traz QR. */
export function qrDaResposta(json: unknown): string | null {
  const j = json as { base64?: unknown; qrcode?: { base64?: unknown } } | null;
  const b = j?.qrcode?.base64 ?? j?.base64;
  if (typeof b !== 'string' || !b) return null;
  return b.startsWith('data:') ? b : `data:image/png;base64,${b}`;
}

/** `GET /instance/connectionState/<inst>`: 404 quando a instância não existe. */
export function estadoDaResposta(status: number, json: unknown): { existe: boolean; estado: string } {
  if (status === 404) return { existe: false, estado: 'inexistente' };
  const estado = (json as { instance?: { state?: unknown } } | null)?.instance?.state;
  return { existe: true, estado: typeof estado === 'string' ? estado : 'desconhecido' };
}
