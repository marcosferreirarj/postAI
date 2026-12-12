/** Volta do consentimento do Google: confere o estado, troca o code pelo refresh token, guarda cifrado e o canal. */

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cifrar } from '@/lib/cripto';
import { salvarPerfil } from '@/lib/dados';
import { exigirSessao } from '@/lib/firebase/sessao';
import { meuCanal, trocarCodigo } from '@/lib/youtube';
import { COOKIE_ESTADO_YT, credenciaisYoutube, urlRetornoYoutube } from '@/lib/youtubePainel';

function voltar(erro: string): never {
  redirect(`/configuracoes?aba=youtube&erro=${encodeURIComponent(erro)}`);
}

export default async function RetornoYoutube({ searchParams }: { searchParams: Promise<{ code?: string; state?: string; error?: string }> }) {
  await exigirSessao();
  const { code, state, error } = await searchParams;
  if (error) voltar(`O Google não autorizou: ${error}`);
  const esperado = (await cookies()).get(COOKIE_ESTADO_YT)?.value;
  if (!code || !state || !esperado || state !== esperado) voltar('Conexão com o YouTube expirou ou veio de outro lugar. Clique em "Conectar YouTube" de novo.');
  const cred = await credenciaisYoutube();
  const chave = process.env.POSTAI_CHAVE_CRIPTO;
  if (!cred || !chave) voltar('Faltam YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET ou POSTAI_CHAVE_CRIPTO no servidor.');
  const t = await trocarCodigo(code, cred.id, cred.segredo, await urlRetornoYoutube());
  if (!t.ok) voltar(t.erro);
  const canal = await meuCanal(t.acesso);
  if (!canal.ok) voltar(canal.erro);
  await salvarPerfil({ ytRefreshCifrado: cifrar(t.refresh, chave), ytCanalId: canal.id, ytCanal: canal.titulo });
  redirect('/configuracoes?aba=youtube&msg=' + encodeURIComponent('Canal do YouTube conectado.'));
}
