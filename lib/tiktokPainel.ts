/** TikTok no painel: credenciais do app e URL de retorno do login. O painel nunca renova token (o refresh muda a cada uso). */

import 'server-only';

import { lerChaves } from '@/lib/chavesPainel';
import { enderecoDoPainel } from '@/lib/contexto';

export const COOKIE_ESTADO_TK = 'tk_estado';

export async function credenciaisTiktok(): Promise<{ chave: string; segredo: string } | null> {
  return (await lerChaves()).tiktok;
}

/** Tem de bater com o redirect cadastrado no Login Kit (só https: o TikTok não aceita localhost em http). */
export async function urlRetornoTiktok(): Promise<string> {
  return enderecoDoPainel('/configuracoes/tiktok');
}
