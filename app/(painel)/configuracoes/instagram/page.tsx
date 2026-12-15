/** Volta do "Conectar com o Instagram": confere o estado, troca o código pelo token de 60 dias e guarda cifrado. */

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { lerChaves } from '@/lib/chavesPainel';
import { enderecoDoPainel, exigirAcao } from '@/lib/contexto';
import { COOKIE_ESTADO_IG, trocarCodigoInstagram } from '@/lib/instagramOauth';
import { gravarInstagram, usuarioDoToken } from '@/lib/instagramPainel';

const voltar = (erro: string): never => redirect(`/configuracoes?aba=instagram&erro=${encodeURIComponent(erro)}`);

export default async function RetornoInstagram({ searchParams }: { searchParams: Promise<{ code?: string; state?: string; error?: string }> }) {
  const ctx = await exigirAcao('uso');
  const { code, state, error } = await searchParams;
  if (error) return voltar('A conexão foi cancelada no Instagram.');
  // O estado leva a marca: trocar de marca em outra aba no meio não conecta o perfil na errada.
  const esperado = (await cookies()).get(COOKIE_ESTADO_IG)?.value;
  if (!code || !state || state !== esperado || state.split('.')[1] !== ctx.marca.id) return voltar('A conexão expirou. Clique em "Conectar com o Instagram" de novo.');
  const app = (await lerChaves()).instagram;
  if (!app) return voltar('A conexão direta está desligada. Use o token.');
  const t = await trocarCodigoInstagram(code, app.id, app.segredo, await enderecoDoPainel('/configuracoes/instagram'));
  if (!t.ok) return voltar(t.erro);
  const u = await usuarioDoToken(t.token);
  if (!u.ok) return voltar(u.erro);
  const erro = await gravarInstagram(ctx, u.usuario, t.token, t.expiraEmMs);
  if (erro) return voltar(erro);
  redirect('/configuracoes?aba=instagram&msg=' + encodeURIComponent(`Instagram conectado: @${u.usuario.username}.`));
}
