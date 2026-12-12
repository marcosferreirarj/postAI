/**
 * Renova o token da Meta quando faltar menos de 20 dias (só token com mais de 24 h). Alerta se < 10 dias e falhar.
 * Renova o refresh do TikTok (180 dias) quando faltar menos de 30: sem post por meses, a conexão cairia.
 */
import { cifrar, decifrar } from '../../lib/cripto.ts';
import { alertar } from '../alerta.ts';
import { amb } from '../ambiente.ts';
import { db } from '../firestore.ts';
import { renovarToken } from '../instagram.ts';
import { esquecerPerfil, lerPerfil } from '../perfil.ts';
import { acessoTiktok } from './tiktok.ts';

const DIA = 86_400_000;

export async function token(agora = Date.now()): Promise<string> {
  return `${await tokenMeta(agora)}; ${await tokenTiktok(agora)}`;
}

async function tokenTiktok(agora: number): Promise<string> {
  const p = await lerPerfil();
  if (!p.tkRefreshCifrado) return 'sem TikTok';
  const faltam = p.tkRefreshVenceEm ? Date.parse(p.tkRefreshVenceEm) - agora : 0;
  if (faltam >= 30 * DIA) return `TikTok ok (${Math.floor(faltam / DIA)} dias)`;
  try {
    await acessoTiktok(true);
    return 'TikTok renovado';
  } catch (e) {
    const erro = String(e instanceof Error ? e.message : e).slice(0, 300);
    await alertar(`A conexão com o TikTok vence em ${Math.max(0, Math.floor(faltam / DIA))} dias e a renovação falhou: ${erro}. Reconecte em Configurações.`);
    return `TikTok: ${erro}`;
  }
}

async function tokenMeta(agora: number): Promise<string> {
  const p = await lerPerfil();
  if (!p.tokenCifrado || !p.tokenExpiraEm) return 'sem token da Meta';
  const faltam = Date.parse(p.tokenExpiraEm) - agora;
  if (faltam >= 20 * DIA) return `token ok (${Math.floor(faltam / DIA)} dias)`;
  if (p.tokenRenovadoEm && agora - Date.parse(p.tokenRenovadoEm) < DIA) return 'token com menos de 24 h; renova amanhã';
  const chave = amb('POSTAI_CHAVE_CRIPTO');
  const r = await renovarToken(decifrar(p.tokenCifrado, chave));
  if (!r.ok) {
    if (faltam < 10 * DIA) await alertar(`O token do Instagram vence em ${Math.max(0, Math.floor(faltam / DIA))} dias e a renovação falhou: ${r.erro}. Cole um novo em Configurações.`);
    return `renovação falhou: ${r.erro}`;
  }
  await db().doc('config/perfil').set(
    { tokenCifrado: cifrar(r.token, chave), tokenExpiraEm: new Date(agora + r.expiraEmS * 1000).toISOString(), tokenRenovadoEm: new Date(agora).toISOString() },
    { merge: true },
  );
  esquecerPerfil();
  return `token renovado por ${Math.floor(r.expiraEmS / 86_400)} dias`;
}
