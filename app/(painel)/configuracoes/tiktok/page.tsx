/** Volta do login do TikTok: confere o estado, troca o code pelos tokens, guarda o refresh cifrado e o nome da conta. */

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cifrar } from '@/lib/cripto';
import { salvarPerfil } from '@/lib/dados';
import { exigirSessao } from '@/lib/firebase/sessao';
import { meuUsuario, trocarCodigo } from '@/lib/tiktok';
import { COOKIE_ESTADO_TK, credenciaisTiktok, urlRetornoTiktok } from '@/lib/tiktokPainel';

function voltar(erro: string): never {
  redirect(`/configuracoes?aba=tiktok&erro=${encodeURIComponent(erro)}`);
}

export default async function RetornoTiktok({ searchParams }: { searchParams: Promise<{ code?: string; state?: string; error?: string; error_description?: string }> }) {
  await exigirSessao();
  const { code, state, error, error_description } = await searchParams;
  if (error) voltar(`O TikTok não autorizou: ${error_description || error}`);
  const esperado = (await cookies()).get(COOKIE_ESTADO_TK)?.value;
  if (!code || !state || !esperado || state !== esperado) voltar('Conexão com o TikTok expirou ou veio de outro lugar. Clique em "Conectar TikTok" de novo.');
  const cred = await credenciaisTiktok();
  const chave = process.env.POSTAI_CHAVE_CRIPTO;
  if (!cred || !chave) voltar('Faltam TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET ou POSTAI_CHAVE_CRIPTO no servidor.');
  const t = await trocarCodigo(code, cred.chave, cred.segredo, await urlRetornoTiktok());
  if (!t.ok) voltar(t.erro);
  // O nome é só para a tela: sem ele, a conexão vale do mesmo jeito.
  const u = await meuUsuario(t.acesso);
  await salvarPerfil({ tkRefreshCifrado: cifrar(t.refresh, chave), tkRefreshVenceEm: t.refreshVenceEm, tkUsuario: u.ok ? u.nome : '' });
  redirect('/configuracoes?aba=tiktok&msg=' + encodeURIComponent('Conta do TikTok conectada.'));
}
