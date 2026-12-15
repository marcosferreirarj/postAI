import 'server-only';

const SITE_VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const SEGREDO_TESTE_LOCAL = '1x0000000000000000000000000000000AA';

/**
 * Verdadeiro só quando a Cloudflare confirma o token, uma vez. Falha fechada: sem segredo, sem token ou com a
 * Cloudflare fora do ar, não entra. O par oficial de teste vale só no `next dev`. Mesmo desenho do kina.
 */
export async function cliqueHumano(token: unknown): Promise<boolean> {
  const secret = process.env.NODE_ENV === 'development' ? SEGREDO_TESTE_LOCAL : process.env.TURNSTILE_SECRET_KEY;
  if (!secret || typeof token !== 'string' || !token.trim() || token.length > 2048) return false;
  try {
    const r = await fetch(SITE_VERIFY, { method: 'POST', body: new URLSearchParams({ secret, response: token }), signal: AbortSignal.timeout(10_000) });
    return r.ok && ((await r.json()) as { success?: boolean }).success === true;
  } catch {
    return false;
  }
}
