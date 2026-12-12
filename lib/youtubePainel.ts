/** YouTube no painel: credenciais do cliente OAuth, URL de retorno e token de acesso a partir do perfil. */

import 'server-only';

import { headers } from 'next/headers';
import { lerChaves } from '@/lib/chavesPainel';
import { decifrar } from '@/lib/cripto';
import { lerPerfil } from '@/lib/dados';
import { apagarVideo, tokenDeAcesso } from '@/lib/youtube';

export const COOKIE_ESTADO_YT = 'yt_estado';

export async function credenciaisYoutube(): Promise<{ id: string; segredo: string } | null> {
  return (await lerChaves()).youtube;
}

/** Tem de bater com um dos URIs cadastrados no cliente OAuth (produção e localhost:3001). */
export async function urlRetornoYoutube(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3001';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}/configuracoes/youtube`;
}

export async function tokenYoutubePainel(): Promise<{ ok: true; token: string } | { ok: false; erro: string }> {
  const cred = await credenciaisYoutube();
  const chave = process.env.POSTAI_CHAVE_CRIPTO;
  const { ytRefreshCifrado } = await lerPerfil();
  if (!cred || !chave || !ytRefreshCifrado) return { ok: false, erro: 'YouTube não conectado.' };
  return tokenDeAcesso(decifrar(ytRefreshCifrado, chave), cred.id, cred.segredo);
}

/** Vídeo agendado no YouTube que precisa sair de lá (reagendado, de volta para a fila ou vetado). Texto para o aviso; '' se deu certo. */
export async function apagarDoYoutubePainel(ytVideoId: string | null, codigo?: number): Promise<string> {
  if (!ytVideoId) return '';
  const t = await tokenYoutubePainel();
  const r = t.ok ? await apagarVideo(t.token, ytVideoId) : t;
  return r.ok ? '' : ` O vídeo ${ytVideoId}${codigo ? ` do item ${codigo}` : ''} continua no YouTube (${r.erro}): apague no YouTube Studio.`;
}
