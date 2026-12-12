/**
 * Regra pura de acesso ao painel — sem Firebase nem `server-only`, para o
 * teste em scripts/ exercitar o mesmo código que roda em produção.
 */

export interface ClaimsLogin {
  email?: string | undefined;
  email_verified?: boolean | undefined;
  firebase?: { sign_in_provider?: string | undefined } | undefined;
}

/** `PAINEL_EMAILS`: e-mails separados por vírgula, comparados sem caixa. */
export function listaPermitida(bruta: string | undefined): string[] {
  return (bruta ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
}

/** Entra só quem fez login com Google, tem e-mail verificado e está na lista. */
export function podeEntrar(claims: ClaimsLogin | null, permitidos: string[]): boolean {
  if (!claims || claims.firebase?.sign_in_provider !== 'google.com') return false;
  if (claims.email_verified !== true || !claims.email) return false;
  return permitidos.includes(claims.email.toLowerCase());
}

/** Cookie do bypass local: o navegador automatizado (Playwright) manda o segredo de `PAINEL_BYPASS_LOCAL`. */
export const COOKIE_BYPASS = '__bypass_local';

/**
 * Login dispensado só no `next dev` (NODE_ENV=development) e só com o segredo certo (≥ 32 caracteres) no cookie.
 * Em produção nunca vale, mesmo que a variável vaze; sem o segredo, quem está na mesma rede não entra.
 */
export function bypassLocalValido(env: { NODE_ENV?: string; PAINEL_BYPASS_LOCAL?: string }, cookie: string | undefined): boolean {
  const segredo = env.PAINEL_BYPASS_LOCAL ?? '';
  if (env.NODE_ENV !== 'development' || segredo.length < 32 || !cookie || cookie.length !== segredo.length) return false;
  let dif = 0;
  for (let i = 0; i < segredo.length; i++) dif |= segredo.charCodeAt(i) ^ cookie.charCodeAt(i);
  return dif === 0;
}
