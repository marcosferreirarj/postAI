/** TikTok no painel: credenciais do app e URL de retorno do login. O painel nunca renova token (o refresh muda a cada uso). */

import 'server-only';

import { headers } from 'next/headers';
import { lerChaves } from '@/lib/chavesPainel';

export const COOKIE_ESTADO_TK = 'tk_estado';

export async function credenciaisTiktok(): Promise<{ chave: string; segredo: string } | null> {
  return (await lerChaves()).tiktok;
}

/** Tem de bater com o redirect cadastrado no Login Kit (só https: o TikTok não aceita localhost em http). */
export async function urlRetornoTiktok(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3001';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}/configuracoes/tiktok`;
}
