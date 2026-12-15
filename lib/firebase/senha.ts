/** Login por e-mail e senha e e-mails de senha, pela API REST do Identity Toolkit (o Admin SDK não confere senha). */
import 'server-only';

import { authAdmin, dbAdmin } from '@/lib/firebase/admin';
import { permitidos } from '@/lib/firebase/sessao';

async function chamar(metodo: string, corpo: object): Promise<{ ok: true; json: Record<string, unknown> } | { ok: false; erro: string }> {
  const emulador = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const base = emulador ? `http://${emulador}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com';
  try {
    const r = await fetch(`${base}/v1/accounts:${metodo}?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-firebase-locale': 'pt-BR' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    return r.ok ? { ok: true, json } : { ok: false, erro: String((json.error as { message?: string } | undefined)?.message ?? `HTTP ${r.status}`) };
  } catch (e) {
    return { ok: false, erro: String(e).slice(0, 150) };
  }
}

/** ID token de quem acertou a senha. `muitas` = o Firebase travou a conta por excesso de tentativas. */
export async function conferirSenha(email: string, senha: string): Promise<{ token: string } | { erro: 'senha' | 'muitas' | 'fora' }> {
  const r = await chamar('signInWithPassword', { email, password: senha, returnSecureToken: true });
  if (r.ok) return { token: String(r.json.idToken) };
  if (/TOO_MANY_ATTEMPTS/.test(r.erro)) return { erro: 'muitas' };
  if (/INVALID|EMAIL_NOT_FOUND|USER_DISABLED|MISSING/.test(r.erro)) return { erro: 'senha' };
  console.error(`login por senha: ${r.erro}`);
  return { erro: 'fora' };
}

/** E-mail do Firebase com o link para criar ou trocar a senha. Abrir o link também confirma o e-mail. */
export async function mandarLinkDeSenha(email: string): Promise<boolean> {
  const r = await chamar('sendOobCode', { requestType: 'PASSWORD_RESET', email });
  if (!r.ok) console.error(`link de senha: ${r.erro}`);
  return r.ok;
}

/** Conta sem senha utilizável: só entra depois de criar a senha pelo link. Conta que já existe fica como está. */
export async function criarConta(email: string): Promise<void> {
  try {
    await authAdmin().createUser({ email, emailVerified: false, password: crypto.randomUUID() + crypto.randomUUID() });
  } catch (e) {
    if ((e as { code?: string }).code !== 'auth/email-already-exists') throw e;
  }
}

/** Conta de login e link da senha. O cliente já está gravado: se o e-mail falhar, dá para reenviar. */
export async function convidar(email: string): Promise<boolean> {
  try {
    await criarConta(email);
    return await mandarLinkDeSenha(email);
  } catch (e) {
    console.error(`convite: ${String(e)}`);
    return false;
  }
}

/** Apaga a conta de login. Nunca a de quem administra ou a do dono. */
export async function apagarConta(email: string): Promise<void> {
  if (permitidos().includes(email) || (await dbAdmin().collection('admins').doc(email).get()).exists) return;
  try {
    await authAdmin().deleteUser((await authAdmin().getUserByEmail(email)).uid);
  } catch (e) {
    if ((e as { code?: string }).code !== 'auth/user-not-found') throw e;
  }
}
